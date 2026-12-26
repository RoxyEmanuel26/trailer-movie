export type Tier1RegionGroup = 'americas-oceania' | 'europe' | 'asia-mena';

export interface Tier1CountryMeta {
  code: string;
  slug: string;
  name: string;
  shortName: string;
  adjective: string;
  regionGroup: Tier1RegionGroup;
  streamingTerritory: boolean;
}

/**
 * Canonical 26 Adsterra Tier-1 high-CPM/CPC countries prioritized across
 * Americas & Oceania, Europe, and High-CPM Asia & MENA.
 */
export const TIER1_COUNTRIES: Tier1CountryMeta[] = [
  // Americas & Oceania
  { code: 'US', slug: 'us', name: 'United States', shortName: 'US', adjective: 'US', regionGroup: 'americas-oceania', streamingTerritory: true },
  { code: 'CA', slug: 'canada', name: 'Canada', shortName: 'Canada', adjective: 'Canadian', regionGroup: 'americas-oceania', streamingTerritory: true },
  { code: 'AU', slug: 'australia', name: 'Australia', shortName: 'Australia', adjective: 'Australian', regionGroup: 'americas-oceania', streamingTerritory: true },
  { code: 'NZ', slug: 'new-zealand', name: 'New Zealand', shortName: 'New Zealand', adjective: 'New Zealand', regionGroup: 'americas-oceania', streamingTerritory: true },

  // Europe
  { code: 'GB', slug: 'uk', name: 'United Kingdom', shortName: 'UK', adjective: 'UK', regionGroup: 'europe', streamingTerritory: true },
  { code: 'IE', slug: 'ireland', name: 'Ireland', shortName: 'Ireland', adjective: 'Irish', regionGroup: 'europe', streamingTerritory: true },
  { code: 'DE', slug: 'germany', name: 'Germany', shortName: 'Germany', adjective: 'German', regionGroup: 'europe', streamingTerritory: true },
  { code: 'FR', slug: 'france', name: 'France', shortName: 'France', adjective: 'French', regionGroup: 'europe', streamingTerritory: true },
  { code: 'ES', slug: 'spain', name: 'Spain', shortName: 'Spain', adjective: 'Spanish', regionGroup: 'europe', streamingTerritory: true },
  { code: 'IT', slug: 'italy', name: 'Italy', shortName: 'Italy', adjective: 'Italian', regionGroup: 'europe', streamingTerritory: true },
  { code: 'NL', slug: 'netherlands', name: 'Netherlands', shortName: 'Netherlands', adjective: 'Dutch', regionGroup: 'europe', streamingTerritory: true },
  { code: 'SE', slug: 'sweden', name: 'Sweden', shortName: 'Sweden', adjective: 'Swedish', regionGroup: 'europe', streamingTerritory: true },
  { code: 'CH', slug: 'switzerland', name: 'Switzerland', shortName: 'Switzerland', adjective: 'Swiss', regionGroup: 'europe', streamingTerritory: true },
  { code: 'AT', slug: 'austria', name: 'Austria', shortName: 'Austria', adjective: 'Austrian', regionGroup: 'europe', streamingTerritory: true },
  { code: 'BE', slug: 'belgium', name: 'Belgium', shortName: 'Belgium', adjective: 'Belgian', regionGroup: 'europe', streamingTerritory: false },
  { code: 'NO', slug: 'norway', name: 'Norway', shortName: 'Norway', adjective: 'Norwegian', regionGroup: 'europe', streamingTerritory: false },
  { code: 'DK', slug: 'denmark', name: 'Denmark', shortName: 'Denmark', adjective: 'Danish', regionGroup: 'europe', streamingTerritory: false },
  { code: 'FI', slug: 'finland', name: 'Finland', shortName: 'Finland', adjective: 'Finnish', regionGroup: 'europe', streamingTerritory: false },
  { code: 'IS', slug: 'iceland', name: 'Iceland', shortName: 'Iceland', adjective: 'Icelandic', regionGroup: 'europe', streamingTerritory: false },
  { code: 'LU', slug: 'luxembourg', name: 'Luxembourg', shortName: 'Luxembourg', adjective: 'Luxembourgish', regionGroup: 'europe', streamingTerritory: false },

  // High-CPM Asia & MENA
  { code: 'JP', slug: 'japan', name: 'Japan', shortName: 'Japan', adjective: 'Japanese', regionGroup: 'asia-mena', streamingTerritory: true },
  { code: 'KR', slug: 'south-korea', name: 'South Korea', shortName: 'South Korea', adjective: 'South Korean', regionGroup: 'asia-mena', streamingTerritory: true },
  { code: 'SG', slug: 'singapore', name: 'Singapore', shortName: 'Singapore', adjective: 'Singaporean', regionGroup: 'asia-mena', streamingTerritory: true },
  { code: 'AE', slug: 'uae', name: 'United Arab Emirates', shortName: 'UAE', adjective: 'UAE', regionGroup: 'asia-mena', streamingTerritory: false },
  { code: 'SA', slug: 'saudi-arabia', name: 'Saudi Arabia', shortName: 'Saudi Arabia', adjective: 'Saudi', regionGroup: 'asia-mena', streamingTerritory: false },
  { code: 'IL', slug: 'israel', name: 'Israel', shortName: 'Israel', adjective: 'Israeli', regionGroup: 'asia-mena', streamingTerritory: false },
];

export const TIER1_COUNTRY_CODES = TIER1_COUNTRIES.map((c) => c.code);
export const TIER1_COUNTRY_CODE_SET = new Set(TIER1_COUNTRY_CODES);

/**
 * 17 Tier-1 streaming markets backed by `idx_watch_provider_links_tier1_country_movie`.
 */
export const TIER1_STREAMING_TERRITORIES = TIER1_COUNTRIES.filter((c) => c.streamingTerritory);
export const TIER1_STREAMING_TERRITORY_CODES = TIER1_STREAMING_TERRITORIES.map((c) => c.code);

/**
 * Major multi-territory streaming platforms eligible for `/streaming/[slug]/in/[country]` hubs.
 */
export const TIER1_MULTI_COUNTRY_PLATFORM_SLUGS = [
  'netflix',
  'prime-video',
  'disney-plus',
  'apple-tv',
  'max',
  'paramount-plus',
  'hulu',
  'crunchyroll',
  'tubi',
  'pluto-tv',
  'mubi',
  'sky',
] as const;

/**
 * Exact TMDB provider IDs indexed inside the compact `public_provider_territory_movies`
 * Materialized View (12 multi-country platforms x 17 Tier-1 markets).
 */
export const TIER1_TERRITORY_MV_PROVIDER_TMDB_IDS = new Set<number>([
  8, 175, 1796,
  9, 10, 119, 613, 2100,
  337, 122,
  350, 2,
  1899, 425,
  531, 1770, 2303, 2304, 2616,
  15, 283, 73, 300, 11,
  130, 29, 30, 39, 591,
]);

/**
 * English-language Tier-1 markets eligible for Google-compliant reciprocal `hreflang`
 * targeting across `/streaming/[slug]/in/[country]` territory pages.
 */
export const ENGLISH_TIER1_HREFLANG_BY_COUNTRY: Record<string, string> = {
  US: 'en-US',
  GB: 'en-GB',
  CA: 'en-CA',
  AU: 'en-AU',
  NZ: 'en-NZ',
  IE: 'en-IE',
};

export const MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES = 40;

const TERRITORY_BY_SLUG = new Map(TIER1_STREAMING_TERRITORIES.map((t) => [t.slug, t]));
const TERRITORY_BY_CODE = new Map(TIER1_STREAMING_TERRITORIES.map((t) => [t.code, t]));
const COUNTRY_BY_CODE = new Map(TIER1_COUNTRIES.map((c) => [c.code, c]));

export function getTier1CountryByCode(code: string | null | undefined): Tier1CountryMeta | undefined {
  if (!code) return undefined;
  return COUNTRY_BY_CODE.get(code.trim().toUpperCase());
}

export function getTier1StreamingTerritoryBySlug(
  slug: string | null | undefined,
): Tier1CountryMeta | undefined {
  if (!slug) return undefined;
  return TERRITORY_BY_SLUG.get(slug.trim().toLowerCase());
}

export function getTier1StreamingTerritoryByCode(
  code: string | null | undefined,
): Tier1CountryMeta | undefined {
  if (!code) return undefined;
  return TERRITORY_BY_CODE.get(code.trim().toUpperCase());
}

export function isTier1MultiCountryPlatform(slug: string): boolean {
  return (TIER1_MULTI_COUNTRY_PLATFORM_SLUGS as readonly string[]).includes(slug);
}

export function streamingTerritoryPath(platformSlug: string, countrySlug: string): string {
  return `/streaming/${platformSlug}/in/${countrySlug}`;
}

const TIMEZONE_TO_TIER1_COUNTRY: Record<string, string> = {
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/Montreal': 'CA',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Berlin': 'DE',
  'Europe/Paris': 'FR',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Vienna': 'AT',
  'Europe/Zurich': 'CH',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI',
  'Atlantic/Reykjavik': 'IS',
  'Europe/Luxembourg': 'LU',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Pacific/Auckland': 'NZ',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Singapore': 'SG',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Jerusalem': 'IL',
};

const LANGUAGE_FALLBACK_TO_COUNTRY: Record<string, string> = {
  ja: 'JP',
  ko: 'KR',
  de: 'DE',
  fr: 'FR',
  it: 'IT',
  nl: 'NL',
  sv: 'SE',
  nb: 'NO',
  nn: 'NO',
  no: 'NO',
  da: 'DK',
  fi: 'FI',
  is: 'IS',
  he: 'IL',
};

/**
 * Pure helper to infer a visitor's preferred Tier-1 country code from browser
 * locale tags and IANA timezone. Strictly for client-side UX after mount
 * (never used during SSR so Googlebot always sees deterministic HTML).
 */
export function inferTier1CountryFromSignals(signals: {
  languages?: readonly string[];
  timeZone?: string | null;
}): string | null {
  const tz = signals.timeZone?.trim();
  if (tz && TIMEZONE_TO_TIER1_COUNTRY[tz]) {
    return TIMEZONE_TO_TIER1_COUNTRY[tz];
  }

  for (const rawLocale of signals.languages || []) {
    const cleaned = rawLocale.trim().replace(/_/g, '-');
    const parts = cleaned.split('-');
    if (parts.length >= 2) {
      const regionCandidate = parts[parts.length - 1].toUpperCase();
      if (/^[A-Z]{2}$/.test(regionCandidate) && TIER1_COUNTRY_CODE_SET.has(regionCandidate)) {
        return regionCandidate;
      }
    }
    const lang = parts[0]?.toLowerCase();
    if (lang && LANGUAGE_FALLBACK_TO_COUNTRY[lang]) {
      return LANGUAGE_FALLBACK_TO_COUNTRY[lang];
    }
  }
  return null;
}

export function detectTier1CountryFromClient(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const languages =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : [];
    return inferTier1CountryFromSignals({ languages, timeZone });
  } catch {
    return null;
  }
}
