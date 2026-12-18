import { TIER1_COUNTRY_CODES } from './tier1-geo';

const TIER1_RANK = new Map<string, number>(
  TIER1_COUNTRY_CODES.map((code, index) => [code, index]),
);

/**
 * Deduplicates ISO-3166 country codes and pins Adsterra Tier-1 markets
 * (US, CA, AU, NZ, GB, IE, DE, FR, ES, IT, NL, SE, CH, AT, JP, KR, SG, etc.)
 * to the top of the region switcher before remaining countries alphabetically.
 */
export function providerRegionCodes(links: Array<{ countryCode?: string | null }> = []) {
  const unique = [
    ...new Set(
      links
        .map((link) => (link.countryCode || '').trim().toUpperCase())
        .filter((code) => /^[A-Z]{2}$/.test(code)),
    ),
  ];

  return unique.sort((a, b) => {
    const rankA = TIER1_RANK.get(a);
    const rankB = TIER1_RANK.get(b);
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return a.localeCompare(b, 'en-US');
  });
}

export function providerRegion(codes: string[], preferred: string) {
  const normalizedPreferred = preferred.trim().toUpperCase();
  if (codes.includes(normalizedPreferred)) return normalizedPreferred;
  for (const fallback of ['US', 'GB', 'CA', 'AU', 'DE', 'FR', 'JP', 'KR']) {
    if (codes.includes(fallback)) return fallback;
  }
  return codes[0] || '';
}
