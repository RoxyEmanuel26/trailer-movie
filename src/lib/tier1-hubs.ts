import { getStreamingCatalogItem, STREAMING_CATALOG } from './streaming-catalog';

export const TOP_TIER1_STREAMING_SLUGS = [
  'netflix',
  'prime-video',
  'disney-plus',
  'apple-tv',
  'max',
  'hulu',
  'paramount-plus',
  'peacock',
  'shudder',
  'bbc-iplayer',
  'sky',
  'crave',
  'stan',
  'crunchyroll',
  'mubi',
] as const;

const TOP_TIER1_STREAMING_SET = new Set<string>(TOP_TIER1_STREAMING_SLUGS);

export function isTopTier1StreamingPlatform(slug: string): boolean {
  return TOP_TIER1_STREAMING_SET.has(slug.trim().toLowerCase());
}

/**
 * Strictly legal, licensed ad-supported streaming & public library/broadcaster platforms.
 * Zero piracy phrasing; always framed as "Ad-Supported Legal Streaming" & "Public Library Catalogs".
 */
export const AD_SUPPORTED_PLATFORM_SLUGS = [
  'tubi',
  'pluto-tv',
  'the-roku-channel',
  'plex',
  'kanopy',
  'hoopla',
  'bbc-iplayer',
  'itvx',
  'channel-4',
  'sbs-on-demand',
] as const;

export function getAdSupportedProviderTmdbIds(): number[] {
  const ids = new Set<number>();
  for (const slug of AD_SUPPORTED_PLATFORM_SLUGS) {
    const item = getStreamingCatalogItem(slug);
    if (!item) continue;
    for (const id of item.tmdbIds) ids.add(id);
  }
  return Array.from(ids);
}

export function getAdSupportedPlatforms() {
  return AD_SUPPORTED_PLATFORM_SLUGS.map((slug) =>
    STREAMING_CATALOG.find((item) => item.slug === slug),
  ).filter((item): item is NonNullable<typeof item> => Boolean(item));
}

export interface AdSupportedTerritoryConfig {
  code: 'US' | 'GB' | 'CA' | 'AU';
  slug: 'us' | 'uk' | 'canada' | 'australia';
  hreflang: 'en-US' | 'en-GB' | 'en-CA' | 'en-AU';
  name: string;
  shortName: string;
  featuredServices: string[];
}

export const AD_SUPPORTED_TERRITORIES: readonly AdSupportedTerritoryConfig[] = [
  {
    code: 'US',
    slug: 'us',
    hreflang: 'en-US',
    name: 'the United States',
    shortName: 'US',
    featuredServices: ['Tubi', 'Pluto TV', 'The Roku Channel', 'Plex', 'Kanopy', 'Hoopla'],
  },
  {
    code: 'GB',
    slug: 'uk',
    hreflang: 'en-GB',
    name: 'the United Kingdom',
    shortName: 'UK',
    featuredServices: ['BBC iPlayer', 'ITVX', 'Channel 4', 'Tubi', 'Pluto TV', 'Plex'],
  },
  {
    code: 'CA',
    slug: 'canada',
    hreflang: 'en-CA',
    name: 'Canada',
    shortName: 'Canada',
    featuredServices: ['Tubi', 'Pluto TV', 'Plex', 'Kanopy', 'Hoopla'],
  },
  {
    code: 'AU',
    slug: 'australia',
    hreflang: 'en-AU',
    name: 'Australia',
    shortName: 'Australia',
    featuredServices: ['SBS On Demand', 'Tubi', 'Plex', 'Kanopy'],
  },
] as const;

export function getAdSupportedTerritoryBySlug(slug: string): AdSupportedTerritoryConfig | null {
  const clean = slug.trim().toLowerCase();
  return AD_SUPPORTED_TERRITORIES.find((item) => item.slug === clean) ?? null;
}

export function buildAdSupportedHreflangAlternates(baseUrl: string): Record<string, string> {
  const root = baseUrl.replace(/\/+$/, '');
  const languages: Record<string, string> = {
    'x-default': `${root}/streaming/ad-supported`,
  };
  for (const territory of AD_SUPPORTED_TERRITORIES) {
    languages[territory.hreflang] = `${root}/streaming/ad-supported/in/${territory.slug}`;
  }
  return languages;
}

export const ANNUAL_HUB_MIN_YEAR = 2000;

export function parseAnnualHubYear(rawYear: string): number | null {
  if (!/^\d{4}$/.test(rawYear)) return null;
  const year = Number(rawYear);
  const currentYear = new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < ANNUAL_HUB_MIN_YEAR || year > currentYear) {
    return null;
  }
  return year;
}

export function listAnnualHubYears(): number[] {
  const currentYear = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= ANNUAL_HUB_MIN_YEAR; y -= 1) {
    years.push(y);
  }
  return years;
}
