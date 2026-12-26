import { STREAMING_CATALOG, getStreamingCatalogItem } from '@/lib/streaming-catalog';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { DECADE_CATALOG } from '@/lib/decade-catalog';
import {
  getTier1StreamingTerritoryByCode,
  streamingTerritoryPath,
  TIER1_MULTI_COUNTRY_PLATFORM_SLUGS,
} from '@/lib/tier1-geo';
import { cleanFranchiseName, formatMarathonRuntime } from '@/lib/franchise-guides';
import { absoluteUrl, normalizeMetaDescription, siteConfig } from '@/lib/site-config';
import { moviePath } from '@/lib/public-routes';
import { extractYouTubeId } from '@/lib/utils/youtube';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { MovieService } from '@/lib/services/MovieService';
import { CollectionService } from '@/lib/services/CollectionService';
import { createMemoryCache } from '@/lib/memory-cache';

export const dynamic = 'force-dynamic';

const llmsFullCache = createMemoryCache<{ content: string; degraded: boolean }>({
  maxEntries: 1,
  ttlMs: 60 * 60_000,
  staleOnErrorMs: 24 * 3_600_000,
});

function compactSynopsis(text: string | null | undefined, maxLen = 140): string {
  const normalized = normalizeMetaDescription(text, '');
  if (!normalized) return '';
  if (normalized.length <= maxLen) return normalized;
  const cut = normalized.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-—\s]+$/, '')}…`;
}

async function buildLlmsFullDocument(): Promise<{ content: string; degraded: boolean }> {
  const [
    totalPublished,
    priorityIndexed,
    liveTrending,
    upcomingPage,
    topFranchises,
    territoryGuides,
  ] = await Promise.all([
    SeoRepository.countTotalPublishedReadyMovies().catch(() => null),
    SeoRepository.countIndexableMovies().catch(() => null),
    MovieService.getLiveTrendingCatalog('day', 25).catch(() => null),
    MovieService.getPublicCatalogPage({
      page: 1,
      itemsPerPage: 20,
      upcomingOnly: true,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }],
    }).catch(() => ({ data: [], total: 0 })),
    CollectionService.listActiveFranchiseGuides(1, 15).catch(() => ({ items: [], total: 0 })),
    MovieService.getIndexableStreamingTerritoryGuides().catch(() => []),
  ]);

  const totalPublishedLabel =
    typeof totalPublished === 'number' && totalPublished > 0
      ? totalPublished.toLocaleString('en-US')
      : 'over 80,000';
  const priorityIndexedLabel =
    typeof priorityIndexed === 'number' && priorityIndexed > 0
      ? priorityIndexed.toLocaleString('en-US')
      : 'over 12,000';
  const lastUpdatedIso = (liveTrending?.fetchedAt || new Date().toISOString()).slice(0, 10);

  const trendingRows =
    liveTrending && liveTrending.movies.length > 0
      ? liveTrending.movies
          .slice(0, 25)
          .map((movie, idx) => {
            const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : 'TBA';
            const runtime = movie.runtimeMinutes ? `${movie.runtimeMinutes}m` : 'N/A';
            const score =
              typeof movie.voteAverage === 'number' && movie.voteAverage > 0
                ? `${movie.voteAverage.toFixed(1)}/10`
                : 'Unrated';
            const ytId = extractYouTubeId(movie.youtubeTrailerId || '');
            const trailerCell = ytId ? `[YouTube](https://www.youtube.com/watch?v=${ytId})` : 'Official guide';
            return `| ${idx + 1} | [${movie.title}](${absoluteUrl(moviePath(movie.slug))}) | ${year} | ${runtime} | ${score} | ${trailerCell} |`;
          })
          .join('\n')
      : `| 1 | [Trending Movies Today](${absoluteUrl('/popular/trending')}) | Live | — | — | Live TMDB chart |`;

  const upcomingRows =
    upcomingPage.data.length > 0
      ? upcomingPage.data
          .slice(0, 20)
          .map((movie) => {
            const releaseStr = movie.releaseDate
              ? new Date(movie.releaseDate).toISOString().slice(0, 10)
              : 'TBA';
            const ytId = extractYouTubeId(movie.youtubeTrailerId || '');
            const trailerCell = ytId ? `[Official Trailer](https://www.youtube.com/watch?v=${ytId})` : 'Preview';
            return `| ${releaseStr} | [${movie.title}](${absoluteUrl(moviePath(movie.slug))}) | ${trailerCell} |`;
          })
          .join('\n')
      : `| Upcoming | [Upcoming Movies Calendar](${absoluteUrl('/upcoming')}) | Theatrical schedule |`;

  const franchiseRows =
    topFranchises.items.length > 0
      ? topFranchises.items
          .slice(0, 15)
          .map((item) => {
            const name = cleanFranchiseName(item.title);
            const years =
              item.earliestYear && item.latestYear
                ? item.earliestYear === item.latestYear
                  ? String(item.earliestYear)
                  : `${item.earliestYear}–${item.latestYear}`
                : 'N/A';
            const marathon =
              item.totalRuntimeMinutes > 0
                ? formatMarathonRuntime(item.totalRuntimeMinutes)
                : 'N/A';
            return `| [${name} Movies in Order](${absoluteUrl(`/collection/${item.slug}`)}) | ${item.movieCount} | ${years} | ${marathon} |`;
          })
          .join('\n')
      : `| [Movie Franchises Hub](${absoluteUrl('/collections')}) | — | — | — |`;

  const territoryMatrixLines =
    territoryGuides.length > 0
      ? territoryGuides
          .slice(0, 48)
          .map((entry) => {
            const platform = getStreamingCatalogItem(entry.streamingSlug);
            const territory = getTier1StreamingTerritoryByCode(entry.countryCode);
            if (!platform || !territory) return null;
            return `- [${platform.label} in ${territory.name}](${absoluteUrl(streamingTerritoryPath(platform.slug, territory.slug))}): ${entry.count.toLocaleString('en-US')} licensed movies with official trailers.`;
          })
          .filter(Boolean)
          .join('\n')
      : TIER1_MULTI_COUNTRY_PLATFORM_SLUGS.slice(0, 8)
          .map((slug) => getStreamingCatalogItem(slug))
          .filter((platform): platform is NonNullable<typeof platform> => Boolean(platform))
          .map(
            (platform) =>
              `- [${platform.label} in the United States](${absoluteUrl(streamingTerritoryPath(platform.slug, 'us'))}): Licensed US catalog availability on ${platform.label}.`,
          )
          .join('\n');

  const studioLines = STUDIO_CATALOG.map(
    (studio) => `- [${studio.name}](${absoluteUrl(`/studio/${studio.slug}`)}): ${compactSynopsis(studio.description, 120)}`,
  ).join('\n');

  const themeLines = THEME_CATALOG.map(
    (theme) => `- [${theme.label}](${absoluteUrl(`/theme/${theme.slug}`)}): ${compactSynopsis(theme.description, 120)}`,
  ).join('\n');

  const decadeLines = DECADE_CATALOG.map(
    (decade) => `- [${decade.label}](${absoluteUrl(`/decade/${decade.slug}`)}): ${decade.startYear}–${decade.endYear} — ${compactSynopsis(decade.description, 120)}`,
  ).join('\n');

  const degraded =
    !(typeof totalPublished === 'number' && totalPublished > 0) ||
    !liveTrending ||
    liveTrending.movies.length === 0;

  return {
    degraded,
    content: `# ${siteConfig.name} — Full Structured Catalog Reference (llms-full.txt)

> ${siteConfig.description}

- **Canonical Origin:** ${siteConfig.url}
- **Compact Index:** ${absoluteUrl('/llms.txt')}
- **Live Data & Streaming Report:** ${absoluteUrl('/stats')} (JSON API: ${absoluteUrl('/api/stats/dataset')})
- **Official Trailers Hub:** ${absoluteUrl('/trailers')} · [Upcoming Trailers](${absoluteUrl('/trailers/upcoming')})
- **Now Playing in Theaters:** ${absoluteUrl('/in-theaters')} · [Top Directors](${absoluteUrl('/directors')}) · [Ad-Supported Legal Streaming](${absoluteUrl('/streaming/ad-supported')})
- **Annual Charts (2000–Present):** ${absoluteUrl(`/box-office/${new Date().getUTCFullYear()}`)} · ${absoluteUrl(`/best-movies/${new Date().getUTCFullYear()}`)}
- **Last Refreshed:** ${lastUpdatedIso}
- **Catalog Scale:** ${totalPublishedLabel} published quality-verified films (${priorityIndexedLabel} high-demand Tier-A indexed titles)
- **Non-Hosting Policy (Anti-DMCA):** ${siteConfig.name} is strictly an informational movie database and official trailer guide. It does **NOT** host, upload, mirror, or stream full-length movie files. Official trailers are embedded directly from YouTube; film metadata is sourced via the TMDB API; licensed regional subscription, rental, and purchase availability across 26 Tier-1 markets is powered by JustWatch.

## Top 25 Currently Trending Movies (Live TMDB Chart)

| Rank | Title | Year | Runtime | TMDB Score | Official Trailer |
| ---: | :--- | :---: | :---: | :---: | :--- |
${trendingRows}

## Top 20 Upcoming Theatrical & Streaming Releases

| Release Date | Title | Official Trailer |
| :---: | :--- | :--- |
${upcomingRows}

## Top 15 Movie Franchise Watch Orders

| Franchise Watch Order | Films | Release Span | Total Marathon Runtime |
| :--- | :---: | :---: | :---: |
${franchiseRows}

## Tier-1 Territory Streaming Guides (US, UK, Europe, Canada, Oceania & Asia)

${territoryMatrixLines}

## Production Studio Catalogs (${STUDIO_CATALOG.length} Studios)

${studioLines}

## Curated Movie Themes & Story Tropes (${THEME_CATALOG.length} Themes)

${themeLines}

## Cinema Decade Archives

${decadeLines}

## Ranking & Quality Methodology

- **Publication Quality Gates:** Every published title must pass automated verification requiring a released or confirmed upcoming theatrical status, non-empty synopsis, official poster artwork, at least one genre classification, and an active official YouTube trailer.
- **Bayesian Top-Rated Formula:** \`WR = (v / (v + m)) * R + (m / (v + m)) * C\`, where \`R\` is the movie's TMDB audience rating, \`v\` is the total TMDB vote count, \`m = 50\` is the minimum vote credibility threshold, and \`C\` is the catalog-wide mean rating.
- **Official Verification & Policies:** [About](${absoluteUrl('/about')}) · [Methodology](${absoluteUrl('/methodology')}) · [DMCA & Non-Hosting Policy](${absoluteUrl('/dmca')}) · [Contact](${absoluteUrl('/contact')})
`,
  };
}

export async function GET() {
  const cached = llmsFullCache.get('llms-full-v1');
  const result = cached ?? (await buildLlmsFullDocument());
  if (!cached && !result.degraded) {
    llmsFullCache.set('llms-full-v1', result);
  }

  return new Response(result.content, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      ...(result.degraded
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
