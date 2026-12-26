import {
  markTransientOverloadIfDatabaseError,
  MovieRepository,
  PUBLIC_MOVIE_CARD_SELECT,
  type PublicMovieCardRecord,
} from '../repositories/MovieRepository';
import { NotFoundError, ValidationError } from '../errors';
import { cache } from 'react';
import { requireAdmin } from '../auth/utils';
import { prisma } from '../prisma';
import type { Prisma } from '@prisma/client';
import { moviePath, moviesLikePath, publicMovieSlug } from '../public-routes';
import { revalidatePath, revalidateTag } from 'next/cache';
import { HOMEPAGE_CATALOG_TAG } from '../homepage-cache';
import { coreIndexNowPaths, submitIndexNowUrls } from '../indexnow';
import { clearAllPublicMemoryCaches, createMemoryCache, stableCacheKey } from '../memory-cache';
import { isTransientDatabaseError } from '../database-errors';
import { readPublicSnapshotWithAge, writePublicSnapshot } from '../public-catalog-snapshot';
import { ImportQualityService } from './ImportQualityService';
import { extractYouTubeId } from '../utils/youtube';
import { ORIGIN_CATALOG } from '../public-catalog';
import { STREAMING_CATALOG } from '../streaming-catalog';
import {
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  TIER1_MULTI_COUNTRY_PLATFORM_SLUGS,
  TIER1_STREAMING_TERRITORY_CODES,
} from '../tier1-geo';
import {
  MIN_INDEXABLE_GUIDE_MOVIES,
  type IndexableFacetGuides,
} from '../programmatic-guides';
import {
  TONIGHT_MOODS,
  TONIGHT_REGIONS,
  TONIGHT_STREAMING_FILTERS,
  type TonightMovieCard,
} from '../tonight';
import { extractUniqueProviders } from '../movie-aeo';
import { buildTmdbTrendingRankMap, getTmdbTrendingSnapshot } from '../tmdb/trending';

const RELATED_MOVIE_LIMIT = 10;

async function loadRelatedMovies(movieId: string, sortedGenreIds: string[]): Promise<PublicMovieCardRecord[]> {
  const selected: PublicMovieCardRecord[] = [];
  const excludeIds = new Set<string>([movieId]);

  try {
    const recs = await prisma.movieRecommendation.findMany({
      where: {
        sourceMovieId: movieId,
        targetMovie: { status: 'PUBLISHED', deletedAt: null },
      },
      orderBy: { sortOrder: 'asc' },
      take: RELATED_MOVIE_LIMIT,
      select: {
        targetMovie: {
          select: PUBLIC_MOVIE_CARD_SELECT,
        },
      },
    });

    for (const rec of recs) {
      if (!excludeIds.has(rec.targetMovie.id)) {
        selected.push(rec.targetMovie);
        excludeIds.add(rec.targetMovie.id);
      }
    }
  } catch {
    // Fall through to genre and recent/popular candidates if recommendations fail.
  }

  if (selected.length < RELATED_MOVIE_LIMIT && sortedGenreIds.length > 0) {
    const genreMatches = await MovieRepository.findRelatedCandidates({
      excludeIds: Array.from(excludeIds),
      genreIds: sortedGenreIds,
      take: RELATED_MOVIE_LIMIT - selected.length,
    });
    for (const movie of genreMatches) {
      if (!excludeIds.has(movie.id)) {
        selected.push(movie);
        excludeIds.add(movie.id);
        if (selected.length >= RELATED_MOVIE_LIMIT) break;
      }
    }
  }

  if (selected.length < RELATED_MOVIE_LIMIT) {
    const fallbackMatches = await MovieRepository.findRelatedCandidates({
      excludeIds: Array.from(excludeIds),
      take: RELATED_MOVIE_LIMIT - selected.length,
    });
    for (const movie of fallbackMatches) {
      if (!excludeIds.has(movie.id)) {
        selected.push(movie);
        excludeIds.add(movie.id);
        if (selected.length >= RELATED_MOVIE_LIMIT) break;
      }
    }
  }

  return selected;
}

export interface PublicCatalogPageQuery {
  page: number;
  itemsPerPage?: number;
  orderBy?: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[];
  genreSlug?: string;
  collectionSlug?: string;
  tagSlug?: string;
  providerTmdbIds?: number[];
  providerCountryCode?: string;
  companyTmdbIds?: number[];
  keywordTmdbIds?: number[];
  countryCodes?: string[];
  languageCodes?: string[];
  releaseYear?: number;
  releaseYearFrom?: number;
  releaseYearTo?: number;
  releaseDateGte?: string;
  releaseDateLt?: string;
  latestReleasesOnly?: boolean;
  upcomingOnly?: boolean;
  minimumVotes?: number;
  minRuntimeMinutes?: number;
  maxRuntimeMinutes?: number;
  mpaaRatings?: string[];
  minRevenue?: number;
}

async function loadPublicCatalogPage(
  query: PublicCatalogPageQuery,
): Promise<{ total: number; data: PublicMovieCardRecord[] }> {
  const take = Math.min(Math.max(1, query.itemsPerPage || 24), 48);
  const skip = Math.max(0, (query.page - 1) * take);
  return MovieRepository.searchPublicCards({
    skip,
    take,
    orderBy: query.orderBy,
    genreSlug: query.genreSlug,
    collectionSlug: query.collectionSlug,
    tagSlug: query.tagSlug,
    providerTmdbIds: query.providerTmdbIds,
    providerCountryCode: query.providerCountryCode,
    companyTmdbIds: query.companyTmdbIds,
    keywordTmdbIds: query.keywordTmdbIds,
    countryCodes: query.countryCodes,
    languageCodes: query.languageCodes,
    releaseYear: query.releaseYear,
    releaseYearFrom: query.releaseYearFrom,
    releaseYearTo: query.releaseYearTo,
    releaseDateGte: query.releaseDateGte ? new Date(query.releaseDateGte) : undefined,
    releaseDateLt: query.releaseDateLt ? new Date(query.releaseDateLt) : undefined,
    upcomingOnly: query.upcomingOnly,
    minimumVotes: query.minimumVotes,
    minRuntimeMinutes: query.minRuntimeMinutes,
    maxRuntimeMinutes: query.maxRuntimeMinutes,
    mpaaRatings: query.mpaaRatings,
    minRevenue: query.minRevenue,
    latestReleasesOnly: !query.upcomingOnly && Boolean(query.latestReleasesOnly),
  });
}

async function loadPublicTopRatedPage(
  page: number,
  itemsPerPage: number,
): Promise<{ total: number; data: PublicMovieCardRecord[] }> {
  const take = Math.min(Math.max(1, itemsPerPage), 48);
  const skip = Math.max(0, (page - 1) * take);
  return MovieRepository.searchTopRated({
    skip,
    take,
    minimumVotes: 50,
  });
}

const publicCatalogPageCache = createMemoryCache<{ total: number; data: PublicMovieCardRecord[] }>({
  maxEntries: 1500,
  ttlMs: 30 * 60_000,
  staleOnErrorMs: 2 * 3_600_000,
});

const publicTopRatedPageCache = createMemoryCache<{ total: number; data: PublicMovieCardRecord[] }>({
  maxEntries: 200,
  ttlMs: 30 * 60_000,
  staleOnErrorMs: 2 * 3_600_000,
});

const publicRelatedMoviesCache = createMemoryCache<PublicMovieCardRecord[]>({
  maxEntries: 1000,
  ttlMs: 30 * 60_000,
  staleOnErrorMs: 4 * 3_600_000,
});

const publicCatalogStatsCache = createMemoryCache<Awaited<ReturnType<typeof MovieRepository.getCatalogStats>>>({
  maxEntries: 300,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const streamingGroupCountsCache = createMemoryCache<Map<string, number>>({
  maxEntries: 10,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const studioGroupCountsCache = createMemoryCache<Map<string, number>>({
  maxEntries: 5,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const themeGroupCountsCache = createMemoryCache<Map<string, number>>({
  maxEntries: 5,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const upcomingReleaseMonthsCache = createMemoryCache<
  Awaited<ReturnType<typeof MovieRepository.listUpcomingReleaseMonths>>
>({
  maxEntries: 2,
  ttlMs: 30 * 60_000,
  staleOnErrorMs: 4 * 3_600_000,
});

const liveTrendingCatalogCache = createMemoryCache<{
  movies: Array<PublicMovieCardRecord & { trendingRank: number }>;
  total: number;
  fetchedAt: string | null;
  hasTheaters: boolean;
}>({
  maxEntries: 6,
  ttlMs: 15 * 60_000,
});

const publicSearchCache = createMemoryCache<{
  data: PublicMovieCardRecord[];
  total: number;
  totalCapped?: boolean;
}>({
  maxEntries: 800,
  ttlMs: 10 * 60_000,
  staleOnErrorMs: 30 * 60_000,
});

const dedupeCatalogPageInRequest = cache(async (serializedQuery: string) =>
  publicCatalogPageCache.getOrLoad(serializedQuery, async () => {
    const query = JSON.parse(serializedQuery) as PublicCatalogPageQuery;
    return loadPublicCatalogPage(query);
  })
);

const dedupeTopRatedPageInRequest = cache(async (page: number, itemsPerPage: number) =>
  publicTopRatedPageCache.getOrLoad(`${page}:${itemsPerPage}`, () =>
    loadPublicTopRatedPage(page, itemsPerPage)
  )
);

const dedupeRelatedMoviesInRequest = cache(async (movieId: string, genreKey: string) =>
  publicRelatedMoviesCache.getOrLoad(`${movieId}:${genreKey}`, () => {
    const genreIds = genreKey ? genreKey.split(',') : [];
    return loadRelatedMovies(movieId, genreIds);
  })
);

const dedupeSearchInRequest = cache(async (serializedParams: string) =>
  publicSearchCache.getOrLoad(serializedParams, async () => {
    const params = JSON.parse(serializedParams);
    return MovieRepository.search({
      ...params,
      ...(params.releaseDateLte ? { releaseDateLte: new Date(params.releaseDateLte) } : {}),
      status: 'PUBLISHED',
    });
  })
);

type PublicMovieLookupResult =
  | {
      movie: NonNullable<Awaited<ReturnType<typeof MovieRepository.findBySlug>>>;
      canonicalPath: string;
      shouldRedirect: false;
    }
  | {
      movie: null;
      canonicalPath: string;
      shouldRedirect: true;
    }
  | null;

const publicMovieCache = createMemoryCache<PublicMovieLookupResult>({
  maxEntries: 1500,
  ttlMs: 30 * 60_000,
  staleOnErrorMs: 4 * 3_600_000,
});

const tonightDeckPoolCache = createMemoryCache<TonightMovieCard[]>({
  maxEntries: 200,
  ttlMs: 15 * 60_000,
  staleOnErrorMs: 2 * 3_600_000,
});

type SimilarMoviesGuideLookupResult = {
  guide: NonNullable<Awaited<ReturnType<typeof MovieRepository.findSimilarMoviesGuideBySlug>>>;
  canonicalPath: string;
  shouldRedirect: boolean;
} | null;

const similarMoviesGuideCache = createMemoryCache<SimilarMoviesGuideLookupResult>({
  maxEntries: 500,
  ttlMs: 30 * 60_000,
  staleOnErrorMs: 4 * 3_600_000,
});

const directRecCountCache = createMemoryCache<number>({
  maxEntries: 1500,
  ttlMs: 30 * 60_000,
});

const popularHubCountsCache = createMemoryCache<Awaited<ReturnType<typeof MovieRepository.getPopularHubCounts>>>({
  maxEntries: 2,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const originGroupsCache = createMemoryCache<Map<string, number>>({
  maxEntries: 5,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const releaseYearsCache = createMemoryCache<number[]>({
  maxEntries: 2,
  ttlMs: 60 * 60_000,
});

const releaseYearStatsCache = createMemoryCache<Awaited<ReturnType<typeof MovieRepository.listPublishedReleaseYearStats>>>({
  maxEntries: 2,
  ttlMs: 60 * 60_000,
});

const upcomingReleaseYearsCache = createMemoryCache<Awaited<ReturnType<typeof MovieRepository.listUpcomingReleaseYears>>>({
  maxEntries: 2,
  ttlMs: 30 * 60_000,
});

const FACET_GUIDES_SNAPSHOT_KEY = 'indexable-facet-guides-v2';
const FACET_GUIDES_FRESH_TTL_MS = 6 * 60 * 60_000;
const FACET_GUIDES_DISK_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const FACET_GUIDES_FAILURE_BACKOFF_MS = 15 * 60_000;

const STREAMING_COUNTS_SNAPSHOT_KEY = 'streaming-group-counts';
const STREAMING_COUNTS_FRESH_TTL_MS = 6 * 60 * 60_000;
const STREAMING_COUNTS_DISK_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const STREAMING_COUNTS_FAILURE_BACKOFF_MS = 15 * 60_000;

const STREAMING_TERRITORY_SNAPSHOT_KEY = 'streaming-territory-guides-v1';
const STREAMING_TERRITORY_FRESH_TTL_MS = 6 * 60 * 60_000;
const STREAMING_TERRITORY_DISK_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const STREAMING_TERRITORY_FAILURE_BACKOFF_MS = 15 * 60_000;

export interface StreamingTerritoryGuideEntry {
  streamingSlug: string;
  countryCode: string;
  count: number;
}

const indexableFacetGuidesCache = createMemoryCache<IndexableFacetGuides>({
  maxEntries: 2,
  ttlMs: FACET_GUIDES_FRESH_TTL_MS,
  preserveOnGlobalClear: true,
});

const streamingTerritoryGuidesCache = createMemoryCache<StreamingTerritoryGuideEntry[]>({
  maxEntries: 2,
  ttlMs: STREAMING_TERRITORY_FRESH_TTL_MS,
  preserveOnGlobalClear: true,
});

const MOVIE_SWR_STATE_KEY = '__movieflixMovieServiceSwrState';
interface MovieServiceSwrState {
  inFlightFacetGuidesRefresh: Promise<IndexableFacetGuides | null> | null;
  lastFacetGuidesFailureAt: number;
  inFlightStreamingCountsRefresh: Promise<Map<string, number> | null> | null;
  lastStreamingCountsFailureAt: number;
  inFlightStreamingTerritoryRefresh: Promise<StreamingTerritoryGuideEntry[] | null> | null;
  lastStreamingTerritoryFailureAt: number;
}

function getMovieSwrState(): MovieServiceSwrState {
  const g = globalThis as typeof globalThis & { [MOVIE_SWR_STATE_KEY]?: MovieServiceSwrState };
  if (!g[MOVIE_SWR_STATE_KEY]) {
    g[MOVIE_SWR_STATE_KEY] = {
      inFlightFacetGuidesRefresh: null,
      lastFacetGuidesFailureAt: 0,
      inFlightStreamingCountsRefresh: null,
      lastStreamingCountsFailureAt: 0,
      inFlightStreamingTerritoryRefresh: null,
      lastStreamingTerritoryFailureAt: 0,
    };
  }
  return g[MOVIE_SWR_STATE_KEY]!;
}

function isValidCountRecord(value: unknown): value is Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const entries = Object.entries(candidate);
  if (entries.length === 0 || !entries.every(([, v]) => typeof v === 'number' && Number.isFinite(v))) {
    return false;
  }
  // Ensure newly added streaming platforms trigger a fresh snapshot rebuild instead of
  // silently reading 0 movies from an older pre-deploy disk snapshot.
  return STREAMING_CATALOG.every((platform) => Object.prototype.hasOwnProperty.call(candidate, platform.slug));
}

function triggerStreamingCountsRefresh(
  platforms: Array<{ slug: string; tmdbIds: number[] }>,
  cacheKey: string,
  persistCanonicalSnapshot: boolean,
  throwOnFailure = false,
): Promise<Map<string, number> | null> {
  const swr = getMovieSwrState();
  if (persistCanonicalSnapshot && swr.inFlightStreamingCountsRefresh && !throwOnFailure) {
    return swr.inFlightStreamingCountsRefresh;
  }
  if (
    persistCanonicalSnapshot &&
    !throwOnFailure &&
    swr.lastStreamingCountsFailureAt > 0 &&
    Date.now() - swr.lastStreamingCountsFailureAt < STREAMING_COUNTS_FAILURE_BACKOFF_MS
  ) {
    return Promise.resolve(null);
  }

  const task = MovieRepository.countStreamingGroups(platforms)
    .then(async (fresh) => {
      if (persistCanonicalSnapshot) {
        swr.lastStreamingCountsFailureAt = 0;
        streamingGroupCountsCache.set(cacheKey, fresh, STREAMING_COUNTS_FRESH_TTL_MS);
        const record = Object.fromEntries(fresh.entries());
        await writePublicSnapshot(STREAMING_COUNTS_SNAPSHOT_KEY, record).catch(() => undefined);
      }
      return fresh;
    })
    .catch((err) => {
      if (persistCanonicalSnapshot) {
        swr.lastStreamingCountsFailureAt = Date.now();
      }
      if (throwOnFailure) throw err;
      return null;
    })
    .finally(() => {
      if (persistCanonicalSnapshot && swr.inFlightStreamingCountsRefresh === task) {
        swr.inFlightStreamingCountsRefresh = null;
      }
    });

  if (persistCanonicalSnapshot && !throwOnFailure) {
    swr.inFlightStreamingCountsRefresh = task;
  }
  return task;
}

function isValidIndexableFacetGuides(value: unknown): value is IndexableFacetGuides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const validStreaming =
    Array.isArray(candidate.streamingGenre) &&
    candidate.streamingGenre.every(
      (e) =>
        Boolean(e) &&
        typeof e === 'object' &&
        typeof (e as Record<string, unknown>).streamingSlug === 'string' &&
        typeof (e as Record<string, unknown>).genreSlug === 'string' &&
        typeof (e as Record<string, unknown>).count === 'number',
    );
  const validGenreYear =
    Array.isArray(candidate.genreYear) &&
    candidate.genreYear.every(
      (e) =>
        Boolean(e) &&
        typeof e === 'object' &&
        typeof (e as Record<string, unknown>).genreSlug === 'string' &&
        typeof (e as Record<string, unknown>).year === 'number' &&
        typeof (e as Record<string, unknown>).count === 'number',
    );
  const validOriginGenre =
    Array.isArray(candidate.originGenre) &&
    candidate.originGenre.every(
      (e) =>
        Boolean(e) &&
        typeof e === 'object' &&
        typeof (e as Record<string, unknown>).originSlug === 'string' &&
        typeof (e as Record<string, unknown>).genreSlug === 'string' &&
        typeof (e as Record<string, unknown>).count === 'number',
    );
  return validStreaming && validGenreYear && validOriginGenre;
}

function triggerFacetGuidesRefresh(throwOnFailure = false): Promise<IndexableFacetGuides | null> {
  const swr = getMovieSwrState();
  if (swr.inFlightFacetGuidesRefresh && !throwOnFailure) return swr.inFlightFacetGuidesRefresh;
  if (
    !throwOnFailure &&
    swr.lastFacetGuidesFailureAt > 0 &&
    Date.now() - swr.lastFacetGuidesFailureAt < FACET_GUIDES_FAILURE_BACKOFF_MS
  ) {
    return Promise.resolve(null);
  }

  const task = MovieRepository.listIndexableFacetGuides({
    platforms: STREAMING_CATALOG.map(({ slug, tmdbIds }) => ({ slug, tmdbIds })),
    origins: ORIGIN_CATALOG.map(({ slug, countryCodes, languageCodes }) => ({
      slug,
      countryCodes,
      languageCodes,
    })),
    minCount: MIN_INDEXABLE_GUIDE_MOVIES,
  })
    .then(async (fresh) => {
      swr.lastFacetGuidesFailureAt = 0;
      indexableFacetGuidesCache.set(FACET_GUIDES_SNAPSHOT_KEY, fresh, FACET_GUIDES_FRESH_TTL_MS);
      await writePublicSnapshot(FACET_GUIDES_SNAPSHOT_KEY, fresh).catch(() => undefined);
      return fresh;
    })
    .catch((err) => {
      swr.lastFacetGuidesFailureAt = Date.now();
      if (throwOnFailure) throw err;
      return null;
    })
    .finally(() => {
      if (swr.inFlightFacetGuidesRefresh === task) {
        swr.inFlightFacetGuidesRefresh = null;
      }
    });

  if (!throwOnFailure) {
    swr.inFlightFacetGuidesRefresh = task;
  }
  return task;
}

function isValidStreamingTerritoryGuides(value: unknown): value is StreamingTerritoryGuideEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as Record<string, unknown>).streamingSlug === 'string' &&
        typeof (entry as Record<string, unknown>).countryCode === 'string' &&
        typeof (entry as Record<string, unknown>).count === 'number',
    )
  );
}

function triggerStreamingTerritoryRefresh(
  throwOnFailure = false,
): Promise<StreamingTerritoryGuideEntry[] | null> {
  const swr = getMovieSwrState();
  if (swr.inFlightStreamingTerritoryRefresh && !throwOnFailure) {
    return swr.inFlightStreamingTerritoryRefresh;
  }
  if (
    !throwOnFailure &&
    swr.lastStreamingTerritoryFailureAt > 0 &&
    Date.now() - swr.lastStreamingTerritoryFailureAt < STREAMING_TERRITORY_FAILURE_BACKOFF_MS
  ) {
    return Promise.resolve(null);
  }

  const eligiblePlatforms = STREAMING_CATALOG.filter((p) =>
    (TIER1_MULTI_COUNTRY_PLATFORM_SLUGS as readonly string[]).includes(p.slug),
  ).map(({ slug, tmdbIds }) => ({ slug, tmdbIds }));

  const task = MovieRepository.listIndexableStreamingTerritoryGuides({
    platforms: eligiblePlatforms,
    countryCodes: TIER1_STREAMING_TERRITORY_CODES,
    minCount: MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  })
    .then(async (fresh) => {
      swr.lastStreamingTerritoryFailureAt = 0;
      streamingTerritoryGuidesCache.set(
        STREAMING_TERRITORY_SNAPSHOT_KEY,
        fresh,
        STREAMING_TERRITORY_FRESH_TTL_MS,
      );
      await writePublicSnapshot(STREAMING_TERRITORY_SNAPSHOT_KEY, fresh).catch(() => undefined);
      return fresh;
    })
    .catch((err) => {
      swr.lastStreamingTerritoryFailureAt = Date.now();
      if (throwOnFailure) throw err;
      return null;
    })
    .finally(() => {
      if (swr.inFlightStreamingTerritoryRefresh === task) {
        swr.inFlightStreamingTerritoryRefresh = null;
      }
    });

  if (!throwOnFailure) {
    swr.inFlightStreamingTerritoryRefresh = task;
  }
  return task;
}

function notifyPublicCatalogMutation(slug?: string, submitToIndexNow = false) {
  clearAllPublicMemoryCaches({ softExpire: true });
  void MovieRepository.refreshPublicProviderViews();
  const detailPath = slug ? moviePath(slug) : undefined;
  try {
    revalidateTag(HOMEPAGE_CATALOG_TAG, { expire: 0 });
    revalidatePath('/');
    revalidatePath('/movies');
    revalidatePath('/upcoming');
    revalidatePath('/popular', 'layout');
    revalidatePath('/decade', 'layout');
    revalidatePath('/collections');
    revalidatePath('/studios');
    revalidatePath('/themes');
    revalidatePath('/streaming');
    revalidatePath('/feed.xml');
    revalidatePath('/llms.txt');
    revalidatePath('/llms-full.txt');
    revalidatePath('/in-theaters');
    revalidatePath('/stats');
    revalidatePath('/sitemap.xml');
    revalidatePath('/sitemaps', 'layout');
    if (detailPath) revalidatePath(detailPath);
  } catch {
    // Revalidation APIs require an active Next.js server store; ignore in CLI/tests.
  }
  if (submitToIndexNow && detailPath) {
    void submitIndexNowUrls([...coreIndexNowPaths(), detailPath]);
  }
}

export class MovieService {
  static getPopularHubCounts = cache(async () =>
    popularHubCountsCache.getOrLoad('popular-hub-counts', () => MovieRepository.getPopularHubCounts())
  );

  static getLiveTrendingCatalog = cache(async (
    window: 'day' | 'week' | 'theaters' = 'day',
    limit = 40,
  ) => {
    const safeLimit = Math.max(1, Math.min(40, Math.floor(limit)));
    return liveTrendingCatalogCache.getOrLoad(`live-trending:${window}:${safeLimit}`, async () => {
      const snapshot = await getTmdbTrendingSnapshot().catch(() => null);
      const hasTheaters = Boolean(snapshot?.nowPlayingTmdbIds && snapshot.nowPlayingTmdbIds.length > 0);
      let orderedIds: number[] = [];

      if (window === 'theaters' && hasTheaters) {
        orderedIds = snapshot!.nowPlayingTmdbIds!.slice(0, safeLimit);
      } else if (snapshot) {
        const rankMap = buildTmdbTrendingRankMap(snapshot, window === 'week' ? 'week' : 'day');
        orderedIds = [...rankMap.keys()].slice(0, safeLimit);
        // Append remaining combined trending entries so the page always stays rich
        for (const item of snapshot.items) {
          if (orderedIds.length >= safeLimit) break;
          if (!rankMap.has(item.tmdbId)) orderedIds.push(item.tmdbId);
        }
      }

      const matched = orderedIds.length > 0
        ? await MovieRepository.findPublicCardsByTmdbIds(orderedIds)
        : [];

      if (matched.length > 0) {
        const movies = matched.slice(0, safeLimit).map((movie, idx) => ({
          ...movie,
          trendingRank: idx + 1,
        }));
        return {
          movies,
          total: movies.length,
          fetchedAt: snapshot?.fetchedAt ?? null,
          hasTheaters,
        };
      }

      // Graceful fallback when TMDB trending snapshot is temporarily unavailable
      const fallback = await MovieRepository.searchPublicCards({
        skip: 0,
        take: Math.min(safeLimit, 24),
        latestReleasesOnly: true,
        orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
      });
      return {
        movies: fallback.data.map((movie, idx) => ({ ...movie, trendingRank: idx + 1 })),
        total: fallback.data.length,
        fetchedAt: snapshot?.fetchedAt ?? null,
        hasTheaters: false,
      };
    });
  });

  static countOriginGroups = cache(async (
    origins: Array<{ slug: string; countryCodes: string[]; languageCodes: string[] }>,
  ) =>
    originGroupsCache.getOrLoad(
      stableCacheKey(origins),
      () => MovieRepository.countOriginGroups(origins),
    )
  );

  static countStreamingGroups = cache(async (
    platforms: Array<{ slug: string; tmdbIds: number[] }>,
    options?: { throwOnFailure?: boolean },
  ) => {
    const cacheKey = stableCacheKey(platforms);
    const cached = streamingGroupCountsCache.get(cacheKey);
    if (cached) return cached;

    const canonicalKey = stableCacheKey(STREAMING_CATALOG.map(({ slug, tmdbIds }) => ({ slug, tmdbIds })));
    const isCanonical = cacheKey === canonicalKey || stableCacheKey(platforms.map((p) => p.slug)) === stableCacheKey(STREAMING_CATALOG.map((p) => p.slug));
    if (isCanonical) {
      const snapshot = await readPublicSnapshotWithAge(
        STREAMING_COUNTS_SNAPSHOT_KEY,
        isValidCountRecord,
        STREAMING_COUNTS_DISK_MAX_AGE_MS,
      );
      if (snapshot) {
        const mapped = new Map<string, number>(Object.entries(snapshot.data));
        const remainingMs = Math.max(60_000, STREAMING_COUNTS_FRESH_TTL_MS - snapshot.ageMs);
        streamingGroupCountsCache.set(cacheKey, mapped, remainingMs);
        if (snapshot.ageMs > STREAMING_COUNTS_FRESH_TTL_MS) {
          void triggerStreamingCountsRefresh(platforms, cacheKey, true, false);
        }
        return mapped;
      }
      const loaded = await triggerStreamingCountsRefresh(
        platforms,
        cacheKey,
        true,
        Boolean(options?.throwOnFailure),
      );
      if (!loaded && options?.throwOnFailure) {
        throw new Error('Failed to load streaming platform counts');
      }
      return loaded ?? new Map<string, number>();
    }

    return streamingGroupCountsCache.getOrLoad(
      cacheKey,
      () => MovieRepository.countStreamingGroups(platforms),
    );
  });

  static countStudioGroups = cache(async (
    studios: Array<{ slug: string; tmdbIds: number[] }>,
  ) =>
    studioGroupCountsCache.getOrLoad(
      stableCacheKey(studios),
      () => MovieRepository.countStudioGroups(studios),
    )
  );

  static countThemeGroups = cache(async (
    themes: Array<{ slug: string; keywordTmdbIds: number[] }>,
  ) =>
    themeGroupCountsCache.getOrLoad(
      stableCacheKey(themes),
      () => MovieRepository.countThemeGroups(themes),
    )
  );

  static listPublishedReleaseYears = cache(async () =>
    releaseYearsCache.getOrLoad('release-years', () => MovieRepository.listPublishedReleaseYears())
  );

  static listPublishedReleaseYearStats = cache(async () =>
    releaseYearStatsCache.getOrLoad('release-year-stats', () => MovieRepository.listPublishedReleaseYearStats())
  );

  static listUpcomingReleaseYears = cache(async () =>
    upcomingReleaseYearsCache.getOrLoad('upcoming-release-years', () => MovieRepository.listUpcomingReleaseYears())
  );

  static listUpcomingReleaseMonths = cache(async () =>
    upcomingReleaseMonthsCache.getOrLoad('upcoming-release-months', () => MovieRepository.listUpcomingReleaseMonths())
  );

  static async getTonightDeck(filters: {
    mood?: string;
    region?: string;
    streaming?: string;
    maxRuntime?: number | null;
    minRating?: number | null;
    limit?: number;
  }): Promise<TonightMovieCard[]> {
    const moodCfg = TONIGHT_MOODS.find((m) => m.id === filters.mood) || TONIGHT_MOODS[0];
    const isTrendingMood = moodCfg.id === 'trending';
    const regionCfg = TONIGHT_REGIONS.find((r) => r.id === filters.region) || TONIGHT_REGIONS[0];
    const streamingCfg = TONIGHT_STREAMING_FILTERS.find((s) => s.id === filters.streaming) || TONIGHT_STREAMING_FILTERS[0];
    const limit = Math.min(Math.max(5, filters.limit || 15), 20);

    let trendingTmdbIds: number[] | undefined;
    if (isTrendingMood) {
      const snapshot = await getTmdbTrendingSnapshot({ coldTimeoutMs: 1_500 }).catch(() => null);
      const ids = (snapshot?.items || []).map((item) => item.tmdbId).slice(0, 40);
      if (ids.length > 0) trendingTmdbIds = ids;
    }

    const baseParams = {
      tmdbIds: trendingTmdbIds,
      genreSlugs: moodCfg.genreSlugs.length ? [...moodCfg.genreSlugs] : undefined,
      countryCodes: regionCfg.countryCodes.length ? [...regionCfg.countryCodes] : undefined,
      languageCodes: regionCfg.languageCodes.length ? [...regionCfg.languageCodes] : undefined,
      providerTmdbIds: streamingCfg.tmdbIds.length ? [...streamingCfg.tmdbIds] : undefined,
      maxRuntimeMinutes: filters.maxRuntime && filters.maxRuntime >= 60 ? filters.maxRuntime : undefined,
      minVoteAverage: filters.minRating && filters.minRating > 0 ? filters.minRating : undefined,
      take: 60,
    };

    const poolCacheKey = stableCacheKey(baseParams);
    const pool = await tonightDeckPoolCache.getOrLoad(poolCacheKey, async () => {
      let rows = await MovieRepository.findTonightDeckCandidates({
        ...baseParams,
        minVoteCount: isTrendingMood ? 1 : 50,
      });

      if (rows.length < 8) {
        rows = await MovieRepository.findTonightDeckCandidates({
          ...baseParams,
          tmdbIds: isTrendingMood && rows.length >= 5 ? baseParams.tmdbIds : undefined,
          minVoteCount: 5,
        });
      }

      if (rows.length < 5 && (baseParams.maxRuntimeMinutes || baseParams.minVoteAverage)) {
        rows = await MovieRepository.findTonightDeckCandidates({
          ...baseParams,
          maxRuntimeMinutes: undefined,
          minVoteAverage: undefined,
          minVoteCount: 5,
        });
      }

      return rows.map((movie) => {
        const youtubeId =
          extractYouTubeId(movie.trailers[0]?.sourceId || '') ||
          extractYouTubeId(movie.youtubeTrailerId || '');
        const providers = extractUniqueProviders(movie.watchProviderLinks).names.slice(0, 4);
        return {
          id: movie.id,
          tmdbId: movie.tmdbId,
          title: movie.title,
          slug: movie.slug,
          synopsis: movie.synopsis ? movie.synopsis.slice(0, 260) : null,
          posterUrl: movie.posterUrl,
          backdropUrl: movie.backdropUrl,
          releaseYear: movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null,
          runtimeMinutes: movie.runtimeMinutes,
          voteAverage: movie.voteAverage,
          youtubeTrailerId: youtubeId,
          genres: movie.genres.map((g) => g.genre.name),
          providers,
        };
      });
    });

    const mapped = [...pool];
    // Fisher-Yates shuffle the cached candidate pool so every movie-night deck feels fresh
    for (let i = mapped.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [mapped[i], mapped[j]] = [mapped[j], mapped[i]];
    }

    return mapped.slice(0, limit);
  }

  static async getSharedWatchlistMovies(tmdbIds: number[]) {
    if (!tmdbIds.length) return [];
    return MovieRepository.findPublicMoviesByTmdbIds(tmdbIds);
  }

  /**
   * Non-blocking read of indexable facet guides from memory or disk snapshot only.
   * Ideal for site-wide components (like Footer) so no public page load ever blocks
   * waiting on multi-million-row PostgreSQL facet aggregations.
   */
  static getCachedIndexableFacetGuides = cache(async (): Promise<IndexableFacetGuides | null> => {
    const cached = indexableFacetGuidesCache.get(FACET_GUIDES_SNAPSHOT_KEY);
    if (cached) return cached;

    const snapshot = await readPublicSnapshotWithAge(
      FACET_GUIDES_SNAPSHOT_KEY,
      isValidIndexableFacetGuides,
      FACET_GUIDES_DISK_MAX_AGE_MS,
    );
    if (snapshot) {
      const remainingMs = Math.max(60_000, FACET_GUIDES_FRESH_TTL_MS - snapshot.ageMs);
      indexableFacetGuidesCache.set(FACET_GUIDES_SNAPSHOT_KEY, snapshot.data, remainingMs);
      if (snapshot.ageMs > FACET_GUIDES_FRESH_TTL_MS) {
        void triggerFacetGuidesRefresh();
      }
      return snapshot.data;
    }

    // Warm snapshot asynchronously in the background without blocking this HTTP request.
    void triggerFacetGuidesRefresh();
    return null;
  });

  static getIndexableFacetGuides = cache(async (
    options?: { throwOnFailure?: boolean },
  ): Promise<IndexableFacetGuides | null> => {
    const cached = indexableFacetGuidesCache.get(FACET_GUIDES_SNAPSHOT_KEY);
    if (cached) return cached;

    const snapshot = await readPublicSnapshotWithAge(
      FACET_GUIDES_SNAPSHOT_KEY,
      isValidIndexableFacetGuides,
      FACET_GUIDES_DISK_MAX_AGE_MS,
    );
    if (snapshot) {
      const remainingMs = Math.max(60_000, FACET_GUIDES_FRESH_TTL_MS - snapshot.ageMs);
      indexableFacetGuidesCache.set(FACET_GUIDES_SNAPSHOT_KEY, snapshot.data, remainingMs);
      if (snapshot.ageMs > FACET_GUIDES_FRESH_TTL_MS) {
        void triggerFacetGuidesRefresh(false);
      }
      return snapshot.data;
    }

    const fresh = await triggerFacetGuidesRefresh(Boolean(options?.throwOnFailure));
    if (!fresh && options?.throwOnFailure) {
      throw new Error('Failed to load indexable facet guides');
    }
    return fresh;
  });

  static getCachedIndexableStreamingTerritoryGuides = cache(
    async (): Promise<StreamingTerritoryGuideEntry[]> => {
      const cached = streamingTerritoryGuidesCache.get(STREAMING_TERRITORY_SNAPSHOT_KEY);
      if (cached) return cached;

      const snapshot = await readPublicSnapshotWithAge(
        STREAMING_TERRITORY_SNAPSHOT_KEY,
        isValidStreamingTerritoryGuides,
        STREAMING_TERRITORY_DISK_MAX_AGE_MS,
      );
      if (snapshot) {
        const remainingMs = Math.max(60_000, STREAMING_TERRITORY_FRESH_TTL_MS - snapshot.ageMs);
        streamingTerritoryGuidesCache.set(STREAMING_TERRITORY_SNAPSHOT_KEY, snapshot.data, remainingMs);
        if (snapshot.ageMs > STREAMING_TERRITORY_FRESH_TTL_MS) {
          void triggerStreamingTerritoryRefresh(false);
        }
        return snapshot.data;
      }

      void triggerStreamingTerritoryRefresh(false);
      return [];
    },
  );

  static getIndexableStreamingTerritoryGuides = cache(
    async (options?: { throwOnFailure?: boolean }): Promise<StreamingTerritoryGuideEntry[]> => {
      const cached = streamingTerritoryGuidesCache.get(STREAMING_TERRITORY_SNAPSHOT_KEY);
      if (cached) return cached;

      const snapshot = await readPublicSnapshotWithAge(
        STREAMING_TERRITORY_SNAPSHOT_KEY,
        isValidStreamingTerritoryGuides,
        STREAMING_TERRITORY_DISK_MAX_AGE_MS,
      );
      if (snapshot) {
        const remainingMs = Math.max(60_000, STREAMING_TERRITORY_FRESH_TTL_MS - snapshot.ageMs);
        streamingTerritoryGuidesCache.set(STREAMING_TERRITORY_SNAPSHOT_KEY, snapshot.data, remainingMs);
        if (snapshot.ageMs > STREAMING_TERRITORY_FRESH_TTL_MS) {
          void triggerStreamingTerritoryRefresh(false);
        }
        return snapshot.data;
      }

      const fresh = await triggerStreamingTerritoryRefresh(Boolean(options?.throwOnFailure));
      if (!fresh && options?.throwOnFailure) {
        throw new Error('Failed to load indexable streaming territory guides');
      }
      return fresh ?? [];
    },
  );

  static getMovie = cache(async (id: string) => {
    const movie = await MovieRepository.findById(id);
    if (!movie || movie.status !== 'PUBLISHED') {
      throw new NotFoundError(`Movie with id ${id} not found`);
    }
    return movie;
  });

  static getBySlug = cache(async (slug: string) => {
    const movie = await MovieRepository.findBySlug(slug, prisma, { publicOnly: true });
    if (!movie || movie.status !== 'PUBLISHED') {
      throw new NotFoundError(`Movie with slug ${slug} not found`);
    }
    return movie;
  });

  static getPublicMovie = cache(async (routeParam: string) =>
    publicMovieCache.getOrLoad(routeParam, async () => {
      const directMovie = await MovieRepository.findBySlug(routeParam, prisma, { publicOnly: true });
      if (directMovie) {
        if (publicMovieSlug(directMovie.slug) !== routeParam) {
          return {
            movie: null,
            canonicalPath: moviePath(directMovie.slug),
            shouldRedirect: true as const,
          };
        }
        return {
          movie: directMovie,
          canonicalPath: moviePath(directMovie.slug),
          shouldRedirect: false as const,
        };
      }

      const canonicalSlug = await MovieRepository.resolveCanonicalSlug(routeParam, prisma, {
        skipSlugCheck: true,
        publicOnly: true,
      });
      if (!canonicalSlug) return null;
      if (publicMovieSlug(canonicalSlug) !== routeParam) {
        return {
          movie: null,
          canonicalPath: moviePath(canonicalSlug),
          shouldRedirect: true as const,
        };
      }
      try {
        const movie = await this.getBySlug(canonicalSlug);
        return {
          movie,
          canonicalPath: moviePath(movie.slug),
          shouldRedirect: false as const,
        };
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    }).catch((err) => {
      markTransientOverloadIfDatabaseError(err);
      throw err;
    })
  );

  static async getRelatedMovies(movieId: string, genreIds: string[]) {
    const sortedGenreIds = [...new Set(genreIds)].sort();
    return dedupeRelatedMoviesInRequest(movieId, sortedGenreIds.join(','));
  }

  static async getPublicCatalogPage(query: PublicCatalogPageQuery) {
    return dedupeCatalogPageInRequest(stableCacheKey(query)).catch((err) => {
      markTransientOverloadIfDatabaseError(err);
      throw err;
    });
  }

  static async getPublicTopRatedPage(page: number, itemsPerPage = 24) {
    return dedupeTopRatedPageInRequest(page, itemsPerPage).catch((err) => {
      markTransientOverloadIfDatabaseError(err);
      throw err;
    });
  }

  static async publishMovie(id: string) {
    await requireAdmin('write:movies');
    const movie = await MovieRepository.findById(id);
    if (!movie) {
      throw new NotFoundError(`Movie with id ${id} not found`);
    }
    if (movie.status === 'PUBLISHED') {
      throw new ValidationError(`Movie with id ${id} is already published`);
    }

    const updated = await MovieRepository.update(id, { status: 'PUBLISHED' });
    await ImportQualityService.evaluate(id, prisma, { preserveStatus: true });
    notifyPublicCatalogMutation(updated.slug, true);
    return updated;
  }

  static async archiveMovie(id: string) {
    await requireAdmin('write:movies');
    const movie = await MovieRepository.findById(id);
    if (!movie) {
      throw new NotFoundError(`Movie with id ${id} not found`);
    }

    const updated = await MovieRepository.update(id, { status: 'ARCHIVED' });
    notifyPublicCatalogMutation(updated.slug, false);
    return updated;
  }

  static async deleteMovie(id: string) {
    await requireAdmin('write:movies');
    const movie = await MovieRepository.findById(id);
    if (!movie) {
      throw new NotFoundError(`Movie with id ${id} not found`);
    }
    const deleted = await MovieRepository.delete(id);
    notifyPublicCatalogMutation(deleted.slug, false);
    return deleted;
  }

  static async updateMovie(id: string, data: any) {
    await requireAdmin('write:movies');
    const movie = await MovieRepository.findById(id);
    if (!movie) {
      throw new NotFoundError(`Movie with id ${id} not found`);
    }

    const updateData = { ...data };
    const hasTrailerUpdate = Object.prototype.hasOwnProperty.call(updateData, 'youtubeTrailerId');
    let normalizedYoutubeId: string | null | undefined = undefined;

    if (hasTrailerUpdate) {
      const rawTrailer = updateData.youtubeTrailerId;
      if (rawTrailer === null || (typeof rawTrailer === 'string' && rawTrailer.trim() === '')) {
        normalizedYoutubeId = null;
      } else if (typeof rawTrailer === 'string') {
        const extracted = extractYouTubeId(rawTrailer);
        if (!extracted) {
          throw new ValidationError('Invalid YouTube trailer URL or 11-character video ID');
        }
        normalizedYoutubeId = extracted;
      } else {
        throw new ValidationError('Invalid YouTube trailer ID');
      }
      updateData.youtubeTrailerId = normalizedYoutubeId;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedMovie = await MovieRepository.update(id, updateData, tx);

      if (hasTrailerUpdate) {
        if (normalizedYoutubeId) {
          await tx.trailer.updateMany({
            where: {
              movieId: id,
              sourceType: 'YOUTUBE',
              sourceId: { not: normalizedYoutubeId },
            },
            data: {
              isPrimary: false,
              status: 'INACTIVE',
            },
          });

          await tx.trailer.upsert({
            where: {
              movieId_sourceId: {
                movieId: id,
                sourceId: normalizedYoutubeId,
              },
            },
            update: {
              sourceType: 'YOUTUBE',
              isPrimary: true,
              status: 'ACTIVE',
              dataSource: 'MANUAL',
              thumbnailUrl: `https://i.ytimg.com/vi/${normalizedYoutubeId}/maxresdefault.jpg`,
            },
            create: {
              movieId: id,
              title: `${updatedMovie.title} Official Trailer`,
              sourceType: 'YOUTUBE',
              sourceId: normalizedYoutubeId,
              videoType: 'TRAILER',
              isPrimary: true,
              status: 'ACTIVE',
              dataSource: 'MANUAL',
              thumbnailUrl: `https://i.ytimg.com/vi/${normalizedYoutubeId}/maxresdefault.jpg`,
            },
          });
        } else {
          await tx.trailer.updateMany({
            where: {
              movieId: id,
              sourceType: 'YOUTUBE',
            },
            data: {
              isPrimary: false,
              status: 'INACTIVE',
            },
          });
        }
      }

      return updatedMovie;
    });

    await ImportQualityService.evaluate(id, prisma, { preserveStatus: true });
    notifyPublicCatalogMutation(updated.slug, updated.status === 'PUBLISHED');
    return updated;
  }

  static async adminListMovies(params: {
    skip?: number;
    take?: number;
    search?: string;
    status?: any;
    orderBy?: any;
  }) {
    await requireAdmin('read:movies');
    const skip = params.skip || 0;
    const take = Math.min(Number(params.take) || 50, 100);
    const { data, total } = await MovieRepository.list({ ...params, skip, take });
    return {
      data,
      meta: {
        total,
        skip,
        take,
      },
    };
  }

  static async listMovies(params: {
    skip?: number;
    take?: number;
    search?: string;
    status?: any;
    orderBy?: any;
  }) {
    const skip = params.skip || 0;
    const take = Math.min(Number(params.take) || 50, 100);
    const { data, total } = await MovieRepository.list({
      ...params,
      skip,
      take,
      status: 'PUBLISHED',
    });
    return {
      data,
      meta: {
        total,
        skip,
        take,
      },
    };
  }

  static async searchMovies(params: {
    skip?: number;
    take?: number;
    search?: string;
    status?: any;
    orderBy?: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[];
    genreSlug?: string;
    collectionSlug?: string;
    tagSlug?: string;
    countryCodes?: string[];
    languageCodes?: string[];
    releaseYear?: number;
    releaseDateLte?: Date;
  }) {
    const skip = params.skip || 0;
    const take = Math.min(Number(params.take) || 24, 48);
    return dedupeSearchInRequest(
      stableCacheKey({
        ...params,
        skip,
        take,
      }),
    ).catch((err) => {
      markTransientOverloadIfDatabaseError(err);
      throw err;
    });
  }

  static async searchTopRatedMovies(params: { skip?: number; take?: number }) {
    const skip = Math.max(0, params.skip || 0);
    const take = Math.min(Number(params.take) || 24, 48);
    return MovieRepository.searchTopRated({ skip, take, minimumVotes: 50 });
  }

  static async getCatalogStats(filters: Parameters<typeof MovieRepository.getCatalogStats>[0]) {
    const key = stableCacheKey(filters);
    try {
      return await publicCatalogStatsCache.getOrLoad(key, () => MovieRepository.getCatalogStats(filters));
    } catch (error) {
      if (isTransientDatabaseError(error)) {
        return {
          total: 0,
          earliestYear: null,
          latestYear: null,
          dominantGenres: [],
          highlights: [],
        };
      }
      throw error;
    }
  }

  static countPublishedDirectRecommendations = cache(async (movieId: string) =>
    directRecCountCache.getOrLoad(movieId, () =>
      MovieRepository.countPublishedDirectRecommendations(movieId),
    )
  );

  static getSimilarMoviesGuide = cache(async (routeParam: string) =>
    similarMoviesGuideCache.getOrLoad(routeParam, async () => {
      const direct = await MovieRepository.findSimilarMoviesGuideBySlug(routeParam);
      if (direct) {
        const canonicalPath = moviesLikePath(direct.movie.slug);
        return {
          guide: direct,
          canonicalPath,
          shouldRedirect: publicMovieSlug(direct.movie.slug) !== routeParam,
        };
      }
      const canonicalSlug = await MovieRepository.resolveCanonicalSlug(routeParam);
      if (!canonicalSlug) return null;
      const resolved = await MovieRepository.findSimilarMoviesGuideBySlug(canonicalSlug);
      if (!resolved) return null;
      const canonicalPath = moviesLikePath(resolved.movie.slug);
      return {
        guide: resolved,
        canonicalPath,
        shouldRedirect: publicMovieSlug(resolved.movie.slug) !== routeParam,
      };
    }).catch((err) => {
      markTransientOverloadIfDatabaseError(err);
      throw err;
    })
  );
}
