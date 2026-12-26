export interface SitemapImage {
  loc: string;
  title?: string;
}

export interface SitemapEntry {
  url: string;
  lastModified?: Date | string;
  changeFrequency?: string;
  priority?: number;
  image?: SitemapImage;
  images?: SitemapImage[];
  video?: {
    thumbnailLoc: string;
    title: string;
    description: string;
    playerLoc: string;
    publicationDate?: Date | string;
    duration?: number;
    familyFriendly?: boolean;
  };
}

const MAX_IMAGES_PER_URL = 6;

export function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatIsoDateSafe(value: Date | string | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function clampVideoTitle(title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (clean.length <= 100) return clean;
  return `${clean.slice(0, 97).trimEnd()}...`;
}

function serializeEntryImages(entry: SitemapEntry): string {
  const candidates: SitemapImage[] = [];
  if (entry.image?.loc) candidates.push(entry.image);
  if (Array.isArray(entry.images)) {
    for (const img of entry.images) {
      if (img?.loc) candidates.push(img);
    }
  }
  if (candidates.length === 0) return '';

  const seen = new Set<string>();
  const unique: SitemapImage[] = [];
  for (const img of candidates) {
    const loc = img.loc.trim();
    if (!loc || seen.has(loc)) continue;
    seen.add(loc);
    unique.push({ loc, title: img.title?.trim() || undefined });
    if (unique.length >= MAX_IMAGES_PER_URL) break;
  }

  return unique
    .map(
      (img) =>
        `<image:image><image:loc>${escapeXml(img.loc)}</image:loc>${img.title ? `<image:title>${escapeXml(img.title)}</image:title>` : ''}</image:image>`,
    )
    .join('');
}

export function serializeSitemap(entries: SitemapEntry[]) {
  entries = [...new Map(entries.map((entry) => [entry.url, entry])).values()];
  if (entries.length > 50_000) throw new Error('Sitemap exceeds the 50,000 URL limit.');
  const urls = entries
    .map((entry) => {
      const isoLastMod = formatIsoDateSafe(entry.lastModified);
      const lastModified = isoLastMod
        ? `<lastmod>${escapeXml(isoLastMod)}</lastmod>`
        : '';
      const changeFrequency = entry.changeFrequency
        ? `<changefreq>${escapeXml(entry.changeFrequency)}</changefreq>`
        : '';
      const priority =
        typeof entry.priority === 'number' ? `<priority>${entry.priority.toFixed(1)}</priority>` : '';
      const imageXml = serializeEntryImages(entry);
      const videoPubDate = formatIsoDateSafe(entry.video?.publicationDate);
      const videoDuration =
        typeof entry.video?.duration === 'number' &&
        Number.isFinite(entry.video.duration) &&
        entry.video.duration >= 1 &&
        entry.video.duration <= 28_800
          ? Math.round(entry.video.duration)
          : null;
      const videoFamilyFriendly =
        typeof entry.video?.familyFriendly === 'boolean'
          ? entry.video.familyFriendly
            ? 'yes'
            : 'no'
          : null;
      const video = entry.video
        ? `<video:video><video:thumbnail_loc>${escapeXml(entry.video.thumbnailLoc)}</video:thumbnail_loc><video:title>${escapeXml(clampVideoTitle(entry.video.title))}</video:title><video:description>${escapeXml(entry.video.description)}</video:description><video:player_loc>${escapeXml(entry.video.playerLoc)}</video:player_loc>${videoDuration ? `<video:duration>${videoDuration}</video:duration>` : ''}${videoPubDate ? `<video:publication_date>${escapeXml(videoPubDate)}</video:publication_date>` : ''}${videoFamilyFriendly ? `<video:family_friendly>${videoFamilyFriendly}</video:family_friendly>` : ''}</video:video>`
        : '';

      return `<url><loc>${escapeXml(entry.url)}</loc>${lastModified}${changeFrequency}${priority}${imageXml}${video}</url>`;
    })
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${urls}</urlset>`;
  if (new TextEncoder().encode(xml).byteLength > 50 * 1024 * 1024) throw new Error('Sitemap exceeds the 50 MB uncompressed limit.');
  return xml;
}

export type SitemapIndexItem = string | { url: string; lastModified?: Date | string };

export function serializeSitemapIndex(items: SitemapIndexItem[]) {
  const sitemaps = items
    .map((item) => {
      const entry = typeof item === 'string' ? { url: item } : item;
      const isoLastMod = formatIsoDateSafe(entry.lastModified);
      const lastModified = isoLastMod
        ? `<lastmod>${escapeXml(isoLastMod)}</lastmod>`
        : '';
      return `<sitemap><loc>${escapeXml(entry.url)}</loc>${lastModified}</sitemap>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemaps}</sitemapindex>`;
}

export function xmlResponse(xml: string, options: { status?: number; stale?: boolean; noStore?: boolean } = {}) {
  const cacheHeaders = options.noStore
    ? {
        'Cache-Control': 'no-store',
        'CDN-Cache-Control': 'no-store',
        'Cloudflare-CDN-Cache-Control': 'no-store',
      }
    : {
        'Cache-Control': 'public, max-age=0, s-maxage=900, stale-while-revalidate=86400, stale-if-error=86400',
        'CDN-Cache-Control': 'public, max-age=900, stale-while-revalidate=86400, stale-if-error=86400',
        'Cloudflare-CDN-Cache-Control': 'public, max-age=900, stale-while-revalidate=86400, stale-if-error=86400',
      };

  return new Response(xml, {
    status: options.status || 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      ...cacheHeaders,
      ...(options.stale ? { Warning: '110 - "Response is stale"', 'X-Sitemap-Snapshot': 'stale' } : {}),
    },
  });
}

export function sitemapUnavailableResponse() {
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<error><message>Sitemap temporarily unavailable</message></error>',
    {
      status: 503,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
        'CDN-Cache-Control': 'no-store',
        'Cloudflare-CDN-Cache-Control': 'no-store',
        'Retry-After': '60',
      },
    },
  );
}
