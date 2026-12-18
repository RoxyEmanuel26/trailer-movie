import type { Prisma } from '@prisma/client';

export type PopularMode = 'trending' | 'most-popular' | 'top-rated' | 'latest-releases' | 'highest-grossing';

export interface PopularCatalogItem {
  slug: PopularMode;
  label: string;
  description: string;
  orderBy?: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[];
}

export interface OriginCatalogItem {
  slug: string;
  label: string;
  countryCodes: string[];
  languageCodes: string[];
  tier?: 1 | 2;
}

export const POPULAR_CATALOG: PopularCatalogItem[] = [
  {
    slug: 'trending',
    label: 'Trending today',
    description: 'Live daily and weekly trending movies with official YouTube trailers, cast guides, audience scores, and licensed streaming options.',
  },
  {
    slug: 'most-popular',
    label: 'Most popular',
    description: 'Browse the movies attracting the strongest audience interest across MovieFlix, with widely discovered favorites brought to the front.',
    // Matches partial index `movies_public_popularity_desc_idx` (0.5ms index scan vs 9.6s with NULLS LAST)
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  },
  {
    slug: 'top-rated',
    label: 'Top rated',
    description: 'Compare highly rated movies with at least 50 audience votes, ranked with a Bayesian weighted score that reduces small-sample bias.',
  },
  {
    slug: 'latest-releases',
    label: 'Latest releases',
    description: 'Browse movies that have already reached their theatrical or streaming release date, ordered newest-first without mixing in unreleased upcoming titles.',
    // Matches partial index `movies_public_release_desc_idx` with `releaseDate IS NOT NULL AND releaseDate <= NOW()` (0.13ms index-only scan)
    orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
  },
  {
    slug: 'highest-grossing',
    label: 'Highest-grossing box office',
    description: 'The biggest worldwide box office blockbusters ranked by reported global theatrical revenue, with official trailers, cast lists, and streaming guides.',
    orderBy: [{ revenue: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
  },
];

/**
 * Ordered with all 26 Adsterra Tier-1 GEO markets first (Americas & Oceania ->
 * Europe -> High-CPM Asia & MENA), followed by additional world cinema hubs
 * so every legacy `/origin/*` URL remains 200 OK.
 */
export const ORIGIN_CATALOG: OriginCatalogItem[] = [
  // --- Tier-1 Americas & Oceania ---
  {
    slug: 'united-states-english',
    label: 'United States / English',
    countryCodes: ['US'],
    languageCodes: ['en'],
    tier: 1,
  },
  { slug: 'canada', label: 'Canada', countryCodes: ['CA'], languageCodes: [], tier: 1 },
  { slug: 'australia', label: 'Australia', countryCodes: ['AU'], languageCodes: [], tier: 1 },
  { slug: 'new-zealand', label: 'New Zealand', countryCodes: ['NZ'], languageCodes: [], tier: 1 },

  // --- Tier-1 Europe ---
  { slug: 'united-kingdom', label: 'United Kingdom', countryCodes: ['GB'], languageCodes: [], tier: 1 },
  { slug: 'ireland', label: 'Ireland', countryCodes: ['IE'], languageCodes: [], tier: 1 },
  { slug: 'france-french', label: 'France / French', countryCodes: ['FR'], languageCodes: ['fr'], tier: 1 },
  { slug: 'germany-german', label: 'Germany / German', countryCodes: ['DE'], languageCodes: ['de'], tier: 1 },
  { slug: 'spain-spanish', label: 'Spain / Spanish', countryCodes: ['ES'], languageCodes: [], tier: 1 },
  { slug: 'italy-italian', label: 'Italy / Italian', countryCodes: ['IT'], languageCodes: ['it'], tier: 1 },
  {
    slug: 'nordic',
    label: 'Nordic (Sweden, Norway, Denmark & Finland)',
    countryCodes: ['SE', 'NO', 'DK', 'FI'],
    languageCodes: ['sv', 'no', 'da', 'fi'],
    tier: 1,
  },
  { slug: 'netherlands-dutch', label: 'Netherlands / Dutch', countryCodes: ['NL'], languageCodes: ['nl'], tier: 1 },
  { slug: 'belgium', label: 'Belgium', countryCodes: ['BE'], languageCodes: [], tier: 1 },
  { slug: 'switzerland', label: 'Switzerland', countryCodes: ['CH'], languageCodes: [], tier: 1 },
  { slug: 'austria', label: 'Austria', countryCodes: ['AT'], languageCodes: [], tier: 1 },
  { slug: 'iceland', label: 'Iceland', countryCodes: ['IS'], languageCodes: ['is'], tier: 1 },
  { slug: 'luxembourg', label: 'Luxembourg', countryCodes: ['LU'], languageCodes: [], tier: 1 },

  // --- Tier-1 High-CPM Asia & MENA ---
  {
    slug: 'japan-japanese',
    label: 'Japan / Japanese',
    countryCodes: ['JP'],
    languageCodes: ['ja'],
    tier: 1,
  },
  {
    slug: 'south-korea-korean',
    label: 'South Korea / Korean',
    countryCodes: ['KR'],
    languageCodes: ['ko'],
    tier: 1,
  },
  { slug: 'singapore', label: 'Singapore', countryCodes: ['SG'], languageCodes: [], tier: 1 },
  { slug: 'israel', label: 'Israel', countryCodes: ['IL'], languageCodes: ['he'], tier: 1 },
  { slug: 'united-arab-emirates', label: 'United Arab Emirates', countryCodes: ['AE'], languageCodes: [], tier: 1 },
  { slug: 'saudi-arabia', label: 'Saudi Arabia', countryCodes: ['SA'], languageCodes: [], tier: 1 },

  // --- Additional World Cinema Hubs ---
  { slug: 'poland-polish', label: 'Poland / Polish', countryCodes: ['PL'], languageCodes: ['pl'], tier: 2 },
  { slug: 'hong-kong-cantonese', label: 'Hong Kong / Cantonese', countryCodes: ['HK'], languageCodes: ['cn'], tier: 2 },
  { slug: 'taiwan', label: 'Taiwan', countryCodes: ['TW'], languageCodes: [], tier: 2 },
  { slug: 'china-mandarin', label: 'China / Mandarin', countryCodes: ['CN'], languageCodes: ['zh'], tier: 2 },
  { slug: 'india-hindi', label: 'India / Hindi', countryCodes: ['IN'], languageCodes: ['hi'], tier: 2 },
  { slug: 'mexico-spanish', label: 'Mexico / Spanish', countryCodes: ['MX'], languageCodes: ['es'], tier: 2 },
  { slug: 'indonesia-indonesian', label: 'Indonesia / Indonesian', countryCodes: ['ID'], languageCodes: ['id'], tier: 2 },
  { slug: 'malaysia-malay', label: 'Malaysia / Malay', countryCodes: ['MY'], languageCodes: ['ms'], tier: 2 },
  { slug: 'philippines-filipino', label: 'Philippines / Filipino', countryCodes: ['PH'], languageCodes: ['tl'], tier: 2 },
  { slug: 'thailand-thai', label: 'Thailand / Thai', countryCodes: ['TH'], languageCodes: ['th'], tier: 2 },
  { slug: 'romania-romanian', label: 'Romania / Romanian', countryCodes: ['RO'], languageCodes: ['ro'], tier: 2 },
  { slug: 'russia-russian', label: 'Russia / Russian', countryCodes: ['RU'], languageCodes: ['ru'], tier: 2 },
];

export function getPopularCatalogItem(slug: string) {
  return POPULAR_CATALOG.find((item) => item.slug === slug);
}

export function getOriginCatalogItem(slug: string) {
  return ORIGIN_CATALOG.find((item) => item.slug === slug);
}
