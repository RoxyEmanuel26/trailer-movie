import type { ReactElement } from 'react';
import { ImageResponse } from 'next/og';

const TYPOGRAPHIC_REPLACEMENTS: Array<[RegExp, string]> = [
  [/[\u2013\u2014\u2212]/g, '-'],
  [/[\u2018\u2019\u201A\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u2033]/g, '"'],
  [/[\u00B7\u2022\u2027]/g, '/'],
  [/\u2026/g, '...'],
  [/\u00D7/g, 'x'],
  [/\u00A0/g, ' '],
];

// Concurrency = 1 eliminates Satori's module-global image cache race (`ke.clear()`/`Mt.clear()`
// inside Next.js 16 `@vercel/og`) and aligns with `VIPS_CONCURRENCY=1` on small containers.
export const MAX_CONCURRENT_OG_RENDERS = 1;
const MAX_OG_QUEUE_DEPTH = 12;
const MAX_OG_QUEUE_WAIT_MS = 10_000;
const MAX_OG_RENDER_TIMEOUT_MS = 8_000;
const MAX_OG_ARTWORK_FETCH_TIMEOUT_MS = 3_500;
const MAX_OG_ARTWORK_BYTES = 2 * 1024 * 1024;
const MAX_OG_CACHE_ENTRIES = 32;
const MAX_OG_CACHE_BYTES = 24 * 1024 * 1024;
const OG_CACHE_TTL_MS = 15 * 60_000;

const ALLOWED_OG_IMAGE_HOSTS = new Set(['image.tmdb.org', 'i.ytimg.com']);

// Valid 1x1 dark (#0d0e0c) PNG used only if both primary and fallback ImageResponse renders crash.
const MINIMAL_FALLBACK_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGBgAAAABAABJzQnCgAAAABJRU5ErkJggg==',
    'base64',
  ),
);

const OG_SEMAPHORE_KEY = '__movieflixOgRenderSemaphore';
const OG_PNG_CACHE_KEY = '__movieflixOgPngByteCache';
const SHARP_TUNED_KEY = '__movieflixSharpCacheTuned';

function tuneSharpMemoryCacheOnce() {
  const g = globalThis as typeof globalThis & { [SHARP_TUNED_KEY]?: boolean };
  if (g[SHARP_TUNED_KEY]) return;
  g[SHARP_TUNED_KEY] = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp') as { cache?: (opts: { memory: number; files: number; items: number }) => void };
    if (typeof sharp?.cache === 'function') {
      sharp.cache({ memory: 20, files: 0, items: 20 });
    }
  } catch {
    // sharp may not be loaded in unit-test or non-native contexts
  }
}

class OgRenderBusyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OgRenderBusyError';
  }
}

interface OgRenderSemaphore {
  active: number;
  queue: Array<() => void>;
}

interface OgPngCacheEntry {
  bytes: Uint8Array;
  expiresAt: number;
}

interface OgPngByteCache {
  store: Map<string, OgPngCacheEntry>;
  inFlight: Map<string, Promise<Uint8Array>>;
  totalBytes: number;
  epoch: number;
}

function getOgRenderSemaphore(): OgRenderSemaphore {
  const g = globalThis as typeof globalThis & { [OG_SEMAPHORE_KEY]?: OgRenderSemaphore };
  if (!g[OG_SEMAPHORE_KEY]) {
    g[OG_SEMAPHORE_KEY] = { active: 0, queue: [] };
  }
  return g[OG_SEMAPHORE_KEY]!;
}

function getOgPngByteCache(): OgPngByteCache {
  const g = globalThis as typeof globalThis & { [OG_PNG_CACHE_KEY]?: OgPngByteCache };
  if (!g[OG_PNG_CACHE_KEY]) {
    g[OG_PNG_CACHE_KEY] = {
      store: new Map(),
      inFlight: new Map(),
      totalBytes: 0,
      epoch: 0,
    };
  }
  return g[OG_PNG_CACHE_KEY]!;
}

function evictOgEntry(cache: OgPngByteCache, key: string) {
  const existing = cache.store.get(key);
  if (!existing) return;
  cache.store.delete(key);
  cache.totalBytes = Math.max(0, cache.totalBytes - existing.bytes.byteLength);
}

function getCachedOgPng(key: string): Uint8Array | undefined {
  const cache = getOgPngByteCache();
  const entry = cache.store.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    evictOgEntry(cache, key);
    return undefined;
  }
  // Refresh LRU recency
  cache.store.delete(key);
  cache.store.set(key, entry);
  return entry.bytes;
}

function setCachedOgPng(key: string, bytes: Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_OG_CACHE_BYTES) return;
  const cache = getOgPngByteCache();
  evictOgEntry(cache, key);
  while (
    cache.store.size >= MAX_OG_CACHE_ENTRIES ||
    cache.totalBytes + bytes.byteLength > MAX_OG_CACHE_BYTES
  ) {
    const oldest = cache.store.keys().next().value;
    if (oldest === undefined) break;
    evictOgEntry(cache, oldest);
  }
  cache.store.set(key, { bytes, expiresAt: Date.now() + OG_CACHE_TTL_MS });
  cache.totalBytes += bytes.byteLength;
}

export function clearOgPngCache() {
  const cache = getOgPngByteCache();
  cache.epoch += 1;
  cache.store.clear();
  cache.inFlight.clear();
  cache.totalBytes = 0;
}

/**
 * Limits concurrent CPU-heavy `satori` + `sharp` PNG renders across all route bundles
 * with atomic queue handoff, bounded queue depth, and wait timeout.
 */
export async function runWithOgRenderConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  const sem = getOgRenderSemaphore();
  while (sem.active >= MAX_CONCURRENT_OG_RENDERS) {
    if (sem.queue.length >= MAX_OG_QUEUE_DEPTH) {
      throw new OgRenderBusyError('OG render queue is full');
    }
    await new Promise<void>((resolve, reject) => {
      const onGrant = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        const idx = sem.queue.indexOf(onGrant);
        if (idx >= 0) sem.queue.splice(idx, 1);
        reject(new OgRenderBusyError('Timed out waiting for OG render slot'));
      }, MAX_OG_QUEUE_WAIT_MS);
      if (typeof timer.unref === 'function') timer.unref();
      sem.queue.push(onGrant);
    });
  }
  sem.active += 1;
  try {
    return await fn();
  } finally {
    sem.active = Math.max(0, sem.active - 1);
    const next = sem.queue.shift();
    if (next) next();
  }
}

/**
 * Normalizes dynamic catalog strings to printable ASCII (`0x20-0x7E`) before passing them
 * to `next/og` (`ImageResponse` / `satori`).
 */
export function sanitizeOgText(
  raw: string | null | undefined,
  fallback = '',
  maxLength?: number,
): string {
  const clean = (input: string) => {
    let text = input;
    for (const [pattern, replacement] of TYPOGRAPHIC_REPLACEMENTS) {
      text = text.replace(pattern, replacement);
    }
    text = text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return text;
  };

  let result = raw ? clean(raw) : '';
  if (!/[A-Za-z0-9]/.test(result)) {
    result = fallback ? clean(fallback) : '';
  }

  if (maxLength && maxLength > 3 && result.length > maxLength) {
    return `${result.slice(0, maxLength - 3).trimEnd()}...`;
  }
  return result;
}

/**
 * Produces a readable Latin fallback title from a URL slug when a movie/person title
 * is purely non-Latin (e.g. Arabic/Hindi/Thai/CJK).
 */
export function humanizeSlugFallback(slug: string, defaultFallback: string): string {
  const withoutId = slug.replace(/-\d+$/, '');
  const words = withoutId
    .split(/[-_]+/)
    .map((part) => part.trim())
    .filter((part) => /^[A-Za-z0-9]+$/.test(part))
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  const candidate = words.join(' ');
  return candidate.length >= 2 ? sanitizeOgText(candidate, defaultFallback) : sanitizeOgText(defaultFallback);
}

/**
 * Strictly validates OG image URLs against the allowlisted HTTPS artwork CDNs
 * (`image.tmdb.org`, `i.ytimg.com`) to prevent SSRF, loopback fetches, and CSS `url()` injection.
 */
export function resolveOgImageUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\s"'()<>\\]/.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (!ALLOWED_OG_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return '';
    if (parsed.username || parsed.password || parsed.port) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function detectImageMime(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.byteLength < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Pre-fetches allowlisted external artwork in Node.js with a strict 3.5s timeout,
 * `redirect: 'error'`, 2 MB byte limit, and magic-byte verification, returning a safe
 * inline `data:` URI so Satori never executes untimed network `fetch()`.
 */
export async function prefetchOgArtworkDataUri(raw: string | null | undefined): Promise<string> {
  const safeUrl = resolveOgImageUrl(raw);
  if (!safeUrl) return '';
  try {
    const response = await fetch(safeUrl, {
      redirect: 'error',
      signal: AbortSignal.timeout(MAX_OG_ARTWORK_FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return '';
    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_OG_ARTWORK_BYTES) return '';
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_OG_ARTWORK_BYTES) return '';
    const mime = detectImageMime(buf);
    if (!mime) return '';
    return `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;
  } catch {
    return '';
  }
}

async function renderImageResponseWithTimeout(
  element: ReactElement,
  size: { width: number; height: number },
): Promise<Uint8Array> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const imgRes = new ImageResponse(element, size);
    const bytesPromise = imgRes.arrayBuffer().then((buf) => new Uint8Array(buf));
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('OG render timed out')), MAX_OG_RENDER_TIMEOUT_MS);
      if (typeof timer.unref === 'function') timer.unref();
    });
    return await Promise.race([bytesPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function pngResponse(bytes: Uint8Array, cacheable: boolean): Response {
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  const cacheHeaders: Record<string, string> = cacheable
    ? {
        'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
        'CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        'Cloudflare-CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      }
    : {
        'Cache-Control': 'no-store',
        'CDN-Cache-Control': 'no-store',
        'Cloudflare-CDN-Cache-Control': 'no-store',
      };
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(body.byteLength),
      'Cross-Origin-Resource-Policy': 'cross-origin',
      ...cacheHeaders,
    },
  });
}

export interface RenderSafeOgOptions {
  cacheKey?: string;
  cacheable?: boolean;
}

/**
 * Materializes `ImageResponse` into a PNG `Uint8Array` under a global concurrency=1 cap
 * and byte-bounded LRU cache BEFORE returning the HTTP response.
 */
export async function renderSafeOgImage(
  renderPrimary: () => ReactElement,
  renderFallback: () => ReactElement,
  size: { width: number; height: number } = { width: 1200, height: 630 },
  cacheKeyOrOptions?: string | RenderSafeOgOptions,
): Promise<Response> {
  tuneSharpMemoryCacheOnce();

  const opts: RenderSafeOgOptions =
    typeof cacheKeyOrOptions === 'string'
      ? { cacheKey: cacheKeyOrOptions, cacheable: true }
      : { cacheable: true, ...cacheKeyOrOptions };
  const cacheable = opts.cacheable !== false;
  const cacheKey = cacheable ? opts.cacheKey : undefined;

  const renderBytes = async (): Promise<Uint8Array> =>
    runWithOgRenderConcurrencyLimit(async () => {
      try {
        const bytes = await renderImageResponseWithTimeout(renderPrimary(), size);
        if (bytes.byteLength > 0) return bytes;
      } catch {
        // Fall through to pure-ASCII / zero-external-image branded fallback below.
      }

      try {
        const fallbackBytes = await renderImageResponseWithTimeout(renderFallback(), size);
        if (fallbackBytes.byteLength > 0) return fallbackBytes;
      } catch {
        // Last-resort valid PNG so social crawlers never see an unhandled 500.
      }
      return MINIMAL_FALLBACK_PNG;
    });

  try {
    if (cacheKey) {
      const cached = getCachedOgPng(cacheKey);
      if (cached) return pngResponse(cached, true);

      const cache = getOgPngByteCache();
      let promise = cache.inFlight.get(cacheKey);
      if (!promise) {
        const startEpoch = cache.epoch;
        promise = renderBytes()
          .then((bytes) => {
            if (cache.inFlight.get(cacheKey) === promise) {
              cache.inFlight.delete(cacheKey);
            }
            if (cache.epoch === startEpoch && bytes !== MINIMAL_FALLBACK_PNG) {
              setCachedOgPng(cacheKey, bytes);
            }
            return bytes;
          })
          .catch((err) => {
            if (cache.inFlight.get(cacheKey) === promise) {
              cache.inFlight.delete(cacheKey);
            }
            throw err;
          });
        cache.inFlight.set(cacheKey, promise);
      }
      const bytes = await promise;
      return pngResponse(bytes, bytes !== MINIMAL_FALLBACK_PNG);
    }

    const bytes = await renderBytes();
    return pngResponse(bytes, cacheable && bytes !== MINIMAL_FALLBACK_PNG);
  } catch (err) {
    if (err instanceof OgRenderBusyError) {
      return new Response(null, {
        status: 503,
        headers: {
          'Retry-After': '5',
          'Cache-Control': 'no-store',
          'CDN-Cache-Control': 'no-store',
          'Cloudflare-CDN-Cache-Control': 'no-store',
        },
      });
    }
    return pngResponse(MINIMAL_FALLBACK_PNG, false);
  }
}
