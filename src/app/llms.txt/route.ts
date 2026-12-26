import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { ORIGIN_CATALOG, POPULAR_CATALOG } from '@/lib/public-catalog';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { DECADE_CATALOG } from '@/lib/decade-catalog';
import { streamingTerritoryPath } from '@/lib/tier1-geo';
import { cleanFranchiseName } from '@/lib/franchise-guides';
import { absoluteUrl, siteConfig } from '@/lib/site-config';
import { moviePath, moviesLikePath } from '@/lib/public-routes';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { MovieService } from '@/lib/services/MovieService';
import { CollectionService } from '@/lib/services/CollectionService';
import { createMemoryCache } from '@/lib/memory-cache';

export const dynamic = 'force-dynamic';

const llmsCountsCache = createMemoryCache<{ totalPublished: number; priorityIndexed: number }>({
  maxEntries: 2,
  ttlMs: 60 * 60_000,
});

const TIER1_LLMS_TERRITORY_LINKS = [
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'us', countryLabel: 'US' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'uk', countryLabel: 'UK' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'canada', countryLabel: 'Canada' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'australia', countryLabel: 'Australia' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'germany', countryLabel: 'Germany' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'france', countryLabel: 'France' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'spain', countryLabel: 'Spain' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'italy', countryLabel: 'Italy' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'japan', countryLabel: 'Japan' },
  { platformSlug: 'netflix', platformLabel: 'Netflix', countrySlug: 'south-korea', countryLabel: 'South Korea' },
  { platformSlug: 'prime-video', platformLabel: 'Amazon Prime Video', countrySlug: 'us', countryLabel: 'US' },
  { platformSlug: 'prime-video', platformLabel: 'Amazon Prime Video', countrySlug: 'uk', countryLabel: 'UK' },
  { platformSlug: 'disney-plus', platformLabel: 'Disney+', countrySlug: 'us', countryLabel: 'US' },
  { platformSlug: 'apple-tv', platformLabel: 'Apple TV+', countrySlug: 'us', countryLabel: 'US' },
  { platformSlug: 'max', platformLabel: 'Max', countrySlug: 'us', countryLabel: 'US' },
];

export async function GET() {
  const [counts, facetGuides, liveTrending, releaseYearStats, topFranchises] = await Promise.all([
    llmsCountsCache
      .getOrLoad('llms-counts', async () => {
        const [totalPublished, priorityIndexed] = await Promise.all([
          SeoRepository.countTotalPublishedReadyMovies(),
          SeoRepository.countIndexableMovies(),
        ]);
        return { totalPublished, priorityIndexed };
      })
      .catch(() => null),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    MovieService.getLiveTrendingCatalog('day', 10).catch(() => null),
    MovieService.listPublishedReleaseYearStats().catch(() => []),
    CollectionService.listActiveFranchiseGuides(1, 5).catch(() => ({ items: [], total: 0 })),
  ]);

  const totalPublishedLabel =
    counts && counts.totalPublished > 0
      ? counts.totalPublished.toLocaleString('en-US')
      : 'over 80,000';
  const priorityIndexedLabel =
    counts && counts.priorityIndexed > 0
      ? counts.priorityIndexed.toLocaleString('en-US')
      : 'over 12,000';
  const lastUpdatedIso = (liveTrending?.fetchedAt || new Date().toISOString()).slice(0, 10);
  const latestActionYear = facetGuides?.genreYear
    .filter((entry) => entry.genreSlug === 'action')
    .sort((a, b) => b.year - a.year)[0]?.year;
  const latestHorrorYear = facetGuides?.genreYear
    .filter((entry) => entry.genreSlug === 'horror')
    .sort((a, b) => b.year - a.year)[0]?.year;
  const actionGuideLine = latestActionYear
    ? `- [Best Action Movies of ${latestActionYear}](${absoluteUrl(`/genre/action/${latestActionYear}`)}): New ${latestActionYear} action releases with official trailers and viewing options.`
    : `- [Best Action Movies](${absoluteUrl('/genre/action')}): Action releases with official trailers and viewing options.`;
  const horrorGuideLine = latestHorrorYear
    ? `- [Best Horror Movies of ${latestHorrorYear}](${absoluteUrl(`/genre/horror/${latestHorrorYear}`)}): ${latestHorrorYear} horror films ranked by popularity and release date.`
    : `- [Best Horror Movies](${absoluteUrl('/genre/horror')}): Horror films ranked by popularity and release date.`;

  const trendingLines =
    liveTrending && liveTrending.movies.length > 0
      ? liveTrending.movies
          .slice(0, 10)
          .map((movie, idx) => {
            const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
            const rating = movie.voteAverage ? ` · ★ ${movie.voteAverage.toFixed(1)}` : '';
            return `- #${idx + 1} [${movie.title}${year ? ` (${year})` : ''}](${absoluteUrl(moviePath(movie.slug))})${rating}`;
          })
          .join('\n')
      : `- [Trending Movies Today](${absoluteUrl('/popular/trending')}): Live daily and weekly TMDB trending movies with official trailers.`;

  const franchiseExampleLines =
    topFranchises.items.length > 0
      ? topFranchises.items
          .slice(0, 4)
          .map(
            (item) =>
              `- [${cleanFranchiseName(item.title)} Movies in Order](${absoluteUrl(`/collection/${item.slug}`)}): ${item.movieCount} films in chronological release order.`,
          )
          .join('\n')
      : `- [Movie Franchises & Watch Orders](${absoluteUrl('/collections')}): Chronological franchise watch guides with total marathon runtimes.`;

  const moviesLikeExampleLines =
    liveTrending && liveTrending.movies.length > 0
      ? liveTrending.movies
          .slice(0, 3)
          .map(
            (movie) =>
              `- [Movies Like ${movie.title}](${absoluteUrl(moviesLikePath(movie.slug))}): Similar movie recommendations with shared themes, ratings, and runtime deltas.`,
          )
          .join('\n')
      : '';

  const territoryLines = TIER1_LLMS_TERRITORY_LINKS.map(
    (item) =>
      `- [Best Movies on ${item.platformLabel} in ${item.countryLabel}](${absoluteUrl(streamingTerritoryPath(item.platformSlug, item.countrySlug))}): Licensed ${item.countryLabel} catalog availability on ${item.platformLabel}.`,
  ).join('\n');

  const streamingLinks = STREAMING_CATALOG.slice(0, 18)
    .map((item) => `- [${item.label} Movies](${absoluteUrl(`/streaming/${item.slug}`)}): ${item.tagline}`)
    .join('\n');

  const popularLinks = POPULAR_CATALOG.map(
    (item) => `- [${item.label}](${absoluteUrl(`/popular/${item.slug}`)}): ${item.description}`
  ).join('\n');

  const yearCountMap = new Map(releaseYearStats.map((row) => [row.year, Number(row.count)]));
  const activeDecades = DECADE_CATALOG.filter((item) => {
    if (releaseYearStats.length === 0) return item.startYear >= 2010;
    let total = 0;
    for (let y = item.startYear; y <= item.endYear; y += 1) total += yearCountMap.get(y) || 0;
    return total >= 3;
  });
  const decadeLinks = activeDecades
    .map((item) => `- [${item.label}](${absoluteUrl(`/decade/${item.slug}`)}): ${item.description}`)
    .join('\n');

  const originLinks = ORIGIN_CATALOG.slice(0, 18)
    .map(
      (item) =>
        `- [${item.label} Movies](${absoluteUrl(`/origin/${item.slug}`)}): Movies produced in or spoken in ${item.label}.`
    )
    .join('\n');

  const content = `# ${siteConfig.name}

> ${siteConfig.description}

Last updated: ${lastUpdatedIso}

${siteConfig.name} (${siteConfig.url}) is an independent informational movie database and official trailer guide with ${totalPublishedLabel} published quality-verified films (including ${priorityIndexedLabel} flagship high-demand titles prioritized in our Tier-A search index). ${siteConfig.name} does NOT host, upload, or stream full-length movies; official trailers are embedded directly from YouTube, metadata is sourced via the TMDB API, and licensed streaming/rental availability across 26 Tier-1 countries is powered by JustWatch.

## Currently Trending Movies

${trendingLines}

## Core Discovery Hubs

- [Home](${siteConfig.url}): Featured official trailers, live trending discoveries, and curated movie rows.
- [Official Movie Trailers](${absoluteUrl('/trailers')}): Dedicated feed of the latest verified official YouTube movie trailers and upcoming previews (${absoluteUrl('/trailers/upcoming')}).
- [Now Playing in Theaters](${absoluteUrl('/in-theaters')}): Current theatrical cinema releases with official YouTube trailers, cast guides, and audience ratings.
- [Top Film Directors & Filmmakers](${absoluteUrl('/directors')}): Directory of acclaimed film directors with tracked filmographies and frequent collaborators.
- [Global Streaming & Cinema Statistics Report](${absoluteUrl('/stats')}): Live data journalism dataset comparing Tier-1 country streaming catalogs, average movie runtime by decade, and upcoming release forecasts (open JSON snapshot at ${absoluteUrl('/api/stats/dataset')}).
- [Ad-Supported Legal Streaming & Public Library Movies](${absoluteUrl('/streaming/ad-supported')}): Verified legal ad-supported & library catalogs (Tubi, Pluto TV, Roku Channel, Plex, Kanopy, Hoopla, BBC iPlayer, ITVX, Channel 4, SBS On Demand) across US, UK, Canada & Australia.
- [Worldwide Box Office by Year](${absoluteUrl(`/box-office/${new Date().getUTCFullYear()}`)}): Annual box office leaders with gross revenue, production budgets, and ROI multiples (2000–${new Date().getUTCFullYear()}).
- [Best Movies by Year](${absoluteUrl(`/best-movies/${new Date().getUTCFullYear()}`)}): Highest-rated feature films per year (50+ audience votes, 2000–${new Date().getUTCFullYear()}).
- [Trending Movies Today](${absoluteUrl('/popular/trending')}): Live daily and weekly trending chart with official YouTube trailers and streaming guides.
- [Highest-Grossing Box Office Movies](${absoluteUrl('/popular/highest-grossing')}): Top-earning theatrical films ranked by worldwide box office revenue.
- [All Movies](${absoluteUrl('/movies')}): Complete chronologically ordered catalog of published films.
- [Upcoming Movies & Official Trailers](${absoluteUrl('/upcoming')}): Verified upcoming theatrical releases across the US, Europe, and Asia with official YouTube trailers and countdowns.
- [Movies Under 90 Minutes](${absoluteUrl('/movies/under-90-minutes')}): Feature films between 60 and 90 minutes for quick weeknight picks.
- [Movies Under 2 Hours](${absoluteUrl('/movies/under-2-hours')}): Complete feature films running between 60 and 120 minutes.
- [Movie Franchises & Watch Orders](${absoluteUrl('/collections')}): Chronological franchise watch guides with total marathon runtimes.
- [Global Film Studios](${absoluteUrl('/studios')}): Curated catalogs for ${STUDIO_CATALOG.length} iconic US, European, and Asian production studios including A24, Blumhouse, Pixar, BBC Film, StudioCanal, TOHO, and CJ ENM.
- [Movie Themes & Story Tropes](${absoluteUrl('/themes')}): ${THEME_CATALOG.length} high-intent thematic guides including Time Travel, Based on a True Story, Based on a Book, Found Footage, Heist, Anime, Folk Horror, Cyberpunk, and Christmas Movies.
- [Official Streaming Platforms](${absoluteUrl('/streaming')}): Browse movies by licensed subscription, rental, or ad-supported legal streaming service.
- [Popular & Top Rated](${absoluteUrl('/popular')}): Live trending charts, audience popularity leaders, Bayesian-weighted top-rated films, and latest releases.
- [Genres](${absoluteUrl('/genres')}): Curated genre catalogs including Action, Science Fiction, Drama, Horror, Thriller, Animation, and Comedy.
- [Countries & Languages](${absoluteUrl('/countries')}): Global cinema organized by production country and spoken language.
- [Release Years & Decades](${absoluteUrl('/years')}): Year-by-year and decade-by-decade film archives from 1950s classics to 2020s theatrical releases.

## Tier-1 Country Streaming Guides

${territoryLines}

## Franchise Watch Orders & Similar Movie Guides

${franchiseExampleLines}${moviesLikeExampleLines ? `\n${moviesLikeExampleLines}` : ''}

## Curated Cross-Facet Guides

- [Best Action Movies on Netflix](${absoluteUrl('/streaming/netflix/action')}): Top action films streaming on Netflix with trailers and cast credits.
- [Best Horror Movies on Netflix](${absoluteUrl('/streaming/netflix/horror')}): Horror movies currently listed on Netflix across regions.
${actionGuideLine}
${horrorGuideLine}
- [Best Korean Thriller Movies](${absoluteUrl('/origin/south-korea-korean/thriller')}): South Korean thriller cinema with trailers, cast, and streaming options.
- [Best Japanese Animation Movies](${absoluteUrl('/origin/japan-japanese/animation')}): Japanese anime feature films and theatrical animation.
- [Best Indonesian Horror Movies](${absoluteUrl('/origin/indonesia-indonesian/horror')}): Indonesian horror releases with trailers and regional streaming guides.

## Cinema Decade Guides

${decadeLinks}

## Streaming Platform Guides

${streamingLinks}

## Rankings & Release Feeds

${popularLinks}

## Global Cinema Hubs

${originLinks}

## Canonical URL Conventions & Citation Guide

- Movie detail & official trailer pages: \`${siteConfig.url}/movie/{movie-slug}\` (includes official YouTube trailer preview, synopsis, runtime, age rating, director, top cast, and licensed regional streaming options; legacy \`/watch/{movie-slug}\` redirects 308).
- Similar movie comparison guides: \`${siteConfig.url}/movies-like/{movie-slug}\` (curated recommendations with shared themes, runtime deltas, ratings, and streaming platforms).
- Franchise watch order guides: \`${siteConfig.url}/collection/{collection-slug}\` (chronological watch order and total marathon runtime).
- Tier-1 country streaming guides: \`${siteConfig.url}/streaming/{platform-slug}/in/{country-slug}\` (e.g., \`/streaming/netflix/in/us\`, \`/streaming/netflix/in/uk\`, \`/streaming/prime-video/in/germany\`, \`/streaming/disney-plus/in/canada\`).
- Film studio catalogs: \`${siteConfig.url}/studio/{studio-slug}\` (e.g., \`/studio/a24\`, \`/studio/blumhouse\`, \`/studio/toho\`, \`/studio/studiocanal\`, \`/studio/bbc-film\`, \`/studio/cj-enm\`).
- Thematic & story trope guides: \`${siteConfig.url}/theme/{theme-slug}\` (e.g., \`/theme/time-travel\`, \`/theme/based-on-true-story\`, \`/theme/christmas\`, \`/theme/found-footage\`, \`/theme/heist\`).
- Cinema decade guides: \`${siteConfig.url}/decade/{decade-slug}\` (e.g., \`/decade/2020s\`, \`/decade/2010s\`, \`/decade/1990s\`, \`/decade/1980s\`).
- Cast & crew filmography pages: \`${siteConfig.url}/person/{person-slug}\` (includes biography, personal details, and published catalog filmography).
- Genre pages: \`${siteConfig.url}/genre/{genre-slug}\`
- Genre by release year guides: \`${siteConfig.url}/genre/{genre-slug}/{yyyy}\`
- Streaming platform pages: \`${siteConfig.url}/streaming/{platform-slug}\`, newest releases \`/streaming/{platform-slug}/new\`, top rated \`/streaming/{platform-slug}/top-rated\`, and legal ad-supported streaming \`/streaming/ad-supported\` (+ \`/in/{us|uk|canada|australia}\`)
- Annual charts: \`${siteConfig.url}/box-office/{yyyy}\` and \`${siteConfig.url}/best-movies/{yyyy}\` (2000–present)
- Official trailers & filmmakers: \`${siteConfig.url}/trailers\`, \`${siteConfig.url}/trailers/upcoming\`, \`${siteConfig.url}/directors\`, and JSON stats dataset \`${siteConfig.url}/api/stats/dataset\`
- Streaming by genre guides: \`${siteConfig.url}/streaming/{platform-slug}/{genre-slug}\`
- Release year pages: \`${siteConfig.url}/year/{yyyy}\`
- Upcoming theatrical calendar by year: \`${siteConfig.url}/upcoming/{yyyy}\`
- Upcoming theatrical calendar by month: \`${siteConfig.url}/upcoming/{yyyy}/{month}\` (e.g., \`/upcoming/2026/december\`)
- Audience & runtime guides: \`${siteConfig.url}/movies/under-90-minutes\`, \`/movies/under-2-hours\`, \`/movies/over-150-minutes\`, \`/movies/pg-13\`, \`/movies/r-rated\`, \`/movies/family-friendly\`
- Country & language pages: \`${siteConfig.url}/origin/{origin-slug}\`
- Country & language by genre guides: \`${siteConfig.url}/origin/{origin-slug}/{genre-slug}\`

## Methodology & Trust

- [About ${siteConfig.name}](${absoluteUrl('/about')}): Editorial purpose, independence, and data attribution (TMDB & JustWatch).
- [Catalog & Rating Methodology](${absoluteUrl('/methodology')}): Publication quality gates (requiring verified released or upcoming theatrical status, synopsis, poster, genre, and active official trailer) and Bayesian top-rated ranking formula (minimum 50 votes).
- [DMCA & Non-Hosting Policy](${absoluteUrl('/dmca')}): Informational trailer-index disclaimer confirming ${siteConfig.name} does not host full-length video files.
- [Contact & Editorial Corrections](${absoluteUrl('/contact')}): Report metadata inaccuracies, broken trailers, or copyright inquiries.

## Optional

- [Full Structured Catalog Snapshot (llms-full.txt)](${absoluteUrl('/llms-full.txt')}): Expanded Markdown knowledge bundle with Top 25 live trending films, Top 20 upcoming releases, Top 15 franchise watch orders, and Tier-1 territory streaming matrix.
- [RSS Feed](${absoluteUrl('/feed.xml')}): Live trending, upcoming, and latest quality-verified movies and trailers with MRSS media tags.
- [XML Sitemap Index](${absoluteUrl('/sitemap.xml')}): Complete sharded index of core pages, Tier-1 territory guides, movie pages, and cast/crew profiles.
- [Movie Night Picker & Couple Trailer Matcher](${absoluteUrl('/tonight')}): Interactive solo movie night picker and live multiplayer trailer swipe matcher.
`;

  const isDegraded =
    !counts ||
    counts.totalPublished <= 0 ||
    !liveTrending ||
    liveTrending.movies.length === 0;

  return new Response(content, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      ...(isDegraded
        ? {
            'Cache-Control': 'no-store',
            'CDN-Cache-Control': 'no-store',
            'Cloudflare-CDN-Cache-Control': 'no-store',
          }
        : {
            'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
            'CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
            'Cloudflare-CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
          }),
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}
