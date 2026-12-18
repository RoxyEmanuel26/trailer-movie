'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import { providerRegion, providerRegionCodes } from '@/lib/provider-region';
import {
  detectTier1CountryFromClient,
  getTier1StreamingTerritoryByCode,
  isTier1MultiCountryPlatform,
  streamingTerritoryPath,
} from '@/lib/tier1-geo';
import { matchStreamingCatalogSlug } from '@/lib/streaming-catalog';

export interface WatchProvidersProps {
  providers?: any;
  links?: any[];
  movieSlug?: string;
  movieTitle?: string;
}

interface UnifiedProvider {
  id: string | number;
  name: string;
  normalizedName: string;
  logoUrl: string | null;
  directUrl: string;
  fallbackLink?: string | null;
  priorityScore: number;
  types: Set<'stream' | 'rent' | 'buy'>;
}

/**
 * Normalizes provider names to eliminate duplicate variants like
 * "Netflix Standard with Ads", "Prime Video with ads", etc.
 */
function normalizeProviderName(rawName: string): string {
  const norm = rawName.trim();
  if (/^netflix/i.test(norm)) return 'Netflix';
  if (/amazon|prime video/i.test(norm)) return 'Prime Video';
  if (/apple/i.test(norm)) return 'Apple TV';
  if (/disney/i.test(norm)) return 'Disney+';
  if (/google/i.test(norm)) return 'Google Play';
  if (/youtube/i.test(norm)) return 'YouTube';
  if (/hbo|max/i.test(norm) && !/maxdome/i.test(norm)) return 'Max';
  if (/sky|now tv/i.test(norm)) return 'Sky';
  if (/canal/i.test(norm)) return 'CANAL+';
  if (/^wow/i.test(norm)) return 'WOW';
  if (/paramount/i.test(norm)) return 'Paramount+';
  if (/peacock/i.test(norm)) return 'Peacock';
  if (/shudder/i.test(norm)) return 'Shudder';
  if (/bbc iplayer/i.test(norm)) return 'BBC iPlayer';
  if (/^itvx|^itv\b/i.test(norm)) return 'ITVX';
  if (/channel 4|all 4/i.test(norm)) return 'Channel 4';
  if (/criterion/i.test(norm)) return 'Criterion Channel';
  if (/amc\+|amc plus/i.test(norm)) return 'AMC+';
  if (/mgm\+|mgm plus/i.test(norm)) return 'MGM+';
  if (/roku channel/i.test(norm)) return 'The Roku Channel';
  if (/kanopy/i.test(norm)) return 'Kanopy';
  if (/fubo/i.test(norm)) return 'fuboTV';
  if (/filmin/i.test(norm)) return 'Filmin';
  if (/movistar/i.test(norm)) return 'Movistar Plus+';
  if (/molotov/i.test(norm)) return 'Molotov TV';
  if (/maxdome/i.test(norm)) return 'maxdome';
  if (/viaplay/i.test(norm)) return 'Viaplay';
  if (/u-next/i.test(norm)) return 'U-NEXT';
  if (/^fod/i.test(norm)) return 'FOD';
  if (/watcha/i.test(norm)) return 'Watcha';
  if (/wavve/i.test(norm)) return 'wavve';
  if (/tving/i.test(norm)) return 'TVING';
  if (/stan/i.test(norm)) return 'Stan';
  if (/sbs on demand/i.test(norm)) return 'SBS On Demand';
  if (/vidio/i.test(norm)) return 'Vidio';
  if (/catchplay/i.test(norm)) return 'Catchplay+';
  if (/viu/i.test(norm)) return 'Viu';
  if (/bioskop/i.test(norm)) return 'Bioskop Online';
  if (/plex/i.test(norm)) return 'Plex';
  if (/rakuten/i.test(norm)) return 'Rakuten TV';
  if (/vudu|fandango/i.test(norm)) return 'Fandango at Home';
  if (/tubi/i.test(norm)) return 'Tubi';
  if (/pluto/i.test(norm)) return 'Pluto TV';
  if (/crunchyroll/i.test(norm)) return 'Crunchyroll';
  if (/crave/i.test(norm)) return 'Crave';
  if (/starz/i.test(norm)) return 'Starz';
  return norm;
}

const AMAZON_DOMAIN_BY_COUNTRY: Record<string, string> = {
  US: 'www.amazon.com',
  GB: 'www.amazon.co.uk',
  DE: 'www.amazon.de',
  AT: 'www.amazon.de',
  JP: 'www.amazon.co.jp',
  CA: 'www.amazon.ca',
  AU: 'www.amazon.com.au',
  FR: 'www.amazon.fr',
  BE: 'www.amazon.fr',
  ES: 'www.amazon.es',
  IT: 'www.amazon.it',
  NL: 'www.amazon.nl',
  SE: 'www.amazon.se',
  SG: 'www.amazon.sg',
};

const QUICK_COUNTRY_CODES = ['US', 'GB', 'CA', 'AU', 'DE', 'JP'] as const;

// Deterministic English region names avoid SSR/client hydration mismatches caused by
// differing ICU/CLDR versions between Node.js and browser runtimes (e.g., TR, CZ, MK, SZ).
const REGION_NAMES_EN: Record<string, string> = {
  AD: 'Andorra', AE: 'United Arab Emirates', AG: 'Antigua & Barbuda', AL: 'Albania',
  AO: 'Angola', AR: 'Argentina', AT: 'Austria', AU: 'Australia', AZ: 'Azerbaijan',
  BA: 'Bosnia & Herzegovina', BB: 'Barbados', BE: 'Belgium', BF: 'Burkina Faso',
  BG: 'Bulgaria', BH: 'Bahrain', BM: 'Bermuda', BO: 'Bolivia', BR: 'Brazil',
  BS: 'Bahamas', BY: 'Belarus', BZ: 'Belize', CA: 'Canada', CD: 'Congo - Kinshasa',
  CH: 'Switzerland', CI: 'Côte d’Ivoire', CL: 'Chile', CM: 'Cameroon', CN: 'China',
  CO: 'Colombia', CR: 'Costa Rica', CU: 'Cuba', CV: 'Cape Verde', CY: 'Cyprus',
  CZ: 'Czech Republic', DE: 'Germany', DK: 'Denmark', DO: 'Dominican Republic',
  DZ: 'Algeria', EC: 'Ecuador', EE: 'Estonia', EG: 'Egypt', ES: 'Spain',
  FI: 'Finland', FJ: 'Fiji', FR: 'France', GB: 'United Kingdom', GF: 'French Guiana',
  GG: 'Guernsey', GH: 'Ghana', GI: 'Gibraltar', GQ: 'Equatorial Guinea', GR: 'Greece',
  GT: 'Guatemala', GY: 'Guyana', HK: 'Hong Kong', HN: 'Honduras', HR: 'Croatia',
  HU: 'Hungary', ID: 'Indonesia', IE: 'Ireland', IL: 'Israel', IN: 'India',
  IQ: 'Iraq', IS: 'Iceland', IT: 'Italy', JM: 'Jamaica', JO: 'Jordan', JP: 'Japan',
  KE: 'Kenya', KR: 'South Korea', KW: 'Kuwait', KZ: 'Kazakhstan', LB: 'Lebanon',
  LC: 'St. Lucia', LI: 'Liechtenstein', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia',
  LY: 'Libya', MA: 'Morocco', MC: 'Monaco', MD: 'Moldova', ME: 'Montenegro',
  MG: 'Madagascar', MK: 'North Macedonia', ML: 'Mali', MT: 'Malta', MU: 'Mauritius',
  MW: 'Malawi', MX: 'Mexico', MY: 'Malaysia', MZ: 'Mozambique', NE: 'Niger',
  NG: 'Nigeria', NI: 'Nicaragua', NL: 'Netherlands', NO: 'Norway', NZ: 'New Zealand',
  OM: 'Oman', PA: 'Panama', PE: 'Peru', PF: 'French Polynesia', PG: 'Papua New Guinea',
  PH: 'Philippines', PK: 'Pakistan', PL: 'Poland', PS: 'Palestinian Territories',
  PT: 'Portugal', PY: 'Paraguay', QA: 'Qatar', RO: 'Romania', RS: 'Serbia',
  RU: 'Russia', SA: 'Saudi Arabia', SC: 'Seychelles', SE: 'Sweden', SG: 'Singapore',
  SI: 'Slovenia', SK: 'Slovakia', SM: 'San Marino', SN: 'Senegal', SV: 'El Salvador',
  SZ: 'Eswatini', TC: 'Turks & Caicos Islands', TD: 'Chad', TH: 'Thailand',
  TN: 'Tunisia', TR: 'Turkey', TT: 'Trinidad & Tobago', TW: 'Taiwan', TZ: 'Tanzania',
  UA: 'Ukraine', UG: 'Uganda', US: 'United States', UY: 'Uruguay', VA: 'Vatican City',
  VE: 'Venezuela', VN: 'Vietnam', XK: 'Kosovo', YE: 'Yemen', ZA: 'South Africa',
  ZM: 'Zambia', ZW: 'Zimbabwe',
};

function getRegionDisplayName(code: string): string {
  const upper = code.trim().toUpperCase();
  return REGION_NAMES_EN[upper] || upper;
}

/**
 * Builds direct watch/search deep links on the streaming platform
 * so clicking immediately opens that service ready to check availability.
 */
export function getDirectWatchUrl(
  providerName: string,
  movieTitle: string,
  countryCode?: string,
): string {
  const norm = providerName.toLowerCase();
  const titleEnc = encodeURIComponent(movieTitle.trim());
  const region = countryCode?.trim().toUpperCase() || 'US';

  // 1. Netflix
  if (norm.includes('netflix')) {
    return `https://www.netflix.com/search?q=${titleEnc}`;
  }
  // 2. Amazon Prime Video / Amazon Video (country-aware regional storefront)
  if (norm.includes('prime') || norm.includes('amazon')) {
    const amazonHost = AMAZON_DOMAIN_BY_COUNTRY[region] || 'www.amazon.com';
    return `https://${amazonHost}/s?k=${titleEnc}&i=instant-video`;
  }
  // 3. Disney Plus
  if (norm.includes('disney')) {
    return `https://www.disneyplus.com/search?q=${titleEnc}`;
  }
  // 4. Apple TV / iTunes Store
  if (norm.includes('apple')) {
    return `https://tv.apple.com/search?term=${titleEnc}`;
  }
  // 5. Google Play Movies & TV / Google TV
  if (norm.includes('google')) {
    return `https://play.google.com/store/search?q=${titleEnc}&c=movies`;
  }
  // 6. YouTube Movies & TV
  if (norm.includes('youtube')) {
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${movieTitle} movie`)}`;
  }
  // 7. Max / HBO Max
  if (norm.includes('max') || norm.includes('hbo')) {
    return `https://play.max.com/search?q=${titleEnc}`;
  }
  // 8. Hulu
  if (norm.includes('hulu')) {
    return `https://www.hulu.com/search?q=${titleEnc}`;
  }
  // 9. Paramount+
  if (norm.includes('paramount')) {
    return `https://www.paramountplus.com/search/?q=${titleEnc}`;
  }
  // 10. Peacock
  if (norm.includes('peacock')) {
    return `https://www.peacocktv.com/search?q=${titleEnc}`;
  }
  // 10b. Tier-1 UK & specialty platforms
  if (norm.includes('shudder')) {
    return `https://www.shudder.com/search?q=${titleEnc}`;
  }
  if (norm.includes('bbc iplayer')) {
    return `https://www.bbc.co.uk/iplayer/search?q=${titleEnc}`;
  }
  if (norm.includes('itvx') || norm === 'itv') {
    return `https://www.itv.com/watch?q=${titleEnc}`;
  }
  if (norm.includes('channel 4') || norm.includes('all 4')) {
    return `https://www.channel4.com/search?q=${titleEnc}`;
  }
  if (norm.includes('criterion')) {
    return `https://www.criterionchannel.com/search?q=${titleEnc}`;
  }
  if (norm.includes('amc+') || norm.includes('amc plus')) {
    return `https://www.amcplus.com/search?q=${titleEnc}`;
  }
  if (norm.includes('mgm+') || norm.includes('mgm plus')) {
    return `https://www.mgmplus.com/search?q=${titleEnc}`;
  }
  // 11. Vidio
  if (norm.includes('vidio')) {
    return `https://www.vidio.com/search?q=${titleEnc}`;
  }
  // 12. Catchplay+ (country-aware instead of hardcoded /id/)
  if (norm.includes('catchplay')) {
    const cpRegion = region === 'ID' ? 'id' : region === 'SG' ? 'sg' : 'tw';
    return `https://www.catchplay.com/${cpRegion}/search?q=${titleEnc}`;
  }
  // 13. Viu (country-aware instead of hardcoded /id/)
  if (norm.includes('viu')) {
    const viuPath = region === 'ID' ? 'id/id' : region === 'HK' ? 'hk/en' : 'sg/en';
    return `https://www.viu.com/ott/${viuPath}/all/search?keyword=${titleEnc}`;
  }
  // 14. Bioskop Online
  if (norm.includes('bioskop')) {
    return `https://bioskoponline.com/search?q=${titleEnc}`;
  }
  // 15. Plex
  if (norm.includes('plex')) {
    return `https://app.plex.tv/desktop/#!/search?query=${titleEnc}`;
  }
  // 16. Vudu / Fandango at Home
  if (norm.includes('vudu') || norm.includes('fandango')) {
    return `https://www.vudu.com/content/movies/search?searchString=${titleEnc}`;
  }
  // 17. Tubi TV
  if (norm.includes('tubi')) {
    return `https://tubitv.com/search/${titleEnc}`;
  }
  // 18. Pluto TV
  if (norm.includes('pluto')) {
    return `https://pluto.tv/en/search/details/movies/${titleEnc}`;
  }
  // 19. Rakuten TV
  if (norm.includes('rakuten')) {
    return `https://rakuten.tv/search?q=${titleEnc}`;
  }
  // 20. Sky Store / Sky
  if (norm.includes('sky')) {
    return `https://www.skystore.com/search?term=${titleEnc}`;
  }
  // 21. Crunchyroll
  if (norm.includes('crunchyroll')) {
    return `https://www.crunchyroll.com/search?q=${titleEnc}`;
  }
  // 22. Crave
  if (norm.includes('crave')) {
    return `https://www.crave.ca/en/search?q=${titleEnc}`;
  }
  // 23. Starz
  if (norm.includes('starz')) {
    return `https://www.starz.com/us/en/search?query=${titleEnc}`;
  }
  // 24. CANAL+
  if (norm.includes('canal')) {
    return `https://www.canalplus.com/recherche/${titleEnc}`;
  }
  // 25. MUBI
  if (norm.includes('mubi')) {
    return `https://mubi.com/search?query=${titleEnc}`;
  }
  // 26. WOW (Sky Deutschland)
  if (norm.includes('wow')) {
    return `https://www.wowtv.de/search?q=${titleEnc}`;
  }
  // 27. Viaplay
  if (norm.includes('viaplay')) {
    return `https://viaplay.com/search?query=${titleEnc}`;
  }
  // 28. The Roku Channel
  if (norm.includes('roku')) {
    return `https://therokuchannel.roku.com/search/${titleEnc}`;
  }
  // 29. Kanopy
  if (norm.includes('kanopy')) {
    return `https://www.kanopy.com/en/search?query=${titleEnc}`;
  }
  // 30. Stan (Australia)
  if (norm === 'stan') {
    return `https://www.stan.com.au/watch?search=${titleEnc}`;
  }
  // 31. Filmin (Spain)
  if (norm.includes('filmin')) {
    return `https://www.filmin.es/buscar?q=${titleEnc}`;
  }
  // 32. U-NEXT (Japan)
  if (norm.includes('u-next')) {
    return `https://video.unext.jp/freeword?query=${titleEnc}`;
  }
  // 33. Watcha (South Korea)
  if (norm.includes('watcha')) {
    return `https://watcha.com/search?query=${titleEnc}`;
  }
  // 34. wavve (South Korea)
  if (norm.includes('wavve')) {
    return `https://www.wavve.com/search?searchWord=${titleEnc}`;
  }
  // 35. TVING (South Korea)
  if (norm.includes('tving')) {
    return `https://www.tving.com/search?keyword=${titleEnc}`;
  }

  // Fallback: Official provider search query without piracy phrasing
  return `https://www.google.com/search?q=${encodeURIComponent(`"${movieTitle}" ${providerName} official streaming`)}`;
}

const POPULAR_WEIGHTS: Record<string, number> = {
  netflix: 100,
  'prime video': 95,
  'disney+': 90,
  'apple tv': 86,
  max: 84,
  hulu: 80,
  'paramount+': 78,
  peacock: 76,
  'bbc iplayer': 75,
  sky: 74,
  itvx: 73,
  'canal+': 72,
  crave: 71,
  stan: 70,
  'channel 4': 69,
  'u-next': 69,
  shudder: 68,
  'criterion channel': 68,
  watcha: 68,
  wavve: 67,
  'amc+': 67,
  'mgm+': 66,
  starz: 66,
  tving: 66,
  viaplay: 65,
  filmin: 64,
  'movistar plus+': 63,
  'the roku channel': 62,
  kanopy: 61,
  tubi: 60,
  'pluto tv': 59,
  'fandango at home': 58,
  fubotv: 57,
  crunchyroll: 56,
  mubi: 55,
  'rakuten tv': 54,
  'sbs on demand': 53,
  maxdome: 52,
  'molotov tv': 51,
  fod: 50,
  youtube: 49,
  'google play': 48,
  plex: 46,
  vidio: 40,
  'catchplay+': 39,
  viu: 38,
};

function getProviderScore(normalizedName: string, displayPriority?: number): number {
  const lower = normalizedName.toLowerCase();
  for (const [key, weight] of Object.entries(POPULAR_WEIGHTS)) {
    if (lower === key || lower.includes(key)) return weight;
  }
  return 30 - Math.min(displayPriority ?? 20, 25);
}

export function WatchProviders({ providers, links, movieSlug, movieTitle }: WatchProvidersProps) {
  const [filter, setFilter] = React.useState<'all' | 'stream' | 'rent_buy'>('all');
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [preferredCountry, setPreferredCountry] = React.useState('US');
  const countryCodes = React.useMemo(() => providerRegionCodes(links), [links]);

  // Client-only Tier-1 locale/timezone auto-selection after mount.
  // SSR remains deterministically 'US' so Googlebot never sees locale-cloaked HTML.
  React.useEffect(() => {
    const detected = detectTier1CountryFromClient();
    if (detected && countryCodes.includes(detected)) {
      setPreferredCountry(detected);
    }
  }, [countryCodes]);

  const countryCode = providerRegion(countryCodes, preferredCountry);
  const regionalLinks = countryCode ? links?.filter((link) => link.countryCode === countryCode) : links;
  const quickCountries = React.useMemo(
    () => QUICK_COUNTRY_CODES.filter((code) => countryCodes.includes(code)),
    [countryCodes],
  );

  const effectiveTitle = movieTitle?.trim() || movieSlug?.replace(/-/g, ' ') || 'Movie';

  // 1. Unify, normalize, and deduplicate providers
  const providerMap = new Map<string, UnifiedProvider>();

  // A. Parse from database relations (`links`)
  if (regionalLinks && Array.isArray(regionalLinks) && regionalLinks.length > 0) {
    for (const l of regionalLinks) {
      if (!l.provider) continue;
      const rawName = l.provider.name;
      const normalized = normalizeProviderName(rawName);
      const accessCategory: 'stream' | 'rent' | 'buy' =
        l.accessType === 'FLATRATE' || l.accessType === 'FREE' || l.accessType === 'ADS'
          ? 'stream'
          : l.accessType === 'RENT'
            ? 'rent'
            : 'buy';

      const existing = providerMap.get(normalized);
      if (existing) {
        existing.types.add(accessCategory);
        // Prefer higher resolution / existing logo
        if (!existing.logoUrl && l.provider.logoUrl) {
          existing.logoUrl = l.provider.logoUrl;
        }
      } else {
        providerMap.set(normalized, {
          id: l.provider.id || l.provider.tmdbId,
          name: normalized,
          normalizedName: normalized,
          logoUrl: l.provider.logoUrl,
          directUrl: getDirectWatchUrl(normalized, effectiveTitle, countryCode),
          fallbackLink: l.linkUrl,
          priorityScore: getProviderScore(normalized, l.provider.displayPriority),
          types: new Set([accessCategory]),
        });
      }
    }
  }

  // B. Parse from JSON fallback if links is empty or supplemental
  if (providerMap.size === 0 && providers && typeof providers === 'object') {
    const listFlatrate = Array.isArray(providers.flatrate) ? providers.flatrate : [];
    const listFree = Array.isArray(providers.free) ? providers.free : [];
    const listAds = Array.isArray(providers.ads) ? providers.ads : [];
    const listRent = Array.isArray(providers.rent) ? providers.rent : [];
    const listBuy = Array.isArray(providers.buy) ? providers.buy : [];

    const processItems = (items: any[], cat: 'stream' | 'rent' | 'buy') => {
      for (const p of items) {
        if (!p || typeof p !== 'object' || typeof p.provider_name !== 'string' || !p.provider_name.trim()) {
          continue;
        }
        const normalized = normalizeProviderName(p.provider_name);
        const existing = providerMap.get(normalized);
        if (existing) {
          existing.types.add(cat);
          if (!existing.logoUrl && typeof p.logo_path === 'string' && p.logo_path.trim()) {
            existing.logoUrl = `https://image.tmdb.org/t/p/w92${p.logo_path}`;
          }
        } else {
          providerMap.set(normalized, {
            id: p.provider_id ?? normalized,
            name: normalized,
            normalizedName: normalized,
            logoUrl: typeof p.logo_path === 'string' && p.logo_path.trim()
              ? `https://image.tmdb.org/t/p/w92${p.logo_path}`
              : null,
            directUrl: getDirectWatchUrl(normalized, effectiveTitle, countryCode),
            fallbackLink: typeof providers.link === 'string' ? providers.link : null,
            priorityScore: getProviderScore(normalized, typeof p.display_priority === 'number' ? p.display_priority : undefined),
            types: new Set([cat]),
          });
        }
      }
    };

    processItems(listFlatrate, 'stream');
    processItems(listFree, 'stream');
    processItems(listAds, 'stream');
    processItems(listRent, 'rent');
    processItems(listBuy, 'buy');
  }

  // Sort providers by priority score (Netflix, Prime Video, Disney+, Apple TV first)
  const allProviders = Array.from(providerMap.values()).sort(
    (a, b) => b.priorityScore - a.priorityScore
  );

  if (allProviders.length === 0) {
    return (
      <div className="rounded-2xl border bg-card/50 p-4">
        <h3 className="mb-1 text-sm font-semibold text-muted-foreground">Official Streaming &amp; Rental Options</h3>
        <p className="text-xs text-muted-foreground/70">
          Licensed streaming availability is not listed for this title yet. MovieFlix does not host full movies.
        </p>
      </div>
    );
  }

  // Filter based on active tab
  const filteredProviders = allProviders.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'stream') return p.types.has('stream');
    if (filter === 'rent_buy') return p.types.has('rent') || p.types.has('buy');
    return true;
  });

  const streamCount = allProviders.filter((p) => p.types.has('stream')).length;
  const rentBuyCount = allProviders.filter((p) => p.types.has('rent') || p.types.has('buy')).length;

  // Collapse / Expand threshold
  const INITIAL_LIMIT = 6;
  const shouldTruncate = filteredProviders.length > INITIAL_LIMIT;
  const displayProviders =
    isExpanded || !shouldTruncate ? filteredProviders : filteredProviders.slice(0, INITIAL_LIMIT);

  const hiddenCount = filteredProviders.length - INITIAL_LIMIT;

  return (
    <section aria-labelledby="watch-providers-heading" className="overflow-hidden rounded-2xl border bg-card shadow-sm">

      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
        <div>
          <h3 id="watch-providers-heading" className="text-base font-bold tracking-tight text-foreground">Official Streaming &amp; Rental Options</h3>
          <p className="mt-1 text-xs leading-4 text-muted-foreground">Licensed third-party subscription, rental &amp; purchase platforms</p>
        </div>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary">
          {allProviders.length} {allProviders.length === 1 ? 'service' : 'services'}
        </span>
      </div>

      {countryCodes.length ? (
        <div className="mx-4 mb-3 flex flex-col gap-2">
          {quickCountries.length > 1 ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick country switcher">
              {quickCountries.map((code) => {
                const territory = getTier1StreamingTerritoryByCode(code);
                const label = territory?.shortName || code;
                const active = countryCode === code;
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPreferredCountry(code);
                      setFilter('all');
                      setIsExpanded(false);
                    }}
                    className={`inline-flex min-h-9 cursor-pointer items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? 'border-primary/50 bg-primary/12 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            <span>Viewing country</span>
            <select
              aria-label="Viewing country"
              value={countryCode}
              onChange={(event) => {
                setPreferredCountry(event.target.value);
                setFilter('all');
                setIsExpanded(false);
              }}
              className="min-h-11 min-w-0 w-full rounded-xl border bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
            >
              {countryCodes.map((code) => (
                <option key={code} value={code}>
                  {getRegionDisplayName(code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      <p className="px-4 pb-3 text-xs leading-5 text-muted-foreground">Availability may change. Confirm access and pricing with the service.</p>

      {/* Filter Tabs if both stream and rent/buy exist */}
      {streamCount > 0 && rentBuyCount > 0 && (
        <div className="mx-4 grid grid-cols-3 gap-1 rounded-xl border bg-muted/60 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`min-h-11 cursor-pointer rounded-lg px-1.5 py-1 text-center text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              filter === 'all'
                ? 'bg-background shadow-xs text-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All ({allProviders.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('stream')}
            aria-pressed={filter === 'stream'}
            className={`min-h-11 cursor-pointer rounded-lg px-1.5 py-1 text-center text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              filter === 'stream'
                ? 'bg-background shadow-xs text-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Stream ({streamCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('rent_buy')}
            aria-pressed={filter === 'rent_buy'}
            className={`min-h-11 cursor-pointer rounded-lg px-1.5 py-1 text-center text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              filter === 'rent_buy'
                ? 'bg-background shadow-xs text-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Rent / Buy ({rentBuyCount})
          </button>
        </div>
      )}

      {/* Provider Grid: 2-col Phone, 3-col Tablet, full-width 1-col Desktop sidebar so service names never truncate */}
      <div className="grid min-h-[16rem] content-start grid-cols-2 gap-2 px-4 pb-4 pt-3 sm:grid-cols-3 lg:grid-cols-1" aria-live="polite">
        {displayProviders.map((provider) => {
          const isStream = provider.types.has('stream');
          const isRentBuy = provider.types.has('rent') || provider.types.has('buy');
          const badgeText =
            isStream && isRentBuy ? 'Stream / Rent' : isStream ? 'Subscription' : 'Rent / Buy';

          return (
            <a
              key={provider.normalizedName}
              href={provider.directUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Find "${effectiveTitle}" on ${provider.name} ↗`}
              aria-label={`Find ${effectiveTitle} on ${provider.name} (${badgeText})`}
              className="group relative flex min-h-[3.75rem] min-w-0 items-center gap-2.5 rounded-xl border bg-background p-2.5 shadow-xs transition-[border-color,background-color,transform] hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/[0.03] active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transform-none sm:min-h-16"
            >
              {/* Logo / Thumbnail */}
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted shadow-xs sm:h-10 sm:w-10">
                {provider.logoUrl ? (
                  <Image
                    src={provider.logoUrl}
                    alt={provider.name}
                    fill
                    sizes="(max-width: 639px) 36px, 40px"
                    className="object-cover transition-transform group-hover:scale-105 duration-200"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-muted px-1 text-center text-[10px] font-bold text-muted-foreground">
                    {provider.name.slice(0, 4)}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 pr-4">
                <span className="block truncate text-xs font-semibold leading-tight text-foreground group-hover:text-primary sm:text-sm">
                  {provider.name}
                </span>
                <span className="mt-1 block truncate text-[11px] font-medium text-muted-foreground">
                  {badgeText}
                </span>
              </div>
              <ExternalLink className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/60 transition-colors group-hover:text-primary" aria-hidden="true" />
            </a>
          );
        })}
      </div>

      {/* Expand / Collapse Button */}
      {shouldTruncate && (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="mx-4 mb-4 flex min-h-11 w-[calc(100%-2rem)] cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isExpanded ? (
            <>
              <span>Show less</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              <span>+{hiddenCount} more services</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      )}

      {(() => {
        const activeTerritory = getTier1StreamingTerritoryByCode(countryCode);
        const relatedHubs: Array<{ href: string; label: string }> = [];
        const seen = new Set<string>();
        for (const p of allProviders) {
          if (relatedHubs.length >= 3) break;
          const slug = matchStreamingCatalogSlug(p.normalizedName);
          if (!slug || seen.has(slug)) continue;
          seen.add(slug);
          if (activeTerritory && isTier1MultiCountryPlatform(slug)) {
            relatedHubs.push({
              href: streamingTerritoryPath(slug, activeTerritory.slug),
              label: `More on ${p.name} ${activeTerritory.shortName}`,
            });
          } else {
            relatedHubs.push({
              href: `/streaming/${slug}`,
              label: `More on ${p.name}`,
            });
          }
        }
        return relatedHubs.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 border-t bg-muted/10 px-4 py-3 text-xs">
            {relatedHubs.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className="inline-flex min-h-8 items-center rounded-lg border border-primary/25 bg-background px-2.5 py-1 font-medium text-primary transition hover:border-primary hover:bg-primary/5"
              >
                {item.label} →
              </Link>
            ))}
          </div>
        ) : null;
      })()}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t bg-muted/20 px-4 py-3 text-[10px] leading-4 text-muted-foreground">
        <span>Licensed services only · MovieFlix does not host full movies</span>
        <a
          href="https://www.justwatch.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium opacity-80 transition hover:text-primary hover:underline"
        >
          Data by JustWatch ↗
        </a>
      </div>
    </section>
  );
}

export function WatchProvidersSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card p-4 animate-pulse">
      <div className="h-4 w-24 bg-muted rounded mb-3"></div>
      <div className="grid grid-cols-2 gap-2.5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex min-h-[3.75rem] items-center gap-2 rounded-xl border p-2">
            <div className="h-9 w-9 shrink-0 bg-muted rounded-lg"></div>
            <div className="h-2 w-14 bg-muted rounded"></div>
          </div>
        ))}
      </div>
    </div>
  );
}
