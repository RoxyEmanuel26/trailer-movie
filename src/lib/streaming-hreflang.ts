import {
  ENGLISH_TIER1_HREFLANG_BY_COUNTRY,
  getTier1StreamingTerritoryByCode,
  isTier1MultiCountryPlatform,
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  streamingTerritoryPath,
} from './tier1-geo';
import { absoluteUrl } from './site-config';

export interface StreamingTerritoryCountEntry {
  streamingSlug: string;
  countryCode: string;
  count: number;
}

/**
 * Builds a strictly reciprocal Google-compliant hreflang map shared by both
 * `/streaming/[slug]` (x-default) and its English Tier-1 territory siblings
 * (`/streaming/[slug]/in/[country]`), preventing "Missing return tags" errors.
 */
export function buildStreamingHreflangAlternates(
  streamingSlug: string,
  territoryGuides: StreamingTerritoryCountEntry[],
  selfCountryCode?: string | null,
): Record<string, string> | undefined {
  if (!isTier1MultiCountryPlatform(streamingSlug)) return undefined;
  if (selfCountryCode && !ENGLISH_TIER1_HREFLANG_BY_COUNTRY[selfCountryCode]) {
    return undefined;
  }

  const languages: Record<string, string> = {};
  for (const [code, localeTag] of Object.entries(ENGLISH_TIER1_HREFLANG_BY_COUNTRY)) {
    const sibling = getTier1StreamingTerritoryByCode(code);
    if (!sibling) continue;
    const isSelf = Boolean(selfCountryCode && code === selfCountryCode);
    const isActiveSibling =
      isSelf ||
      territoryGuides.some(
        (entry) =>
          entry.streamingSlug === streamingSlug &&
          entry.countryCode === code &&
          entry.count >= MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
      );
    if (isActiveSibling) {
      languages[localeTag] = absoluteUrl(streamingTerritoryPath(streamingSlug, sibling.slug));
    }
  }

  if (Object.keys(languages).length < 2) return undefined;
  languages['x-default'] = absoluteUrl(`/streaming/${streamingSlug}`);
  return languages;
}
