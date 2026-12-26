import { notFound } from 'next/navigation';
import { SeoService } from '@/lib/services/SeoService';
import { serializeSitemap, sitemapUnavailableResponse, xmlResponse } from '@/lib/sitemap-xml';
import {
  FRESH_SITEMAP_SHARD_MAX_AGE_MS,
  generateSitemapWithFallback,
  readSitemapSnapshot,
  sitemapSnapshotKey,
  STABLE_SITEMAP_SHARD_MAX_AGE_MS,
} from '@/lib/sitemap-cache';
import { hasValidRevalidationSecret } from '@/lib/revalidation';
import {
  getMovieSitemapPageCountCached,
  getMoviesLikeSitemapPageCountCached,
  getPersonSitemapPageCountCached,
} from '@/lib/sitemap-data';

export const dynamic = 'force-dynamic';

function rethrowNotFound(error: unknown) {
  if (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof error.digest === 'string' &&
    error.digest.startsWith('NEXT_HTTP_ERROR_FALLBACK;404')
  ) {
    throw error;
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^(?:fresh|core|guides|(?:movies|movies-like|people)-(?:0|[1-9]\d*))$/.test(id)) notFound();
  // Version snapshots when eligibility or shard boundaries change, without
  // changing the public sitemap URLs or serving old overlapping shards.
  const snapshotKey = sitemapSnapshotKey(id);
  const forceRefresh = hasValidRevalidationSecret(request);

  if (id === 'fresh') {
    try {
      const freshSnapshot = forceRefresh
        ? null
        : await readSitemapSnapshot(snapshotKey, FRESH_SITEMAP_SHARD_MAX_AGE_MS);
      if (freshSnapshot) return xmlResponse(freshSnapshot);
      const result = await generateSitemapWithFallback(
        snapshotKey,
        async () => serializeSitemap(await SeoService.generateFreshSitemapData()),
        FRESH_SITEMAP_SHARD_MAX_AGE_MS,
      );
      return xmlResponse(result.xml, { stale: result.stale, noStore: forceRefresh });
    } catch (error) {
      console.error('Fresh sitemap generation failed and no snapshot is available', error);
      return sitemapUnavailableResponse();
    }
  }

  if (id === 'core') {
    try {
      const freshSnapshot = forceRefresh ? null : await readSitemapSnapshot(snapshotKey);
      if (freshSnapshot) return xmlResponse(freshSnapshot);
      const result = await generateSitemapWithFallback(snapshotKey, async () =>
        serializeSitemap(await SeoService.generateSitemapData()),
      );
      return xmlResponse(result.xml, { stale: result.stale, noStore: forceRefresh });
    } catch (error) {
      console.error('Core sitemap generation failed and no snapshot is available', error);
      return sitemapUnavailableResponse();
    }
  }

  if (id === 'guides') {
    try {
      const freshSnapshot = forceRefresh
        ? null
        : await readSitemapSnapshot(snapshotKey, STABLE_SITEMAP_SHARD_MAX_AGE_MS);
      if (freshSnapshot) return xmlResponse(freshSnapshot);
      const result = await generateSitemapWithFallback(
        snapshotKey,
        async () => serializeSitemap(await SeoService.generateGuidesSitemapData()),
        STABLE_SITEMAP_SHARD_MAX_AGE_MS,
      );
      return xmlResponse(result.xml, { stale: result.stale, noStore: forceRefresh });
    } catch (error) {
      console.error('Guides sitemap generation failed and no snapshot is available', error);
      return sitemapUnavailableResponse();
    }
  }

  const movieMatch = id.match(/^movies-(0|[1-9]\d*)$/);
  if (movieMatch) {
    const page = Number(movieMatch[1]);
    if (!Number.isSafeInteger(page) || page < 0) notFound();
    try {
      const quickSnapshot = forceRefresh ? null : await readSitemapSnapshot(snapshotKey);
      if (quickSnapshot) return xmlResponse(quickSnapshot);
      const pageCount = await getMovieSitemapPageCountCached(forceRefresh).catch(() => null);
      if (pageCount !== null) {
        if (page >= pageCount) notFound();
        if (!forceRefresh && page > 0) {
          const stableSnapshot = await readSitemapSnapshot(snapshotKey, STABLE_SITEMAP_SHARD_MAX_AGE_MS);
          if (stableSnapshot) return xmlResponse(stableSnapshot);
        }
      }
      const isStableMovieShard = page > 0;
      const result = await generateSitemapWithFallback(
        snapshotKey,
        async () => {
          const resolvedCount = pageCount ?? (await getMovieSitemapPageCountCached(forceRefresh));
          if (page >= resolvedCount) notFound();
          return serializeSitemap(await SeoService.generateMovieSitemapData(page));
        },
        isStableMovieShard ? STABLE_SITEMAP_SHARD_MAX_AGE_MS : undefined,
      );
      return xmlResponse(result.xml, { stale: result.stale, noStore: forceRefresh });
    } catch (error) {
      rethrowNotFound(error);
      console.error(`Movie sitemap ${id} generation failed and no snapshot is available`, error);
      return sitemapUnavailableResponse();
    }
  }

  const moviesLikeMatch = id.match(/^movies-like-(0|[1-9]\d*)$/);
  if (moviesLikeMatch) {
    const page = Number(moviesLikeMatch[1]);
    if (!Number.isSafeInteger(page) || page < 0) notFound();
    try {
      const quickSnapshot = forceRefresh
        ? null
        : await readSitemapSnapshot(snapshotKey, STABLE_SITEMAP_SHARD_MAX_AGE_MS);
      if (quickSnapshot) return xmlResponse(quickSnapshot);
      const result = await generateSitemapWithFallback(
        snapshotKey,
        async () => {
          const pageCount = await getMoviesLikeSitemapPageCountCached(forceRefresh);
          if (page >= pageCount) notFound();
          return serializeSitemap(await SeoService.generateMoviesLikeSitemapData(page));
        },
        STABLE_SITEMAP_SHARD_MAX_AGE_MS,
      );
      return xmlResponse(result.xml, { stale: result.stale, noStore: forceRefresh });
    } catch (error) {
      rethrowNotFound(error);
      console.error(`Movies-like sitemap ${id} generation failed and no snapshot is available`, error);
      return sitemapUnavailableResponse();
    }
  }

  const match = id.match(/^people-(0|[1-9]\d*)$/);
  if (!match) notFound();

  const page = Number(match[1]);
  if (!Number.isSafeInteger(page) || page < 0) notFound();
  try {
    const quickSnapshot = forceRefresh
      ? null
      : await readSitemapSnapshot(snapshotKey, STABLE_SITEMAP_SHARD_MAX_AGE_MS);
    if (quickSnapshot) return xmlResponse(quickSnapshot);
    const result = await generateSitemapWithFallback(
      snapshotKey,
      async () => {
        const pageCount = await getPersonSitemapPageCountCached(forceRefresh);
        if (page >= pageCount) notFound();
        const freshSnapshot = forceRefresh
          ? null
          : await readSitemapSnapshot(snapshotKey, STABLE_SITEMAP_SHARD_MAX_AGE_MS);
        if (freshSnapshot) return freshSnapshot;
        return serializeSitemap(await SeoService.generatePersonSitemapData(page));
      },
      STABLE_SITEMAP_SHARD_MAX_AGE_MS,
    );
    return xmlResponse(result.xml, { stale: result.stale, noStore: forceRefresh });
  } catch (error) {
    rethrowNotFound(error);
    console.error(`Person sitemap ${id} generation failed and no snapshot is available`, error);
    return sitemapUnavailableResponse();
  }
}
