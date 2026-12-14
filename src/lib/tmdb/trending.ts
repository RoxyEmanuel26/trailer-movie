import { ImportJobStatus, Prisma } from '@prisma/client';
import { getNowPlayingMovies, getPopularMovies, getTrendingMovies } from './api';
import { prisma } from '../prisma';
import type { DbClient } from '../repositories/base.types';
import { readPublicSnapshotWithAge, writePublicSnapshot } from '../public-catalog-snapshot';
import { moviePath } from '../public-routes';
import { logger } from '../logger';

export const TMDB_TRENDING_SNAPSHOT_KEY = 'tmdb-trending-v1';
const TMDB_TRENDING_FRESH_TTL_MS = 6 * 3_600_000; // 6 hours
const TMDB_TRENDING_DISK_MAX_AGE_MS = 7 * 24 * 3_600_000; // 7 days fallback on outage
const TMDB_TRENDING_FAILURE_BACKOFF_MS = 15 * 60_000; // 15 minutes
const TMDB_TRENDING_SYNC_COOLDOWN_MS = 30 * 60_000; // 30 minutes dedupe for manual syncs
const TMDB_TRENDING_GLOBAL_KEY = '__movieflixTmdbTrendingState';

export interface TmdbTrendingItem {
  tmdbId: number;
  rank: number;
  dayRank?: number | null;
  weekRank?: number | null;
  popularity: number;
  voteCount: number;
  voteAverage: number;
}

export interface TmdbTrendingSnapshot {
  fetchedAt: string;
  items: TmdbTrendingItem[];
  nowPlayingTmdbIds?: number[];
  popularTmdbIds?: number[];
  lastDecayUtcDate?: string | null;
}

export interface TmdbTrendingSyncResult {
  total: number;
  updated: number;
  queued: number;
  decayed: number;
  updatedPaths: string[];
  fetchedAt: string | null;
  reusedFreshSnapshot: boolean;
}

interface TmdbTrendingMemoryState {
  snapshot: TmdbTrendingSnapshot | null;
  loadedAt: number;
  lastFailureAt: number;
  lastDbSyncAt: number;
  inFlight: Promise<TmdbTrendingSnapshot | null> | null;
}

function getMemoryState(): TmdbTrendingMemoryState {
  const g = globalThis as typeof globalThis & {
    [TMDB_TRENDING_GLOBAL_KEY]?: TmdbTrendingMemoryState;
  };
  if (!g[TMDB_TRENDING_GLOBAL_KEY]) {
    g[TMDB_TRENDING_GLOBAL_KEY] = {
      snapshot: null,
      loadedAt: 0,
      lastFailureAt: 0,
      lastDbSyncAt: 0,
      inFlight: null,
    };
  }
  return g[TMDB_TRENDING_GLOBAL_KEY]!;
}

function isValidTmdbTrendingSnapshot(value: unknown): value is TmdbTrendingSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.fetchedAt !== 'string' || !Array.isArray(obj.items)) return false;
  return obj.items.every(
    (item) =>
      item &&
      typeof item === 'object' &&
      Number.isSafeInteger((item as Record<string, unknown>).tmdbId) &&
      Number.isSafeInteger((item as Record<string, unknown>).rank) &&
      typeof (item as Record<string, unknown>).popularity === 'number',
  );
}

export function buildTmdbTrendingRankMap(
  snapshot: TmdbTrendingSnapshot | null,
  window: 'combined' | 'day' | 'week' = 'combined',
): Map<number, number> {
  const map = new Map<number, number>();
  if (!snapshot) return map;

  if (window === 'day') {
    const withDay = snapshot.items
      .filter((item) => typeof item.dayRank === 'number' && item.dayRank >= 1)
      .sort((a, b) => (a.dayRank ?? 999) - (b.dayRank ?? 999));
    if (withDay.length > 0) {
      for (const item of withDay) map.set(item.tmdbId, item.dayRank!);
      return map;
    }
  } else if (window === 'week') {
    const withWeek = snapshot.items
      .filter((item) => typeof item.weekRank === 'number' && item.weekRank >= 1)
      .sort((a, b) => (a.weekRank ?? 999) - (b.weekRank ?? 999));
    if (withWeek.length > 0) {
      for (const item of withWeek) map.set(item.tmdbId, item.weekRank!);
      return map;
    }
  }

  for (const item of snapshot.items) {
    if (!map.has(item.tmdbId)) {
      map.set(item.tmdbId, item.rank);
    }
  }
  return map;
}

type RawCatalogMetric = {
  tmdbId: number;
  popularity: number;
  voteCount: number;
  voteAverage: number;
};

/**
 * Fetches live TMDB `/trending/movie/day` and `/trending/movie/week` (2 HTTP calls),
 * preserving both `dayRank` and `weekRank` with zero extra requests.
 * When `includeCatalogFeeds` is enabled (daily sync), also fetches `/movie/popular`
 * and `/movie/now_playing` (+2 HTTP calls/day) to keep popular & theatrical metrics fresh.
 */
export async function fetchLiveTmdbTrendingSnapshot(options?: {
  includeCatalogFeeds?: boolean;
  preserveSnapshot?: TmdbTrendingSnapshot | null;
}): Promise<{ snapshot: TmdbTrendingSnapshot | null; catalogMetrics: RawCatalogMetric[] }> {
  if (!process.env.TMDB_ACCESS_TOKEN?.trim()) {
    return { snapshot: null, catalogMetrics: [] };
  }

  const [dayResult, weekResult, popularResult, nowPlayingResult] = await Promise.all([
    getTrendingMovies('day', 1),
    getTrendingMovies('week', 1).catch(() => ({ results: [] })),
    options?.includeCatalogFeeds
      ? getPopularMovies(1).catch(() => ({ results: [] }))
      : Promise.resolve(null),
    options?.includeCatalogFeeds
      ? getNowPlayingMovies(1).catch(() => ({ results: [] }))
      : Promise.resolve(null),
  ]);

  const dayList = (dayResult.results || []).filter(
    (movie) => movie && Number.isSafeInteger(movie.id) && movie.id > 0 && !movie.adult,
  );
  const weekList = (weekResult.results || []).filter(
    (movie) => movie && Number.isSafeInteger(movie.id) && movie.id > 0 && !movie.adult,
  );

  const dayRankById = new Map<number, number>();
  dayList.forEach((movie, idx) => {
    if (!dayRankById.has(movie.id)) dayRankById.set(movie.id, idx + 1);
  });

  const weekRankById = new Map<number, number>();
  weekList.forEach((movie, idx) => {
    if (!weekRankById.has(movie.id)) weekRankById.set(movie.id, idx + 1);
  });

  const seen = new Set<number>();
  const items: TmdbTrendingItem[] = [];
  for (const movie of [...dayList, ...weekList]) {
    if (seen.has(movie.id)) continue;
    seen.add(movie.id);
    items.push({
      tmdbId: movie.id,
      rank: items.length + 1,
      dayRank: dayRankById.get(movie.id) ?? null,
      weekRank: weekRankById.get(movie.id) ?? null,
      popularity: typeof movie.popularity === 'number' && Number.isFinite(movie.popularity) ? movie.popularity : 0,
      voteCount:
        typeof movie.vote_count === 'number' && Number.isFinite(movie.vote_count)
          ? Math.max(0, Math.round(movie.vote_count))
          : 0,
      voteAverage:
        typeof movie.vote_average === 'number' && Number.isFinite(movie.vote_average) ? movie.vote_average : 0,
    });
    if (items.length >= 40) break;
  }

  if (items.length === 0) {
    return { snapshot: null, catalogMetrics: [] };
  }

  const catalogById = new Map<number, RawCatalogMetric>();
  for (const item of items) {
    catalogById.set(item.tmdbId, {
      tmdbId: item.tmdbId,
      popularity: item.popularity,
      voteCount: item.voteCount,
      voteAverage: item.voteAverage,
    });
  }

  let popularTmdbIds = options?.preserveSnapshot?.popularTmdbIds;
  let nowPlayingTmdbIds = options?.preserveSnapshot?.nowPlayingTmdbIds;

  if (popularResult && Array.isArray(popularResult.results)) {
    const cleanPopular = popularResult.results.filter(
      (movie) => movie && Number.isSafeInteger(movie.id) && movie.id > 0 && !movie.adult,
    );
    if (cleanPopular.length > 0) {
      popularTmdbIds = [...new Set(cleanPopular.map((m) => m.id))];
      for (const movie of cleanPopular) {
        if (!catalogById.has(movie.id)) {
          catalogById.set(movie.id, {
            tmdbId: movie.id,
            popularity: typeof movie.popularity === 'number' && Number.isFinite(movie.popularity) ? movie.popularity : 0,
            voteCount:
              typeof movie.vote_count === 'number' && Number.isFinite(movie.vote_count)
                ? Math.max(0, Math.round(movie.vote_count))
                : 0,
            voteAverage:
              typeof movie.vote_average === 'number' && Number.isFinite(movie.vote_average) ? movie.vote_average : 0,
          });
        }
      }
    }
  }

  if (nowPlayingResult && Array.isArray(nowPlayingResult.results)) {
    const cleanNowPlaying = nowPlayingResult.results.filter(
      (movie) => movie && Number.isSafeInteger(movie.id) && movie.id > 0 && !movie.adult,
    );
    if (cleanNowPlaying.length > 0) {
      nowPlayingTmdbIds = [...new Set(cleanNowPlaying.map((m) => m.id))];
      for (const movie of cleanNowPlaying) {
        if (!catalogById.has(movie.id)) {
          catalogById.set(movie.id, {
            tmdbId: movie.id,
            popularity: typeof movie.popularity === 'number' && Number.isFinite(movie.popularity) ? movie.popularity : 0,
            voteCount:
              typeof movie.vote_count === 'number' && Number.isFinite(movie.vote_count)
                ? Math.max(0, Math.round(movie.vote_count))
                : 0,
            voteAverage:
              typeof movie.vote_average === 'number' && Number.isFinite(movie.vote_average) ? movie.vote_average : 0,
          });
        }
      }
    }
  }

  const snapshot: TmdbTrendingSnapshot = {
    fetchedAt: new Date().toISOString(),
    items,
    ...(nowPlayingTmdbIds?.length ? { nowPlayingTmdbIds } : {}),
    ...(popularTmdbIds?.length ? { popularTmdbIds } : {}),
    lastDecayUtcDate: options?.preserveSnapshot?.lastDecayUtcDate ?? null,
  };

  return {
    snapshot,
    catalogMetrics: [...catalogById.values()],
  };
}

export async function refreshTmdbTrendingSnapshot(options?: {
  includeCatalogFeeds?: boolean;
}): Promise<{ snapshot: TmdbTrendingSnapshot | null; catalogMetrics: RawCatalogMetric[] }> {
  const state = getMemoryState();
  if (state.inFlight && !options?.includeCatalogFeeds) {
    const existing = await state.inFlight;
    return {
      snapshot: existing,
      catalogMetrics: (existing?.items || []).map((item) => ({
        tmdbId: item.tmdbId,
        popularity: item.popularity,
        voteCount: item.voteCount,
        voteAverage: item.voteAverage,
      })),
    };
  }

  let latestMetrics: RawCatalogMetric[] = [];
  let task: Promise<TmdbTrendingSnapshot | null> | null = null;
  task = (async () => {
    try {
      const { snapshot: fresh, catalogMetrics } = await fetchLiveTmdbTrendingSnapshot({
        includeCatalogFeeds: options?.includeCatalogFeeds,
        preserveSnapshot: state.snapshot,
      });
      latestMetrics = catalogMetrics;
      if (!fresh) return state.snapshot;
      state.snapshot = fresh;
      state.loadedAt = Date.now();
      state.lastFailureAt = 0;
      await writePublicSnapshot(TMDB_TRENDING_SNAPSHOT_KEY, fresh).catch(() => undefined);
      return fresh;
    } catch (error) {
      state.lastFailureAt = Date.now();
      logger.warn({ err: error }, '[tmdb-trending] Failed to refresh TMDB trending snapshot; retaining fallback');
      return state.snapshot;
    } finally {
      if (state.inFlight === task) {
        state.inFlight = null;
      }
    }
  })();

  state.inFlight = task;
  const resolved = await task;
  return {
    snapshot: resolved,
    catalogMetrics:
      latestMetrics.length > 0
        ? latestMetrics
        : (resolved?.items || []).map((item) => ({
            tmdbId: item.tmdbId,
            popularity: item.popularity,
            voteCount: item.voteCount,
            voteAverage: item.voteAverage,
          })),
  };
}

/**
 * Returns the cached/live `TmdbTrendingSnapshot` using SWR memory + disk caching
 * (6h fresh TTL, 7-day outage fallback). Never throws or blocks homepage renders.
 */
export async function getTmdbTrendingSnapshot(
  options: { forceRefresh?: boolean; coldTimeoutMs?: number } = {},
): Promise<TmdbTrendingSnapshot | null> {
  const state = getMemoryState();
  const now = Date.now();
  const inFailureBackoff =
    state.lastFailureAt > 0 && now - state.lastFailureAt < TMDB_TRENDING_FAILURE_BACKOFF_MS;

  if (!options.forceRefresh && state.snapshot && now - state.loadedAt < TMDB_TRENDING_FRESH_TTL_MS) {
    return state.snapshot;
  }

  if (!options.forceRefresh) {
    const disk = await readPublicSnapshotWithAge(
      TMDB_TRENDING_SNAPSHOT_KEY,
      isValidTmdbTrendingSnapshot,
      TMDB_TRENDING_DISK_MAX_AGE_MS,
      { reviveDates: false },
    ).catch(() => null);

    if (disk) {
      state.snapshot = disk.data;
      state.loadedAt = now - disk.ageMs;
      if (disk.ageMs >= TMDB_TRENDING_FRESH_TTL_MS && !inFailureBackoff) {
        void refreshTmdbTrendingSnapshot().catch(() => undefined);
      }
      return disk.data;
    }
  }

  if (!process.env.TMDB_ACCESS_TOKEN?.trim() || (inFailureBackoff && !options.forceRefresh)) {
    return state.snapshot;
  }

  const timeoutMs = options.coldTimeoutMs ?? 3_500;
  let timer: NodeJS.Timeout | undefined;
  const fresh = await Promise.race([
    refreshTmdbTrendingSnapshot().then((r) => r.snapshot),
    new Promise<TmdbTrendingSnapshot | null>((resolve) => {
      timer = setTimeout(() => resolve(state.snapshot), timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });

  return fresh;
}

/**
 * Non-blocking read of the last trending snapshot timestamp (0 network / 0 DB queries).
 * Used to keep sitemap `<lastmod>` and homepage `dateModified` fresh when trending rotates.
 */
export async function readCachedTmdbTrendingFetchedAt(): Promise<Date | null> {
  const state = getMemoryState();
  if (state.snapshot?.fetchedAt) {
    const parsed = new Date(state.snapshot.fetchedAt);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  const disk = await readPublicSnapshotWithAge(
    TMDB_TRENDING_SNAPSHOT_KEY,
    isValidTmdbTrendingSnapshot,
    TMDB_TRENDING_DISK_MAX_AGE_MS,
    { reviveDates: false },
  ).catch(() => null);
  if (!disk?.data.fetchedAt) return null;
  state.snapshot = disk.data;
  state.loadedAt = Date.now() - disk.ageMs;
  const parsed = new Date(disk.data.fetchedAt);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

/**
 * Returns the current TMDB Trending rank map (`tmdbId -> 1-based rank`) using
 * SWR memory + disk snapshot caching (6h fresh TTL, 7-day outage fallback).
 */
export async function getTmdbTrendingRankMap(
  options: { forceRefresh?: boolean; coldTimeoutMs?: number; window?: 'combined' | 'day' | 'week' } = {},
): Promise<Map<number, number>> {
  const snapshot = await getTmdbTrendingSnapshot(options);
  return buildTmdbTrendingRankMap(snapshot, options.window ?? 'combined');
}

/**
 * Refreshes the TMDB trending + popular + now-playing feeds (4 HTTP calls/day max),
 * batch-updates `popularity`, `voteCount`, and `voteAverage` on matching local movies,
 * gently decays frozen high-popularity scores older than 30 days (at most 1x/UTC day),
 * queues missing trending TMDB movies, and returns changed `/movie/{slug}` paths for
 * ISR revalidation and IndexNow submission.
 */
export async function syncTmdbTrendingWithDatabase(
  db: DbClient = prisma,
  options: { forceRefresh?: boolean } = {},
): Promise<TmdbTrendingSyncResult> {
  const state = getMemoryState();
  const nowMs = Date.now();
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);

  // Dedupe repeated manual sync clicks within 30 minutes so we never waste TMDB calls
  let snapshot: TmdbTrendingSnapshot | null = null;
  let catalogMetrics: RawCatalogMetric[] = [];
  let reusedFreshSnapshot = false;

  if (
    !options.forceRefresh &&
    state.snapshot &&
    state.snapshot.items.length > 0 &&
    state.lastDbSyncAt > 0 &&
    nowMs - state.lastDbSyncAt < TMDB_TRENDING_SYNC_COOLDOWN_MS
  ) {
    snapshot = state.snapshot;
    reusedFreshSnapshot = true;
    catalogMetrics = snapshot.items.map((item) => ({
      tmdbId: item.tmdbId,
      popularity: item.popularity,
      voteCount: item.voteCount,
      voteAverage: item.voteAverage,
    }));
  } else {
    // Load persisted snapshot first so `lastDecayUtcDate` survives restarts
    if (!state.snapshot) {
      const disk = await readPublicSnapshotWithAge(
        TMDB_TRENDING_SNAPSHOT_KEY,
        isValidTmdbTrendingSnapshot,
        TMDB_TRENDING_DISK_MAX_AGE_MS,
        { reviveDates: false },
      ).catch(() => null);
      if (disk) {
        state.snapshot = disk.data;
        state.loadedAt = nowMs - disk.ageMs;
      }
    }
    const refreshed = await refreshTmdbTrendingSnapshot({ includeCatalogFeeds: true });
    snapshot = refreshed.snapshot;
    catalogMetrics = refreshed.catalogMetrics;
  }

  if (!snapshot || snapshot.items.length === 0) {
    return {
      total: 0,
      updated: 0,
      queued: 0,
      decayed: 0,
      updatedPaths: [],
      fetchedAt: null,
      reusedFreshSnapshot,
    };
  }

  const allMetricTmdbIds = [...new Set(catalogMetrics.map((m) => m.tmdbId))];
  const trendingTmdbIds = snapshot.items.map((item) => item.tmdbId);
  const existing = await db.movie.findMany({
    where: { tmdbId: { in: allMetricTmdbIds } },
    select: { tmdbId: true, deletedAt: true },
  });
  const existingSet = new Set(
    existing
      .map((row) => row.tmdbId)
      .filter((id): id is number => typeof id === 'number'),
  );

  const toUpdate = catalogMetrics.filter((item) => existingSet.has(item.tmdbId));
  let updated = 0;
  let updatedPaths: string[] = [];

  if (toUpdate.length > 0 && '$queryRaw' in db && typeof db.$queryRaw === 'function') {
    const payload = JSON.stringify(toUpdate);
    const rows = await db.$queryRaw<Array<{ slug: string; changed: boolean }>>(Prisma.sql`
      WITH target AS (
        SELECT
          m."id",
          m."slug",
          m."status",
          m."importQualityStatus",
          COALESCE(m."popularity", 0) AS "oldPopularity",
          COALESCE(m."voteCount", 0) AS "oldVoteCount",
          src."popularity" AS "newPopularity",
          src."voteCount" AS "newVoteCount",
          src."voteAverage" AS "newVoteAverage",
          (
            ABS(COALESCE(m."popularity", 0) - src."popularity") >= 1.5
            OR GREATEST(COALESCE(m."voteCount", 0), src."voteCount") > COALESCE(m."voteCount", 0)
          ) AS "hasChange"
        FROM "movies" m
        JOIN jsonb_to_recordset(${payload}::jsonb)
          AS src("tmdbId" int, "popularity" double precision, "voteCount" int, "voteAverage" double precision)
          ON m."tmdbId" = src."tmdbId"
        WHERE m."deletedAt" IS NULL
      )
      UPDATE "movies" m
      SET
        "popularity" = t."newPopularity",
        "voteCount" = GREATEST(t."oldVoteCount", t."newVoteCount"),
        "voteAverage" = CASE WHEN t."newVoteCount" > 0 AND t."newVoteAverage" > 0 THEN t."newVoteAverage" ELSE m."voteAverage" END,
        "tmdbSyncedAt" = NOW(),
        "updatedAt" = CASE WHEN t."hasChange" THEN NOW() ELSE m."updatedAt" END
      FROM target t
      WHERE m."id" = t."id"
      RETURNING
        t."slug" AS "slug",
        (t."status" = 'PUBLISHED' AND t."importQualityStatus" = 'READY' AND t."hasChange") AS "changed"
    `);
    updated = rows.length;
    updatedPaths = rows
      .filter((row) => row.changed && row.slug)
      .map((row) => moviePath(row.slug));
  } else if (toUpdate.length > 0 && '$executeRaw' in db && typeof db.$executeRaw === 'function') {
    const payload = JSON.stringify(toUpdate);
    updated = await db.$executeRaw(Prisma.sql`
      UPDATE "movies" m
      SET
        "popularity" = src."popularity",
        "voteCount" = GREATEST(COALESCE(m."voteCount", 0), src."voteCount"),
        "voteAverage" = CASE WHEN src."voteCount" > 0 AND src."voteAverage" > 0 THEN src."voteAverage" ELSE m."voteAverage" END,
        "tmdbSyncedAt" = NOW()
      FROM jsonb_to_recordset(${payload}::jsonb)
        AS src("tmdbId" int, "popularity" double precision, "voteCount" int, "voteAverage" double precision)
      WHERE m."tmdbId" = src."tmdbId"
        AND m."deletedAt" IS NULL
    `);
  }

  // Gentle daily popularity decay (at most 1x per UTC day, 0 TMDB calls, <20ms indexed scan):
  // Prevents stale high-popularity movies from months ago from staying frozen above current releases
  // on `/popular/most-popular` without touching `updatedAt` (zero false sitemap churn).
  let decayed = 0;
  if (
    snapshot.lastDecayUtcDate !== todayUtc &&
    '$executeRaw' in db &&
    typeof db.$executeRaw === 'function'
  ) {
    const protectedIds = [...new Set([...allMetricTmdbIds, ...(snapshot.popularTmdbIds || []), ...(snapshot.nowPlayingTmdbIds || [])])];
    try {
      decayed = await db.$executeRaw(Prisma.sql`
        UPDATE "movies" m
        SET "popularity" = GREATEST(
          LEAST(40.0, LN(1 + GREATEST(0, COALESCE(m."voteCount", 0))) * 5.0),
          ROUND((m."popularity" * 0.96)::numeric, 4)::double precision
        )
        WHERE m."id" IN (
          SELECT "id"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "popularity" > 40
            AND COALESCE("tmdbSyncedAt", "updatedAt") < NOW() - INTERVAL '30 days'
            AND ("tmdbId" IS NULL OR NOT ("tmdbId" = ANY(${protectedIds}::int[])))
          ORDER BY "popularity" DESC
          LIMIT 500
        )
      `);
      snapshot.lastDecayUtcDate = todayUtc;
      state.snapshot = snapshot;
      await writePublicSnapshot(TMDB_TRENDING_SNAPSHOT_KEY, snapshot).catch(() => undefined);
    } catch (decayErr) {
      logger.warn({ err: decayErr }, '[tmdb-trending] Gentle popularity decay skipped (non-fatal)');
    }
  }

  // Queue any missing TMDB trending movies for automatic import
  const missingIds = trendingTmdbIds.filter((tmdbId) => !existingSet.has(tmdbId));
  let queued = 0;
  if (missingIds.length > 0) {
    const created = await db.importJob.createMany({
      data: missingIds.map((tmdbId) => ({
        tmdbId,
        entityType: 'Movie',
        status: ImportJobStatus.PENDING,
      })),
      skipDuplicates: true,
    });
    queued = created.count;
  }

  state.lastDbSyncAt = Date.now();

  return {
    total: snapshot.items.length,
    updated,
    queued,
    decayed,
    updatedPaths,
    fetchedAt: snapshot.fetchedAt,
    reusedFreshSnapshot,
  };
}
