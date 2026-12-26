export interface StreamingCatalogItem {
  slug: string;
  label: string;
  tmdbIds: number[];
  accessLabel: string;
  tagline: string;
  description: string;
  regionFocus?: 'global' | 'americas-oceania' | 'europe' | 'asia-tier1' | 'regional';
}

/**
 * Ordered by Tier-1 high-CPM market reach:
 * 1. Global Tier-1 Flagships (US, UK, CA, AU, EU, JP, KR, SG)
 * 2. Tier-1 Americas & Oceania (US, Canada, Australia)
 * 3. Tier-1 Europe (UK, DE, FR, ES, IT, Nordic, Benelux)
 * 4. Tier-1 High-CPM Asia (Japan & South Korea)
 * 5. Additional Regional Services (preserved 200 OK for existing links)
 */
export const STREAMING_CATALOG: StreamingCatalogItem[] = [
  // --- 1. Global Tier-1 Flagships ---
  {
    slug: 'netflix',
    label: 'Netflix',
    tmdbIds: [8, 175, 1796],
    accessLabel: 'Subscription streaming',
    tagline: 'Original films, global blockbusters, and award-winning cinema streaming on Netflix.',
    description:
      'Discover movies on Netflix across the US, UK, Canada, Europe, Japan, and Korea with official trailers, cast credits, ratings, and guides.',
    regionFocus: 'global',
  },
  {
    slug: 'prime-video',
    label: 'Prime Video',
    tmdbIds: [9, 10, 119, 613, 2100],
    accessLabel: 'Subscription, rental & purchase',
    tagline: 'Amazon Originals, theatrical hits, and deep genre classics on Prime Video.',
    description:
      'Browse movies to stream, rent, or buy on Amazon Prime Video across the US, UK, Canada, Europe, and Japan with official trailers and ratings.',
    regionFocus: 'global',
  },
  {
    slug: 'disney-plus',
    label: 'Disney+',
    tmdbIds: [337, 122],
    accessLabel: 'Subscription streaming',
    tagline: 'Disney, Pixar, Marvel, Star Wars, and family adventure films on Disney+.',
    description:
      'Explore movies streaming on Disney+ across North America, Europe, Australia, Japan, and South Korea with trailers, cast credits, and ratings.',
    regionFocus: 'global',
  },
  {
    slug: 'apple-tv',
    label: 'Apple TV',
    tmdbIds: [350, 2],
    accessLabel: 'Subscription, rental & purchase',
    tagline: 'Apple Original Films and premier digital theatrical releases on Apple TV.',
    description:
      'Find movies available on Apple TV and Apple TV Store, with high-definition trailers, director and cast credits, audience scores, and regional viewing details.',
    regionFocus: 'global',
  },
  {
    slug: 'max',
    label: 'Max',
    tmdbIds: [1899, 425],
    accessLabel: 'Subscription streaming',
    tagline: 'Warner Bros. theatrical releases, HBO films, and acclaimed cinema on Max.',
    description:
      'Browse movies streaming on Max and HBO across the US, Europe, Australia, and Singapore with official trailers, cast credits, and genres.',
    regionFocus: 'global',
  },
  {
    slug: 'paramount-plus',
    label: 'Paramount+',
    tmdbIds: [531, 1770, 2303, 2304, 2616],
    accessLabel: 'Subscription streaming',
    tagline: 'Paramount Pictures franchises, action tentpoles, and Showtime features.',
    description:
      'Discover movies streaming on Paramount+ across the US, UK, Canada, Australia, and Europe with official trailers, cast lists, and ratings.',
    regionFocus: 'global',
  },
  {
    slug: 'hulu',
    label: 'Hulu',
    tmdbIds: [15],
    accessLabel: 'Subscription streaming (US & Japan)',
    tagline: 'Contemporary indie standouts, studio hits, and genre favorites on Hulu.',
    description:
      'Explore movies available on Hulu in the United States and Japan with official trailers, cast and director guides, ratings, and regional streaming context.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'peacock',
    label: 'Peacock',
    tmdbIds: [386, 387],
    accessLabel: 'Subscription streaming (US)',
    tagline: 'Universal Pictures releases, horror hits, and classic cinema on Peacock.',
    description:
      'Browse movies streaming on Peacock with official trailers, cast and crew credits, audience ratings, and genre breakdowns.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'crunchyroll',
    label: 'Crunchyroll',
    tmdbIds: [283],
    accessLabel: 'Anime streaming',
    tagline: 'Theatrical anime features, fantasy adventures, and Japanese animation on Crunchyroll.',
    description:
      'Explore anime movies and theatrical features on Crunchyroll across North America, Europe, and Oceania with official trailers and voice cast.',
    regionFocus: 'global',
  },
  {
    slug: 'mubi',
    label: 'MUBI',
    tmdbIds: [11],
    accessLabel: 'Curated arthouse streaming',
    tagline: 'Festival winners, auteur cinema, and restored world classics curated on MUBI.',
    description:
      'Discover festival favorites, international cinema, and director-driven films streaming on MUBI, with trailers, credits, and editorial facts.',
    regionFocus: 'global',
  },

  // --- 2. Tier-1 Americas & Oceania (US, Canada, Australia) ---
  {
    slug: 'the-roku-channel',
    label: 'The Roku Channel',
    tmdbIds: [207],
    accessLabel: 'Ad-supported legal streaming (US)',
    tagline: 'Thousands of Hollywood catalog hits, documentaries, and Roku Originals in the US.',
    description:
      'Explore licensed movies available on The Roku Channel in the United States, complete with official YouTube trailers, cast credits, audience scores, and genre guides.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'kanopy',
    label: 'Kanopy',
    tmdbIds: [191],
    accessLabel: 'Library & university streaming (US, CA, AU, NZ)',
    tagline: 'Criterion classics, A24 indies, and festival documentaries available via public libraries on Kanopy.',
    description:
      'Browse acclaimed independent films, restored classics, and world cinema on Kanopy with official trailers, cast profiles, ratings, and release facts.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'tubi',
    label: 'Tubi',
    tmdbIds: [73],
    accessLabel: 'Ad-supported legal streaming (US, CA, UK, AU)',
    tagline: 'Thousands of cult classics, action thrillers, and genre gems on Tubi’s licensed ad-supported catalog.',
    description:
      'Explore licensed movies on Tubi across the US, Canada, UK, and Australia with official trailers, cast credits, genres, and release years.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'pluto-tv',
    label: 'Pluto TV',
    tmdbIds: [300],
    accessLabel: 'Ad-supported legal streaming (US, UK, CA & Europe)',
    tagline: 'Licensed studio catalog hits, sci-fi favorites, and genre classics streaming with ads on Pluto TV.',
    description:
      'Discover movies on Pluto TV across the US, UK, Canada, and Europe with official trailers, cast credits, and audience ratings.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'fubotv',
    label: 'fuboTV',
    tmdbIds: [257],
    accessLabel: 'Subscription streaming (US, Canada & Spain)',
    tagline: 'Studio movies, sports documentaries, and entertainment channel lineups on fuboTV.',
    description:
      'Browse movies available through fuboTV in the US, Canada, and Spain, featuring official trailers, cast profiles, audience scores, and genre breakdowns.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'fandango-at-home',
    label: 'Fandango at Home',
    tmdbIds: [7, 332],
    accessLabel: 'Digital rental, purchase & ad-supported (US)',
    tagline: 'New theatrical digital premieres, 4K library rentals, and licensed ad-supported films in the US.',
    description:
      'Discover movies available to rent, buy, or stream with ads on Fandango at Home (formerly Vudu), complete with official trailers, cast credits, and ratings.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'hoopla',
    label: 'Hoopla',
    tmdbIds: [212],
    accessLabel: 'Public library streaming (US & Canada)',
    tagline: 'Ad-free critically acclaimed films, indies, and classics streamable with a public library card on Hoopla.',
    description:
      'Browse licensed movies available with a public library card on Hoopla across North America, complete with official trailers, ratings, cast, and genre guides.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'crave',
    label: 'Crave',
    tmdbIds: [230, 2604],
    accessLabel: 'Subscription streaming (Canada)',
    tagline: 'HBO films, Hollywood premieres, and acclaimed Canadian cinema streaming on Crave.',
    description:
      'Explore movies streaming on Crave in Canada, complete with official trailers, cast and director credits, audience ratings, and genre guides.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'stan',
    label: 'Stan',
    tmdbIds: [21],
    accessLabel: 'Subscription streaming (Australia)',
    tagline: 'Australian originals, prestige studio cinema, and blockbuster favorites streaming on Stan.',
    description:
      'Discover movies available on Stan in Australia with official YouTube trailers, full cast credits, audience scores, and release guides.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'sbs-on-demand',
    label: 'SBS On Demand',
    tmdbIds: [132],
    accessLabel: 'Ad-supported public broadcaster (Australia)',
    tagline: 'Award-winning world cinema, European thrillers, and festival favorites on SBS On Demand.',
    description:
      'Browse curated international and Australian films available on SBS On Demand, with official trailers, cast profiles, and editorial details.',
    regionFocus: 'americas-oceania',
  },

  // --- 3. Tier-1 Europe (UK, DE, FR, ES, IT, Nordic, Benelux) ---
  {
    slug: 'sky',
    label: 'Sky & NOW',
    tmdbIds: [130, 29, 30, 39, 591],
    accessLabel: 'Subscription & digital store (UK, Ireland, Germany & Italy)',
    tagline: 'Sky Cinema premieres, NOW Cinema hits, and European theatrical rentals across the UK, Germany, and Italy.',
    description:
      'Browse movies on Sky Cinema, Sky Store, and NOW across the UK, Ireland, Germany, and Italy with official trailers, cast, and ratings.',
    regionFocus: 'europe',
  },
  {
    slug: 'rakuten-tv',
    label: 'Rakuten TV',
    tmdbIds: [35],
    accessLabel: 'European VOD & ad-supported streaming',
    tagline: 'Major Hollywood blockbusters, European cinema, and on-demand rentals across the UK, Spain, Germany, France, and Italy.',
    description:
      'Explore movies available to stream or rent on Rakuten TV across Europe, featuring official trailers, runtime, audience scores, and cast credits.',
    regionFocus: 'europe',
  },
  {
    slug: 'canal-plus',
    label: 'CANAL+',
    tmdbIds: [58, 381],
    accessLabel: 'Subscription & VOD (France & Europe)',
    tagline: 'French theatrical hits, acclaimed European cinema, and international premieres on CANAL+ and Canal VOD.',
    description:
      'Discover movies on CANAL+ and Canal VOD across France, Switzerland, Austria, and the Netherlands with official trailers, cast, and ratings.',
    regionFocus: 'europe',
  },
  {
    slug: 'viaplay',
    label: 'Viaplay',
    tmdbIds: [76],
    accessLabel: 'Subscription & VOD (Nordics & Netherlands)',
    tagline: 'Nordic noir thrillers, Scandinavian cinema, and Hollywood hits across Sweden, Norway, Denmark, Finland, Iceland, and the Netherlands.',
    description:
      'Explore movies on Viaplay across the Nordics and the Netherlands with official trailers, cast credits, audience scores, and release guides.',
    regionFocus: 'europe',
  },
  {
    slug: 'maxdome',
    label: 'maxdome',
    tmdbIds: [20],
    accessLabel: 'Digital rental & purchase (Germany & Austria)',
    tagline: 'Hollywood blockbusters, German cinema, and on-demand home premieres on maxdome Store.',
    description:
      'Browse movies available to rent or purchase on maxdome in Germany and Austria, featuring official trailers, cast and crew profiles, and audience ratings.',
    regionFocus: 'europe',
  },
  {
    slug: 'filmin',
    label: 'Filmin',
    tmdbIds: [63],
    accessLabel: 'Curated & independent streaming (Spain)',
    tagline: 'European arthouse masterpieces, Cannes winners, and acclaimed Spanish cinema on Filmin.',
    description:
      'Discover independent, classic, and festival movies streaming on Filmin in Spain, complete with official trailers, director filmographies, and audience ratings.',
    regionFocus: 'europe',
  },
  {
    slug: 'movistar-plus',
    label: 'Movistar Plus+',
    tmdbIds: [149, 2241],
    accessLabel: 'Subscription streaming (Spain)',
    tagline: 'Theatrical premieres, Spanish cinema, and major studio releases on Movistar Plus+.',
    description:
      'Explore movies streaming on Movistar Plus+ in Spain, with official trailers, cast profiles, ratings, and genre guides.',
    regionFocus: 'europe',
  },
  {
    slug: 'molotov-tv',
    label: 'Molotov TV',
    tmdbIds: [1967],
    accessLabel: 'Streaming & on-demand (France)',
    tagline: 'French cinema, European classics, and mainstream hits available through Molotov TV.',
    description:
      'Browse movies available on Molotov TV in France, complete with official trailers, cast details, ratings, and release guides.',
    regionFocus: 'europe',
  },

  // --- 4. Tier-1 High-CPM Asia (Japan & South Korea) ---
  {
    slug: 'u-next',
    label: 'U-NEXT',
    tmdbIds: [84],
    accessLabel: 'Subscription & VOD (Japan)',
    tagline: 'Japanese theatrical releases, anime features, and Hollywood blockbusters on U-NEXT.',
    description:
      'Discover movies available on U-NEXT in Japan, featuring official trailers, cast and director credits, audience ratings, and release timelines.',
    regionFocus: 'asia-tier1',
  },
  {
    slug: 'fod',
    label: 'FOD',
    tmdbIds: [2683, 2498],
    accessLabel: 'Subscription streaming (Japan)',
    tagline: 'Fuji TV productions, Japanese cinema, and Asian dramas & films on FOD.',
    description:
      'Browse Japanese and international movies available on FOD in Japan, with official trailers, cast profiles, runtime, and genre guides.',
    regionFocus: 'asia-tier1',
  },
  {
    slug: 'watcha',
    label: 'Watcha',
    tmdbIds: [97],
    accessLabel: 'Subscription streaming (South Korea)',
    tagline: 'Korean cinema, acclaimed world films, and cult favorites streaming on Watcha.',
    description:
      'Explore movies streaming on Watcha in South Korea, complete with official trailers, cast and crew credits, audience ratings, and genre breakdowns.',
    regionFocus: 'asia-tier1',
  },
  {
    slug: 'wavve',
    label: 'wavve',
    tmdbIds: [356],
    accessLabel: 'Subscription & VOD (South Korea)',
    tagline: 'Korean box-office hits, action thrillers, and international films on wavve.',
    description:
      'Discover Korean and global movies available on wavve in South Korea, featuring official trailers, cast profiles, ratings, and story synopses.',
    regionFocus: 'asia-tier1',
  },
  {
    slug: 'tving',
    label: 'TVING',
    tmdbIds: [1883],
    accessLabel: 'Subscription streaming (South Korea)',
    tagline: 'CJ ENM theatrical hits, Korean originals, and genre blockbusters streaming on TVING.',
    description:
      'Browse movies available on TVING in South Korea, complete with official trailers, cast credits, audience scores, and release guides.',
    regionFocus: 'asia-tier1',
  },

  // --- 5. Global Digital Stores & Additional Regional Services ---
  {
    slug: 'plex',
    label: 'Plex',
    tmdbIds: [538],
    accessLabel: 'Ad-supported & on-demand',
    tagline: 'Ad-supported licensed movies, independent cinema, and global catalog picks on Plex.',
    description:
      'Browse movies available on Plex with official trailers, cast credits, audience scores, and genre tags.',
    regionFocus: 'global',
  },
  {
    slug: 'google-play',
    label: 'Google Play Movies',
    tmdbIds: [3],
    accessLabel: 'Digital rental & purchase',
    tagline: 'New home-premiere rentals and digital movie purchases on Google Play.',
    description:
      'Find movies available to rent or buy on Google Play Movies, complete with trailers, cast and crew profiles, runtime, and ratings.',
    regionFocus: 'global',
  },
  {
    slug: 'youtube',
    label: 'YouTube Movies',
    tmdbIds: [192, 188],
    accessLabel: 'Digital rental, purchase & ad-supported',
    tagline: 'On-demand digital rentals, purchases, and official features on YouTube.',
    description:
      'Browse movies available on YouTube Movies and YouTube Premium with official trailers, cast lists, ratings, and release facts.',
    regionFocus: 'global',
  },
  {
    slug: 'vidio',
    label: 'Vidio',
    tmdbIds: [489],
    accessLabel: 'Subscription & freemium streaming',
    tagline: 'Indonesian box-office hits, Asian cinema, and Hollywood favorites on Vidio.',
    description:
      'Explore Indonesian, Asian, and international movies streaming on Vidio, featuring trailers, cast credits, release years, and story summaries.',
    regionFocus: 'regional',
  },
  {
    slug: 'viu',
    label: 'Viu',
    tmdbIds: [158],
    accessLabel: 'Subscription & ad-supported streaming',
    tagline: 'Korean, Japanese, Thai, and Asian films available to stream on Viu.',
    description:
      'Discover Korean, Japanese, Southeast Asian, and regional movies available on Viu, with trailers, cast profiles, ratings, and synopses.',
    regionFocus: 'regional',
  },
  {
    slug: 'catchplay-plus',
    label: 'Catchplay+',
    tmdbIds: [159],
    accessLabel: 'Subscription & single-title rental',
    tagline: 'Fresh theatrical releases, Asian cinema, and festival selections on Catchplay+.',
    description:
      'Browse movies available on Catchplay+ with official trailers, cast and director details, runtime, and audience ratings.',
    regionFocus: 'regional',
  },
  {
    slug: 'shudder',
    label: 'Shudder',
    tmdbIds: [99, 204],
    accessLabel: 'Horror & thriller subscription (US, UK, CA, AU, IE)',
    tagline: 'Curated horror originals, cult slashers, folk horror, and supernatural thrillers on Shudder.',
    description:
      'Browse horror and thriller movies on Shudder across the US, UK, Canada, and Australia with official trailers, cast, and ratings.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'bbc-iplayer',
    label: 'BBC iPlayer',
    tmdbIds: [38],
    accessLabel: 'UK public-service streaming',
    tagline: 'British cinema, award-winning dramas, documentaries, and curated classics on BBC iPlayer in the UK.',
    description:
      'Browse movies listed on BBC iPlayer in the United Kingdom with official YouTube trailers, cast profiles, runtimes, and ratings.',
    regionFocus: 'europe',
  },
  {
    slug: 'itvx',
    label: 'ITVX',
    tmdbIds: [41],
    accessLabel: 'UK ad-supported & subscription streaming',
    tagline: 'British thrillers, comedies, and Hollywood favorites available on ITVX across the United Kingdom.',
    description:
      'Browse movies streaming on ITVX in the UK with official YouTube trailers, audience ratings, cast details, and release guides.',
    regionFocus: 'europe',
  },
  {
    slug: 'channel-4',
    label: 'Channel 4',
    tmdbIds: [103],
    accessLabel: 'UK ad-supported streaming',
    tagline: 'Film4 acclaimed features, independent world cinema, and British favorites on Channel 4.',
    description:
      'Browse movies on Channel 4 in the United Kingdom with official trailers, Film4 standouts, cast credits, and audience scores.',
    regionFocus: 'europe',
  },
  {
    slug: 'criterion-channel',
    label: 'Criterion Channel',
    tmdbIds: [258],
    accessLabel: 'Arthouse & classic cinema subscription (US & CA)',
    tagline: 'Restored cinema classics, international masterpieces, and director retrospectives on Criterion Channel.',
    description:
      'Browse classic and arthouse movies on The Criterion Channel in the US and Canada with official trailers, directors, and ratings.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'amc-plus',
    label: 'AMC+',
    tmdbIds: [526, 528, 1853],
    accessLabel: 'Subscription streaming (US, CA, AU)',
    tagline: 'Acclaimed genre cinema, indie thrillers, and Shudder & IFC Films selections bundled on AMC+.',
    description:
      'Browse movies streaming on AMC+ across North America and Australia with official trailers, cast details, and audience ratings.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'starz',
    label: 'Starz',
    tmdbIds: [43, 1855],
    accessLabel: 'Subscription streaming (US & CA)',
    tagline: 'Studio action hits, crime dramas, and recent theatrical releases on Starz.',
    description:
      'Browse movies available on Starz with official YouTube trailers, cast profiles, runtimes, and audience ratings.',
    regionFocus: 'americas-oceania',
  },
  {
    slug: 'mgm-plus',
    label: 'MGM+',
    tmdbIds: [34, 583, 636],
    accessLabel: 'Subscription streaming (US & international)',
    tagline: 'MGM studio classics, spy franchises, sci-fi favorites, and new theatrical releases on MGM+.',
    description:
      'Browse movies streaming on MGM+ with official trailers, cast credits, runtimes, and verified audience scores.',
    regionFocus: 'global',
  },
  {
    slug: 'mx-player',
    label: 'Amazon MX Player',
    tmdbIds: [1898],
    accessLabel: 'Ad-supported streaming (India & Asia)',
    tagline: 'Indian blockbusters, regional Asian cinema, and dubbed international favorites on Amazon MX Player.',
    description:
      'Explore movies streaming on Amazon MX Player, complete with official trailers, cast profiles, ratings, and release guides.',
    regionFocus: 'regional',
  },
];

export function getStreamingCatalogItem(slug: string) {
  return STREAMING_CATALOG.find((item) => item.slug === slug);
}

const NORMALIZED_NAME_TO_SLUG: Record<string, string> = {
  netflix: 'netflix',
  'prime video': 'prime-video',
  'amazon prime video': 'prime-video',
  'amazon video': 'prime-video',
  'disney+': 'disney-plus',
  'disney plus': 'disney-plus',
  'apple tv': 'apple-tv',
  max: 'max',
  'hbo max': 'max',
  hulu: 'hulu',
  'paramount+': 'paramount-plus',
  'paramount plus': 'paramount-plus',
  peacock: 'peacock',
  'the roku channel': 'the-roku-channel',
  'roku channel': 'the-roku-channel',
  kanopy: 'kanopy',
  tubi: 'tubi',
  'tubi tv': 'tubi',
  'pluto tv': 'pluto-tv',
  fubotv: 'fubotv',
  'fandango at home': 'fandango-at-home',
  vudu: 'fandango-at-home',
  hoopla: 'hoopla',
  crave: 'crave',
  stan: 'stan',
  'sbs on demand': 'sbs-on-demand',
  sky: 'sky',
  'sky store': 'sky',
  'sky go': 'sky',
  'now tv': 'sky',
  'now tv cinema': 'sky',
  'rakuten tv': 'rakuten-tv',
  'canal+': 'canal-plus',
  'canal vod': 'canal-plus',
  viaplay: 'viaplay',
  maxdome: 'maxdome',
  'maxdome store': 'maxdome',
  filmin: 'filmin',
  'movistar plus+': 'movistar-plus',
  'molotov tv': 'molotov-tv',
  'u-next': 'u-next',
  fod: 'fod',
  watcha: 'watcha',
  wavve: 'wavve',
  tving: 'tving',
  plex: 'plex',
  mubi: 'mubi',
  shudder: 'shudder',
  'shudder amazon channel': 'shudder',
  'bbc iplayer': 'bbc-iplayer',
  itvx: 'itvx',
  'channel 4': 'channel-4',
  all4: 'channel-4',
  'criterion channel': 'criterion-channel',
  'the criterion channel': 'criterion-channel',
  'amc+': 'amc-plus',
  'amc plus': 'amc-plus',
  starz: 'starz',
  'mgm+': 'mgm-plus',
  'mgm plus': 'mgm-plus',
  crunchyroll: 'crunchyroll',
  'google play': 'google-play',
  'google play movies': 'google-play',
  youtube: 'youtube',
  'youtube movies': 'youtube',
  vidio: 'vidio',
  viu: 'viu',
  'catchplay+': 'catchplay-plus',
  catchplay: 'catchplay-plus',
  'amazon mx player': 'mx-player',
  'mx player': 'mx-player',
};

/**
 * Canonical provider-name normalizer shared across SSR AEO summaries (`movie-aeo.ts`)
 * and client interactive widgets (`WatchProviders.tsx`), eliminating duplicate variants
 * such as "Netflix Standard with Ads" or "Prime Video with ads".
 */
export function normalizeProviderName(rawName: string): string {
  const norm = rawName.trim();
  if (!norm) return '';
  if (/^netflix/i.test(norm)) return 'Netflix';
  if (/mx player/i.test(norm)) return 'Amazon MX Player';
  if (/amazon|prime video/i.test(norm)) return 'Prime Video';
  if (/apple/i.test(norm)) return 'Apple TV';
  if (/disney/i.test(norm)) return 'Disney+';
  if (/google/i.test(norm)) return 'Google Play';
  if (/youtube/i.test(norm)) return 'YouTube';
  if (/hbo|^max\b/i.test(norm) && !/maxdome/i.test(norm)) return 'Max';
  if (/^hulu/i.test(norm)) return 'Hulu';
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
  if (/hoopla/i.test(norm)) return 'Hoopla';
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
  if (/^stan\b/i.test(norm)) return 'Stan';
  if (/sbs on demand/i.test(norm)) return 'SBS On Demand';
  if (/vidio/i.test(norm)) return 'Vidio';
  if (/catchplay/i.test(norm)) return 'Catchplay+';
  if (/viu/i.test(norm)) return 'Viu';
  if (/bioskop/i.test(norm)) return 'Bioskop Online';
  if (/plex/i.test(norm)) return 'Plex';
  if (/mubi/i.test(norm)) return 'MUBI';
  if (/rakuten/i.test(norm)) return 'Rakuten TV';
  if (/vudu|fandango/i.test(norm)) return 'Fandango at Home';
  if (/tubi/i.test(norm)) return 'Tubi';
  if (/pluto/i.test(norm)) return 'Pluto TV';
  if (/crunchyroll/i.test(norm)) return 'Crunchyroll';
  if (/crave/i.test(norm)) return 'Crave';
  if (/starz/i.test(norm)) return 'Starz';
  return norm;
}

export function matchStreamingCatalogSlug(providerName: string): string | null {
  const canonical = normalizeProviderName(providerName).toLowerCase();
  return (
    NORMALIZED_NAME_TO_SLUG[providerName.trim().toLowerCase()] ||
    NORMALIZED_NAME_TO_SLUG[canonical] ||
    null
  );
}
