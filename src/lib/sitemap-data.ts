import { unstable_cache } from 'next/cache';
import { MOVIE_SITEMAP_PAGE_SIZE, SeoService } from './services/SeoService';
import { SeoRepository } from './repositories/SeoRepository';
import { readPublicSnapshotWithAge, writePublicSnapshot } from './public-catalog-snapshot';
import { HOMEPAGE_CATALOG_TAG } from './homepage-cache';

const SITEMAP_COUNT_FRESH_TTL_MS = 6 * 3_600_000;
const PERSON_COUNT_FRESH_TTL_MS = 24 * 3_600_000;
const PERSON_COUNT_FORCE_MIN_AGE_MS = 6 * 3_600_000;
const SITEMAP_COUNT_DISK_MAX_AGE_MS = 7 * 24 * 3_600_000;
const SITEMAP_COUNT_FAILURE_BACKOFF_MS = 15 * 60_000;
const PERSON_COUNT_SNAPSHOT_KEY = 'sitemap-person-count-v2';
const MOVIES_LIKE_COUNT_SNAPSHOT_KEY = 'sitemap-movies-like-count-v2';
const SITEMAP_DATA_STATE_KEY = '__movieflixSitemapCountState';

interface SitemapCountState {
  lastKnownPersonPageCount: number | null;
  lastPersonCountAt: number;
  lastPersonFailureAt: number;
  inFlightPersonCount: Promise<number> | null;
  lastKnownMoviesLikePageCount: number | null;
  lastMoviesLikeCountAt: number;
  lastMoviesLikeFailureAt: number;
  inFlightMoviesLikeCount: Promise<number> | null;
}

function getSitemapCountState(): SitemapCountState {
  const g = globalThis as typeof globalThis & { [SITEMAP_DATA_STATE_KEY]?: SitemapCountState };
  if (!g[SITEMAP_DATA_STATE_KEY]) {
    g[SITEMAP_DATA_STATE_KEY] = {
      lastKnownPersonPageCount: null,
      lastPersonCountAt: 0,
      lastPersonFailureAt: 0,
      inFlightPersonCount: null,
      lastKnownMoviesLikePageCount: null,
      lastMoviesLikeCountAt: 0,
      lastMoviesLikeFailureAt: 0,
      inFlightMoviesLikeCount: null,
    };
  }
  return g[SITEMAP_DATA_STATE_KEY]!;
}

function isValidPageCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1000;
}

const loadMovieCountAndLastMod = async () => {
  const [shardStats, lastModified] = await Promise.all([
    SeoRepository.listMovieSitemapShardStats(MOVIE_SITEMAP_PAGE_SIZE),
    SeoRepository.getHomepageLastModified(),
  ]);
  const shardLastModified = shardStats.map((entry) =>
    entry.lastModified ? entry.lastModified.toISOString() : null,
  );
  return {
    movies: shardStats.length,
    shardLastModified,
    lastModified: lastModified ? lastModified.toISOString() : null,
  };
};

const refreshPersonCount = () => {
  const state = getSitemapCountState();
  if (state.inFlightPersonCount) return state.inFlightPersonCount;
  state.inFlightPersonCount = SeoService.getPersonSitemapPageCount()
    .then(async (count) => {
      state.lastKnownPersonPageCount = count;
      state.lastPersonCountAt = Date.now();
      state.lastPersonFailureAt = 0;
      await writePublicSnapshot(PERSON_COUNT_SNAPSHOT_KEY, count).catch(() => undefined);
      return count;
    })
    .catch((err) => {
      state.lastPersonFailureAt = Date.now();
      if (state.lastKnownPersonPageCount !== null) return state.lastKnownPersonPageCount;
      throw err;
    })
    .finally(() => {
      state.inFlightPersonCount = null;
    });
  return state.inFlightPersonCount;
};

const loadPersonCount = async (forceRefresh = false) => {
  const state = getSitemapCountState();
  const memAgeMs = Date.now() - state.lastPersonCountAt;
  if (
    state.lastKnownPersonPageCount !== null &&
    ((!forceRefresh && memAgeMs < PERSON_COUNT_FRESH_TTL_MS) ||
      (forceRefresh && memAgeMs < PERSON_COUNT_FORCE_MIN_AGE_MS))
  ) {
    return state.lastKnownPersonPageCount;
  }
  const disk = await readPublicSnapshotWithAge(
    PERSON_COUNT_SNAPSHOT_KEY,
    isValidPageCount,
    SITEMAP_COUNT_DISK_MAX_AGE_MS,
  );
  if (disk) {
    state.lastKnownPersonPageCount = disk.data;
    state.lastPersonCountAt = Date.now() - disk.ageMs;
    const inFailureBackoff =
      state.lastPersonFailureAt > 0 &&
      Date.now() - state.lastPersonFailureAt < SITEMAP_COUNT_FAILURE_BACKOFF_MS;
    const shouldBackgroundRefresh =
      disk.ageMs > PERSON_COUNT_FRESH_TTL_MS ||
      (forceRefresh && disk.ageMs > PERSON_COUNT_FORCE_MIN_AGE_MS);
    if (shouldBackgroundRefresh && !inFailureBackoff) {
      void refreshPersonCount().catch(() => undefined);
    }
    return disk.data;
  }
  return refreshPersonCount();
};

const refreshMoviesLikeCount = () => {
  const state = getSitemapCountState();
  if (state.inFlightMoviesLikeCount) return state.inFlightMoviesLikeCount;
  state.inFlightMoviesLikeCount = SeoService.getMoviesLikeSitemapPageCount()
    .then(async (count) => {
      state.lastKnownMoviesLikePageCount = count;
      state.lastMoviesLikeCountAt = Date.now();
      state.lastMoviesLikeFailureAt = 0;
      await writePublicSnapshot(MOVIES_LIKE_COUNT_SNAPSHOT_KEY, count).catch(() => undefined);
      return count;
    })
    .catch((err) => {
      state.lastMoviesLikeFailureAt = Date.now();
      if (state.lastKnownMoviesLikePageCount !== null) return state.lastKnownMoviesLikePageCount;
      throw err;
    })
    .finally(() => {
      state.inFlightMoviesLikeCount = null;
    });
  return state.inFlightMoviesLikeCount;
};

const loadMoviesLikeCount = async (forceRefresh = false) => {
  const state = getSitemapCountState();
  if (
    !forceRefresh &&
    state.lastKnownMoviesLikePageCount !== null &&
    Date.now() - state.lastMoviesLikeCountAt < SITEMAP_COUNT_FRESH_TTL_MS
  ) {
    return state.lastKnownMoviesLikePageCount;
  }
  const disk = await readPublicSnapshotWithAge(
    MOVIES_LIKE_COUNT_SNAPSHOT_KEY,
    isValidPageCount,
    SITEMAP_COUNT_DISK_MAX_AGE_MS,
  );
  if (disk) {
    state.lastKnownMoviesLikePageCount = disk.data;
    state.lastMoviesLikeCountAt = Date.now() - disk.ageMs;
    const inFailureBackoff =
      state.lastMoviesLikeFailureAt > 0 &&
      Date.now() - state.lastMoviesLikeFailureAt < SITEMAP_COUNT_FAILURE_BACKOFF_MS;
    if ((forceRefresh || disk.ageMs > SITEMAP_COUNT_FRESH_TTL_MS) && !inFailureBackoff) {
      void refreshMoviesLikeCount().catch(() => undefined);
    }
    return disk.data;
  }
  return refreshMoviesLikeCount();
};

const cachedMovieMeta = unstable_cache(loadMovieCountAndLastMod, ['sitemap-movie-meta-v7'], {
  revalidate: 300,
  tags: [HOMEPAGE_CATALOG_TAG],
});

export async function getMovieSitemapPageCountCached(forceRefresh = false) {
  const movieMeta = await (forceRefresh ? loadMovieCountAndLastMod() : cachedMovieMeta());
  return movieMeta.movies;
}

export async function getPersonSitemapPageCountCached(forceRefresh = false) {
  return loadPersonCount(forceRefresh);
}

export async function getMoviesLikeSitemapPageCountCached(forceRefresh = false) {
  return loadMoviesLikeCount(forceRefresh);
}

export async function getSitemapPageCounts(forceRefresh = false) {
  // Stage heavy sitemap counts sequentially so cold-boot /sitemap.xml never blasts
  // 4 multi-million-row aggregations at PostgreSQL simultaneously.
  const movieMeta = await (forceRefresh ? loadMovieCountAndLastMod() : cachedMovieMeta());
  const people = await loadPersonCount(forceRefresh);
  const moviesLike = await loadMoviesLikeCount(forceRefresh);
  return [movieMeta.movies, people, movieMeta.lastModified, movieMeta.shardLastModified, moviesLike] as const;
}
