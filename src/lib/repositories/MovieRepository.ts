import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { DbClient } from './base.types';
import { catalogStatsQuery } from '../catalog-stats-query';
import {
  MOVIES_LIKE_DISPLAY_LIMIT,
  MOVIES_LIKE_MIN_RECOMMENDATIONS,
} from '../movies-like';
import {
  getSitemapMaxMoviesLike,
  getSitemapMoviesLikeMinVotes,
} from '../seo-indexability';
import {
  TIER1_COUNTRY_CODES,
  TIER1_STREAMING_TERRITORY_CODES,
  TIER1_TERRITORY_MV_PROVIDER_TMDB_IDS,
} from '../tier1-geo';
import { isTransientDatabaseError } from '../database-errors';
import {
  isDatabaseCircuitOpen,
  markCurrentRequestTransientOverload,
  markTransientOverloadIfDatabaseError,
} from '../db-circuit-breaker';
import { logger } from '../logger';

export { markTransientOverloadIfDatabaseError };

const TIER1_STREAMING_TERRITORY_CODE_SET = new Set<string>(TIER1_STREAMING_TERRITORY_CODES);

export interface CatalogFilters {
  search?: string;
  status?: import('@prisma/client').MovieStatus;
  genreSlug?: string;
  genreIds?: string[];
  collectionSlug?: string;
  tagSlug?: string;
  providerTmdbIds?: number[];
  providerCountryCode?: string;
  companyTmdbIds?: number[];
  keywordTmdbIds?: number[];
  excludeId?: string;
  countryCodes?: string[];
  languageCodes?: string[];
  releaseYear?: number;
  releaseYearFrom?: number;
  releaseYearTo?: number;
  releaseDateGte?: Date;
  releaseDateLt?: Date;
  releaseDateLte?: Date;
  latestReleasesOnly?: boolean;
  upcomingOnly?: boolean;
  minimumVotes?: number;
  minRuntimeMinutes?: number;
  maxRuntimeMinutes?: number;
  mpaaRatings?: string[];
  minRevenue?: number;
}

export const PUBLIC_MOVIE_CARD_SELECT = {
  id: true,
  tmdbId: true,
  title: true,
  slug: true,
  posterUrl: true,
  releaseDate: true,
  runtimeMinutes: true,
  mpaaRating: true,
  voteAverage: true,
  youtubeTrailerId: true,
} satisfies Prisma.MovieSelect;

export type PublicMovieCardRecord = Prisma.MovieGetPayload<{
  select: typeof PUBLIC_MOVIE_CARD_SELECT;
}>;

const SEARCH_STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'to', 'for', 'and', 'or', 'on', 'at', 'by', 'with', 'as', 'is',
]);

export function extractSearchTerms(rawSearch: string): string[] {
  const allTerms = rawSearch.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const significant = allTerms.filter(
    (term) => term.length >= 2 && !SEARCH_STOP_WORDS.has(term.toLowerCase()),
  );
  return significant.length > 0 ? significant : allTerms;
}

function buildCatalogWhere(params: CatalogFilters): Prisma.MovieWhereInput {
  const where: Prisma.MovieWhereInput = { deletedAt: null };
  const andFilters: Prisma.MovieWhereInput[] = [];

  if (params.search) {
    const terms = extractSearchTerms(params.search);
    for (const term of terms) {
      // For 1-2 character terms (e.g. "F1", "IT", "Up", "65"), ILIKE '%IT%' has
      // zero 3-char trigrams and would scan the entire table. Using startsWith
      // ('IT%') + word-boundary ('% IT%') provides 3-char padded trigrams ('  i', ' it')
      // so PostgreSQL uses the pg_trgm GIN index in <5ms.
      if (term.length < 3) {
        andFilters.push({
          OR: [
            { title: { startsWith: term, mode: 'insensitive' as const } },
            { title: { contains: ` ${term}`, mode: 'insensitive' as const } },
            { originalTitle: { startsWith: term, mode: 'insensitive' as const } },
            { originalTitle: { contains: ` ${term}`, mode: 'insensitive' as const } },
          ],
        });
      } else {
        andFilters.push({
          OR: [
            { title: { contains: term, mode: 'insensitive' as const } },
            { originalTitle: { contains: term, mode: 'insensitive' as const } },
          ],
        });
      }
    }
  }
  if (params.status) where.status = params.status;
  if (params.excludeId) where.id = { not: params.excludeId };
  if (params.genreIds?.length) where.genres = { some: { genreId: { in: params.genreIds } } };
  else if (params.genreSlug) where.genres = { some: { genre: { slug: params.genreSlug } } };
  if (params.collectionSlug) where.collections = { some: { collection: { slug: params.collectionSlug } } };
  if (params.tagSlug) where.tags = { some: { tag: { slug: params.tagSlug } } };
  if (params.providerTmdbIds?.length) {
    where.watchProviderLinks = {
      some: {
        provider: { tmdbId: { in: params.providerTmdbIds } },
        ...(params.providerCountryCode ? { countryCode: params.providerCountryCode } : {}),
      },
    };
  }
  if (params.companyTmdbIds?.length) {
    where.companies = {
      some: { company: { tmdbId: { in: params.companyTmdbIds } } },
    };
  }
  if (params.keywordTmdbIds?.length) {
    where.keywords = {
      some: { keyword: { tmdbId: { in: params.keywordTmdbIds } } },
    };
  }

  const originFilters: Prisma.MovieWhereInput[] = [];
  if (params.countryCodes?.length) originFilters.push({ countries: { some: { country: { isoCode: { in: params.countryCodes } } } } });
  if (params.languageCodes?.length) originFilters.push({ languages: { some: { language: { isoCode: { in: params.languageCodes } } } } });
  if (originFilters.length) andFilters.push({ OR: originFilters });
  if (params.releaseYear) andFilters.push({ releaseDate: { gte: new Date(Date.UTC(params.releaseYear, 0, 1)), lt: new Date(Date.UTC(params.releaseYear + 1, 0, 1)) } });
  if (params.releaseYearFrom !== undefined) andFilters.push({ releaseDate: { gte: new Date(Date.UTC(params.releaseYearFrom, 0, 1)) } });
  if (params.releaseYearTo !== undefined) andFilters.push({ releaseDate: { lt: new Date(Date.UTC(params.releaseYearTo + 1, 0, 1)) } });
  if (params.releaseDateGte) andFilters.push({ releaseDate: { gte: params.releaseDateGte } });
  if (params.releaseDateLt) andFilters.push({ releaseDate: { lt: params.releaseDateLt } });
  if (params.upcomingOnly) andFilters.push({ releaseDate: { not: null, gt: new Date() } });
  else if (params.latestReleasesOnly) andFilters.push({ releaseDate: { not: null, lte: new Date() } });
  else if (params.releaseDateLte) andFilters.push({ releaseDate: { not: null, lte: params.releaseDateLte } });
  if (params.minimumVotes) andFilters.push({ voteAverage: { not: null }, voteCount: { gte: params.minimumVotes } });
  if (params.minRuntimeMinutes !== undefined || params.maxRuntimeMinutes !== undefined) {
    andFilters.push({
      runtimeMinutes: {
        ...(params.minRuntimeMinutes !== undefined ? { gte: params.minRuntimeMinutes } : {}),
        ...(params.maxRuntimeMinutes !== undefined ? { lte: params.maxRuntimeMinutes } : {}),
      },
    });
  }
  if (params.mpaaRatings?.length) {
    andFilters.push({ mpaaRating: { in: params.mpaaRatings } });
  }
  if (params.minRevenue !== undefined) {
    andFilters.push({ revenue: { gte: BigInt(Math.floor(params.minRevenue)) } });
  }
  if (andFilters.length) where.AND = andFilters;
  return where;
}

export const MAX_CONCURRENT_CATALOG_QUERIES = 2;
export const MAX_CATALOG_QUEUE_DEPTH = 48;
export const MAX_CONCURRENT_FAST_CATALOG_QUERIES = 4;
export const MAX_FAST_CATALOG_QUEUE_DEPTH = 80;
const MAX_CATALOG_QUEUE_WAIT_MS = 15_000;
const CATALOG_SEMAPHORE_KEY = '__movieflixCatalogQuerySemaphore';
const FAST_CATALOG_SEMAPHORE_KEY = '__movieflixFastCatalogQuerySemaphore';
const PROVIDER_MV_REFRESH_KEY = '__movieflixProviderMvRefreshPromise';

export type CatalogQueryLane = 'heavy' | 'fast';

interface CatalogQuerySemaphore {
  active: number;
  queue: Array<() => void>;
}

function getCatalogQuerySemaphore(lane: CatalogQueryLane = 'heavy'): CatalogQuerySemaphore {
  const key = lane === 'fast' ? FAST_CATALOG_SEMAPHORE_KEY : CATALOG_SEMAPHORE_KEY;
  const g = globalThis as typeof globalThis & {
    [CATALOG_SEMAPHORE_KEY]?: CatalogQuerySemaphore;
    [FAST_CATALOG_SEMAPHORE_KEY]?: CatalogQuerySemaphore;
  };
  if (!g[key]) {
    g[key] = { active: 0, queue: [] };
  }
  return g[key]!;
}

/**
 * Limits simultaneous catalog/aggregate PostgreSQL queries across all server
 * route bundles (via `globalThis`) using two isolated lanes:
 * - `'fast'` (6 slots, queue 80): user-facing paginated card & Tonight queries.
 *   Never blocked behind slow background sitemaps or site-wide aggregations.
 * - `'heavy'` (3 slots, queue 48): sitemaps, stats, facet & group aggregations.
 */
export async function runBoundedCatalogQuery<T>(
  fn: () => Promise<T>,
  lane: CatalogQueryLane = 'heavy',
): Promise<T> {
  const sem = getCatalogQuerySemaphore(lane);
  const maxConcurrent = lane === 'fast' ? MAX_CONCURRENT_FAST_CATALOG_QUERIES : MAX_CONCURRENT_CATALOG_QUERIES;
  const maxQueueDepth = lane === 'fast' ? MAX_FAST_CATALOG_QUEUE_DEPTH : MAX_CATALOG_QUEUE_DEPTH;

  while (sem.active >= maxConcurrent) {
    if (sem.queue.length >= maxQueueDepth) {
      markCurrentRequestTransientOverload();
      const err = new Error('Catalog query wait queue is full');
      (err as Error & { code?: string }).code = '53300';
      throw err;
    }
    await new Promise<void>((resolve, reject) => {
      const onGrant = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        const idx = sem.queue.indexOf(onGrant);
        if (idx >= 0) sem.queue.splice(idx, 1);
        markCurrentRequestTransientOverload();
        const err = new Error('Timed out waiting in catalog query wait queue');
        (err as Error & { code?: string }).code = '57014';
        reject(err);
      }, MAX_CATALOG_QUEUE_WAIT_MS);
      if (typeof timer.unref === 'function') timer.unref();
      sem.queue.push(onGrant);
    });
  }
  sem.active += 1;
  try {
    return await fn();
  } catch (err) {
    markTransientOverloadIfDatabaseError(err);
    throw err;
  } finally {
    sem.active = Math.max(0, sem.active - 1);
    const next = sem.queue.shift();
    if (next) next();
  }
}

export async function runFastCatalogQuery<T>(fn: () => Promise<T>): Promise<T> {
  return runBoundedCatalogQuery(fn, 'fast');
}

export async function runReadOnlyCatalogTransaction<T>(
  db: DbClient,
  fn: (runner: DbClient) => Promise<T>,
  options: { timeoutSec?: number; workMemMb?: number; lane?: CatalogQueryLane } = {},
): Promise<T> {
  const timeoutSec = Math.max(10, Math.min(180, Math.floor(options.timeoutSec ?? 45)));
  const workMemMb = Math.max(8, Math.min(32, Math.floor(options.workMemMb ?? 16)));
  const lane: CatalogQueryLane = options.lane ?? 'heavy';
  return runBoundedCatalogQuery(async () => {
    if ('$transaction' in db && typeof db.$transaction === 'function') {
      return db.$transaction(
        async (tx: Prisma.TransactionClient) => {
          await tx.$queryRaw(Prisma.sql`
            SELECT
              set_config('statement_timeout', ${`${timeoutSec}s`}, true),
              set_config('work_mem', ${`${workMemMb}MB`}, true),
              set_config('jit', 'off', true)
          `);
          return fn(tx);
        },
        { maxWait: 22_000, timeout: (timeoutSec + 15) * 1000 },
      );
    }
    return fn(db);
  }, lane);
}

type SortColumnName =
  | 'id'
  | 'releaseDate'
  | 'popularity'
  | 'voteAverage'
  | 'voteCount'
  | 'revenue'
  | 'createdAt'
  | 'title';

function buildFastPublicCardOrderBy(
  orderBy?: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[],
): {
  directInner: Prisma.Sql;
  cteInner: Prisma.Sql;
  outer: Prisma.Sql;
  columns: SortColumnName[];
} | null {
  const list = orderBy
    ? Array.isArray(orderBy)
      ? orderBy
      : [orderBy]
    : [
        { releaseDate: { sort: 'desc' as const, nulls: 'last' as const } },
        { popularity: 'desc' as const },
        { createdAt: 'desc' as const },
        { id: 'asc' as const },
      ];

  const directInnerParts: Prisma.Sql[] = [];
  const cteInnerParts: Prisma.Sql[] = [];
  const outerParts: Prisma.Sql[] = [];
  const colSet = new Set<SortColumnName>(['id']);

  const columnMeta: Record<
    SortColumnName,
    { m: Prisma.Sql; mi: Prisma.Sql; p: Prisma.Sql; nullable: boolean }
  > = {
    id: { m: Prisma.sql`m."id"`, mi: Prisma.sql`mi."id"`, p: Prisma.sql`page_ids."id"`, nullable: false },
    releaseDate: {
      m: Prisma.sql`m."releaseDate"`,
      mi: Prisma.sql`mi."releaseDate"`,
      p: Prisma.sql`page_ids."releaseDate"`,
      nullable: true,
    },
    popularity: {
      m: Prisma.sql`m."popularity"`,
      mi: Prisma.sql`mi."popularity"`,
      p: Prisma.sql`page_ids."popularity"`,
      nullable: true,
    },
    voteAverage: {
      m: Prisma.sql`m."voteAverage"`,
      mi: Prisma.sql`mi."voteAverage"`,
      p: Prisma.sql`page_ids."voteAverage"`,
      nullable: true,
    },
    voteCount: {
      m: Prisma.sql`m."voteCount"`,
      mi: Prisma.sql`mi."voteCount"`,
      p: Prisma.sql`page_ids."voteCount"`,
      nullable: true,
    },
    revenue: {
      m: Prisma.sql`m."revenue"`,
      mi: Prisma.sql`mi."revenue"`,
      p: Prisma.sql`page_ids."revenue"`,
      nullable: true,
    },
    createdAt: {
      m: Prisma.sql`m."createdAt"`,
      mi: Prisma.sql`mi."createdAt"`,
      p: Prisma.sql`page_ids."createdAt"`,
      nullable: false,
    },
    title: {
      m: Prisma.sql`m."title"`,
      mi: Prisma.sql`mi."title"`,
      p: Prisma.sql`page_ids."title"`,
      nullable: false,
    },
  };

  for (const item of list) {
    const entries = Object.entries(item);
    if (entries.length !== 1) return null;
    const [field, rawDir] = entries[0];
    if (!(field in columnMeta)) return null;
    const colKey = field as SortColumnName;

    let dir: 'asc' | 'desc' | null = null;
    let nulls: 'first' | 'last' | null = null;
    if (rawDir === 'asc' || rawDir === 'desc') {
      dir = rawDir;
    } else if (rawDir && typeof rawDir === 'object' && 'sort' in rawDir) {
      const sortObj = rawDir as { sort?: unknown; nulls?: unknown };
      if (sortObj.sort === 'asc' || sortObj.sort === 'desc') dir = sortObj.sort;
      if (sortObj.nulls === 'first' || sortObj.nulls === 'last') nulls = sortObj.nulls;
    }
    if (!dir) return null;

    colSet.add(colKey);
    const meta = columnMeta[colKey];
    const formatCol = (col: Prisma.Sql) => {
      if (!meta.nullable || !nulls) {
        return dir === 'desc' ? Prisma.sql`${col} DESC` : Prisma.sql`${col} ASC`;
      }
      if (dir === 'desc') {
        return nulls === 'first' ? Prisma.sql`${col} DESC NULLS FIRST` : Prisma.sql`${col} DESC NULLS LAST`;
      }
      return nulls === 'first' ? Prisma.sql`${col} ASC NULLS FIRST` : Prisma.sql`${col} ASC NULLS LAST`;
    };

    directInnerParts.push(formatCol(meta.m));
    cteInnerParts.push(formatCol(meta.mi));
    outerParts.push(formatCol(meta.p));
  }

  if (!directInnerParts.length) return null;
  return {
    directInner: Prisma.join(directInnerParts, ', '),
    cteInner: Prisma.join(cteInnerParts, ', '),
    outer: Prisma.join(outerParts, ', '),
    columns: Array.from(colSet),
  };
}

const SORT_COLUMN_SQL: Record<SortColumnName, { m: Prisma.Sql; mi: Prisma.Sql }> = {
  id: { m: Prisma.sql`m."id"`, mi: Prisma.sql`mi."id"` },
  releaseDate: { m: Prisma.sql`m."releaseDate"`, mi: Prisma.sql`mi."releaseDate"` },
  popularity: { m: Prisma.sql`m."popularity"`, mi: Prisma.sql`mi."popularity"` },
  voteAverage: { m: Prisma.sql`m."voteAverage"`, mi: Prisma.sql`mi."voteAverage"` },
  voteCount: { m: Prisma.sql`m."voteCount"`, mi: Prisma.sql`mi."voteCount"` },
  revenue: { m: Prisma.sql`m."revenue"`, mi: Prisma.sql`mi."revenue"` },
  createdAt: { m: Prisma.sql`m."createdAt"`, mi: Prisma.sql`mi."createdAt"` },
  title: { m: Prisma.sql`m."title"`, mi: Prisma.sql`mi."title"` },
};

export const PUBLIC_SEARCH_TOTAL_CAP = 2400;

function mapSqlCardRows(
  cards: Array<Omit<PublicMovieCardRecord, 'releaseDate'> & { releaseDate: string | null }> | null | undefined,
): PublicMovieCardRecord[] {
  return (cards || []).map((card) => ({
    ...card,
    releaseDate: card.releaseDate
      ? new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(card.releaseDate) ? card.releaseDate : `${card.releaseDate}Z`)
      : null,
  }));
}

export class MovieRepository {
  /**
   * Refreshes the compact PUBLISHED-only streaming Materialized Views concurrently
   * (zero read locks) via the owner-owned SECURITY DEFINER helper.
   * Coalesces overlapping calls into a single in-flight execution.
   */
  static async refreshPublicProviderViews(db: DbClient = prisma): Promise<boolean> {
    if (!('$executeRaw' in db) || typeof db.$executeRaw !== 'function') {
      return false;
    }
    if (isDatabaseCircuitOpen()) {
      return false;
    }
    const g = globalThis as typeof globalThis & {
      [PROVIDER_MV_REFRESH_KEY]?: Promise<boolean> | null;
    };
    if (g[PROVIDER_MV_REFRESH_KEY]) {
      return g[PROVIDER_MV_REFRESH_KEY]!;
    }
    const task = (async () => {
      const okGlobal = await runReadOnlyCatalogTransaction(
        db,
        async (runner) => {
          // Use $executeRaw (not $queryRaw): the SECURITY DEFINER helper RETURNS void,
          // which Prisma 7's pg driver adapter cannot deserialize via $queryRaw.
          await runner.$executeRaw(Prisma.sql`SELECT "public"."refresh_public_provider_movies"()`);
          return true;
        },
        { timeoutSec: 180, workMemMb: 24, lane: 'heavy' },
      ).catch((err) => {
        logger.warn({ err, view: 'public_provider_movies' }, '[MovieRepository] Failed to refresh streaming materialized view');
        return false;
      });
      const okTerritory = await runReadOnlyCatalogTransaction(
        db,
        async (runner) => {
          await runner.$executeRaw(Prisma.sql`SELECT "public"."refresh_public_provider_territory_movies"()`);
          return true;
        },
        { timeoutSec: 180, workMemMb: 24, lane: 'heavy' },
      ).catch((err) => {
        logger.warn({ err, view: 'public_provider_territory_movies' }, '[MovieRepository] Failed to refresh streaming materialized view');
        return false;
      });
      return okGlobal && okTerritory;
    })().finally(() => {
      if (g[PROVIDER_MV_REFRESH_KEY] === task) {
        g[PROVIDER_MV_REFRESH_KEY] = null;
      }
    });
    g[PROVIDER_MV_REFRESH_KEY] = task;
    return task;
  }

  static async getPopularHubCounts(now = new Date(), db: DbClient = prisma) {
    // The hub only displays counts. Do not fetch full movie relations or run
    // Bayesian ranking just to count rankings on a small connection pool.
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<
          Array<{
            mostPopular: number;
            topRated: number;
            latestReleases: number;
            highestGrossing: number;
          }>
        >(Prisma.sql`
          SELECT COUNT(*)::int AS "mostPopular",
            COUNT(*) FILTER (WHERE "voteAverage" IS NOT NULL AND "voteCount" >= 50)::int AS "topRated",
            COUNT(*) FILTER (WHERE "releaseDate" <= ${now})::int AS "latestReleases",
            COUNT(*) FILTER (WHERE "revenue" >= 1)::int AS "highestGrossing"
          FROM "public"."movies"
          WHERE "status" = 'PUBLISHED' AND "deletedAt" IS NULL
        `),
      30,
    );
    return rows[0] || { mostPopular: 0, topRated: 0, latestReleases: 0, highestGrossing: 0 };
  }

  static async getHubVisualDataPool(
    options: {
      providerTmdbIds: number[];
      companyTmdbIds: number[];
      keywordTmdbIds?: number[];
      countryCodes?: string[];
    },
    db: DbClient = prisma,
  ) {
    const uniqueProviderIds = [...new Set(options.providerTmdbIds)].filter((n) => Number.isInteger(n) && n > 0);
    const uniqueCompanyIds = [...new Set(options.companyTmdbIds)].filter((n) => Number.isInteger(n) && n > 0);
    const uniqueKeywordIds = [...new Set(options.keywordTmdbIds || [])].filter((n) => Number.isInteger(n) && n > 0);
    const uniqueCountryCodes = [...new Set((options.countryCodes || []).map((c) => c.trim().toUpperCase()))].filter(
      (c) => /^[A-Z]{2}$/.test(c),
    );

    return this.runReadOnlyAggregateQuery(
      db,
      async (runner) => {
        const now = new Date();
        const maxVisualYear = now.getUTCFullYear() + 1;
        // 1. Lightweight indexed union (~550 top published movies with HD backdrops across all eras & charts)
        const baseMovies = await runner.$queryRaw<
          Array<{
            id: string;
            title: string;
            backdropUrl: string;
            posterUrl: string | null;
            releaseYear: number | null;
            runtimeMinutes: number | null;
            popularity: number;
            voteAverage: number;
            voteCount: number;
            revenue: string;
            released: boolean;
          }>
        >(Prisma.sql`
          WITH candidate_ids AS (
            (
              SELECT "id" FROM "public"."movies"
              WHERE "status" = 'PUBLISHED' AND "deletedAt" IS NULL
                AND "popularity" IS NOT NULL AND "backdropUrl" IS NOT NULL
              ORDER BY "popularity" DESC, "releaseDate" DESC, "id" ASC
              LIMIT 500
            )
            UNION
            (
              SELECT "id" FROM "public"."movies"
              WHERE "status" = 'PUBLISHED' AND "deletedAt" IS NULL
                AND "revenue" IS NOT NULL AND "revenue" >= 1 AND "backdropUrl" IS NOT NULL
              ORDER BY "revenue" DESC, "popularity" DESC, "id" ASC
              LIMIT 24
            )
            UNION
            (
              SELECT "id" FROM "public"."movies"
              WHERE "status" = 'PUBLISHED' AND "deletedAt" IS NULL AND "backdropUrl" IS NOT NULL
                AND "voteAverage" IS NOT NULL AND "voteCount" >= 50
              ORDER BY "voteAverage" DESC NULLS LAST, "voteCount" DESC NULLS LAST, "id" ASC
              LIMIT 24
            )
            UNION
            (
              SELECT "id" FROM "public"."movies"
              WHERE "status" = 'PUBLISHED' AND "deletedAt" IS NULL AND "backdropUrl" IS NOT NULL
                AND "releaseDate" IS NOT NULL AND "releaseDate" <= ${now}
              ORDER BY "releaseDate" DESC, "popularity" DESC, "id" ASC
              LIMIT 24
            )
            UNION
            (
              SELECT picked."id"
              FROM generate_series(${maxVisualYear}::int, 2010, -1) AS yrs(y)
              CROSS JOIN LATERAL (
                SELECT m2."id"
                FROM "public"."movies" m2
                WHERE m2."status" = 'PUBLISHED' AND m2."deletedAt" IS NULL
                  AND m2."backdropUrl" IS NOT NULL
                  AND m2."releaseDate" >= make_date(yrs.y, 1, 1)
                  AND m2."releaseDate" < make_date(yrs.y + 1, 1, 1)
                ORDER BY m2."releaseDate" DESC, m2."popularity" DESC, m2."id" ASC
                LIMIT 1
              ) picked
            )
          )
          SELECT
            m."id",
            m."title",
            m."backdropUrl",
            m."posterUrl",
            EXTRACT(YEAR FROM m."releaseDate")::int AS "releaseYear",
            m."runtimeMinutes",
            COALESCE(m."popularity", 0)::double precision AS "popularity",
            COALESCE(m."voteAverage", 0)::double precision AS "voteAverage",
            COALESCE(m."voteCount", 0)::int AS "voteCount",
            COALESCE(m."revenue", 0)::text AS "revenue",
            (m."releaseDate" IS NOT NULL AND m."releaseDate" <= ${now}) AS "released"
          FROM candidate_ids c
          JOIN "public"."movies" m ON m."id" = c."id"
          WHERE m."backdropUrl" IS NOT NULL
          ORDER BY COALESCE(m."popularity", 0) DESC, m."id" ASC
        `);

        const movieIds = baseMovies.map((m) => m.id);
        if (movieIds.length === 0) {
          return {
            movies: [],
            providerLogos: new Map<number, string>(),
            companyLogos: new Map<number, string>(),
          };
        }

        // 2. PK-indexed relation lookups scoped strictly to the ~550 selected IDs (all <10ms)
        const [
          genreRows,
          countryRows,
          languageRows,
          companyRows,
          keywordRows,
          providerRows,
          providerLogoRows,
          companyLogoRows,
        ] = await Promise.all([
          runner.$queryRaw<Array<{ movieId: string; genreId: string }>>(Prisma.sql`
            SELECT "movieId", "genreId" FROM "public"."movie_genres"
            WHERE "movieId" IN (${Prisma.join(movieIds)})
          `),
          runner.$queryRaw<Array<{ movieId: string; isoCode: string }>>(Prisma.sql`
            SELECT mc."movieId", c."isoCode"
            FROM "public"."movie_countries" mc
            JOIN "public"."countries" c ON c."id" = mc."countryId"
            WHERE mc."movieId" IN (${Prisma.join(movieIds)})
          `),
          runner.$queryRaw<Array<{ movieId: string; isoCode: string }>>(Prisma.sql`
            SELECT ml."movieId", l."isoCode"
            FROM "public"."movie_languages" ml
            JOIN "public"."languages" l ON l."id" = ml."languageId"
            WHERE ml."movieId" IN (${Prisma.join(movieIds)})
          `),
          runner.$queryRaw<Array<{ movieId: string; tmdbId: number }>>(Prisma.sql`
            SELECT mc."movieId", pc."tmdbId"
            FROM "public"."movie_companies" mc
            JOIN "public"."production_companies" pc ON pc."id" = mc."companyId"
            WHERE mc."movieId" IN (${Prisma.join(movieIds)}) AND pc."tmdbId" IS NOT NULL
          `),
          runner.$queryRaw<Array<{ movieId: string; tmdbId: number }>>(Prisma.sql`
            SELECT mk."movieId", k."tmdbId"
            FROM "public"."movie_keywords" mk
            JOIN "public"."keywords" k ON k."id" = mk."keywordId"
            WHERE mk."movieId" IN (${Prisma.join(movieIds)}) AND k."tmdbId" IS NOT NULL
          `),
          runner.$queryRaw<Array<{ movieId: string; tmdbId: number }>>(Prisma.sql`
            SELECT DISTINCT mwpl."movieId", wp."tmdbId"
            FROM "public"."movie_watch_provider_links" mwpl
            JOIN "public"."watch_providers" wp ON wp."id" = mwpl."providerId"
            WHERE mwpl."movieId" IN (${Prisma.join(movieIds)}) AND wp."tmdbId" IS NOT NULL
          `),
          uniqueProviderIds.length > 0
            ? runner.$queryRaw<Array<{ tmdbId: number; logoUrl: string }>>(Prisma.sql`
                SELECT "tmdbId", "logoUrl"
                FROM "public"."watch_providers"
                WHERE "tmdbId" IN (${Prisma.join(uniqueProviderIds)})
                  AND "logoUrl" IS NOT NULL AND BTRIM("logoUrl") <> ''
              `)
            : Promise.resolve([]),
          uniqueCompanyIds.length > 0
            ? runner.$queryRaw<Array<{ tmdbId: number; logoUrl: string }>>(Prisma.sql`
                SELECT "tmdbId", "logoUrl"
                FROM "public"."production_companies"
                WHERE "tmdbId" IN (${Prisma.join(uniqueCompanyIds)})
                  AND "logoUrl" IS NOT NULL AND BTRIM("logoUrl") <> ''
              `)
            : Promise.resolve([]),
        ]);

        const byMovie = new Map(
          baseMovies.map((m) => [
            m.id,
            {
              ...m,
              revenueNum: Number(m.revenue) || 0,
              genreIds: new Set<string>(),
              countryCodes: new Set<string>(),
              languageCodes: new Set<string>(),
              companyTmdbIds: new Set<number>(),
              keywordTmdbIds: new Set<number>(),
              providerTmdbIds: new Set<number>(),
            },
          ]),
        );

        for (const r of genreRows) byMovie.get(r.movieId)?.genreIds.add(r.genreId);
        for (const r of countryRows) byMovie.get(r.movieId)?.countryCodes.add(r.isoCode.toUpperCase());
        for (const r of languageRows) byMovie.get(r.movieId)?.languageCodes.add(r.isoCode.toLowerCase());
        for (const r of companyRows) byMovie.get(r.movieId)?.companyTmdbIds.add(Number(r.tmdbId));
        for (const r of keywordRows) byMovie.get(r.movieId)?.keywordTmdbIds.add(Number(r.tmdbId));
        for (const r of providerRows) byMovie.get(r.movieId)?.providerTmdbIds.add(Number(r.tmdbId));

        // 3. Targeted gap-filler for niche/regional studios, themes, countries, and streaming platforms
        // not represented in the global Top 500 so 100% of active cards display real movie backdrops.
        const coveredCompanies = new Set<number>();
        const coveredKeywords = new Set<number>();
        const coveredCountries = new Set<string>();
        const coveredProviders = new Set<number>();
        for (const m of byMovie.values()) {
          for (const id of m.companyTmdbIds) coveredCompanies.add(id);
          for (const id of m.keywordTmdbIds) coveredKeywords.add(id);
          for (const code of m.countryCodes) coveredCountries.add(code);
          for (const id of m.providerTmdbIds) coveredProviders.add(id);
        }

        const missingCompanyIds = uniqueCompanyIds.filter((id) => !coveredCompanies.has(id));
        const missingKeywordIds = uniqueKeywordIds.filter((id) => !coveredKeywords.has(id));
        const missingCountryCodes = uniqueCountryCodes.filter((code) => !coveredCountries.has(code));
        const missingProviderIds = uniqueProviderIds.filter((id) => !coveredProviders.has(id));

        type GapRow = {
          key: string | number;
          id: string;
          title: string;
          backdropUrl: string | null;
          posterUrl: string | null;
          releaseYear: number | null;
          popularity: number;
        };

        const [gapCompanies, gapKeywords, gapCountries, gapProviders] = await Promise.all([
          missingCompanyIds.length > 0
            ? runner.$queryRaw<GapRow[]>(Prisma.sql`
                SELECT "key", "id", "title", "backdropUrl", "posterUrl", "releaseYear", "popularity"
                FROM (
                  SELECT
                    pc."tmdbId" AS "key",
                    m."id",
                    m."title",
                    m."backdropUrl",
                    m."posterUrl",
                    EXTRACT(YEAR FROM m."releaseDate")::int AS "releaseYear",
                    COALESCE(m."popularity", 0)::double precision AS "popularity",
                    ROW_NUMBER() OVER (
                      PARTITION BY pc."tmdbId"
                      ORDER BY (m."backdropUrl" IS NULL) ASC, COALESCE(m."popularity", 0) DESC, m."id" ASC
                    ) AS rn
                  FROM "public"."production_companies" pc
                  JOIN "public"."movie_companies" mc ON mc."companyId" = pc."id"
                  JOIN "public"."movies" m ON m."id" = mc."movieId"
                  WHERE pc."tmdbId" IN (${Prisma.join(missingCompanyIds)})
                    AND m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
                    AND COALESCE(m."backdropUrl", m."posterUrl") IS NOT NULL
                ) ranked
                WHERE rn <= 2
              `)
            : Promise.resolve([]),
          missingKeywordIds.length > 0
            ? runner.$queryRaw<GapRow[]>(Prisma.sql`
                SELECT DISTINCT ON (k."tmdbId")
                  k."tmdbId" AS "key",
                  m."id",
                  m."title",
                  m."backdropUrl",
                  m."posterUrl",
                  EXTRACT(YEAR FROM m."releaseDate")::int AS "releaseYear",
                  COALESCE(m."popularity", 0)::double precision AS "popularity"
                FROM "public"."keywords" k
                JOIN "public"."movie_keywords" mk ON mk."keywordId" = k."id"
                JOIN "public"."movies" m ON m."id" = mk."movieId"
                WHERE k."tmdbId" IN (${Prisma.join(missingKeywordIds)})
                  AND m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
                  AND COALESCE(m."backdropUrl", m."posterUrl") IS NOT NULL
                ORDER BY k."tmdbId", (m."backdropUrl" IS NULL) ASC, COALESCE(m."popularity", 0) DESC, m."id" ASC
              `)
            : Promise.resolve([]),
          missingCountryCodes.length > 0
            ? runner.$queryRaw<GapRow[]>(Prisma.sql`
                SELECT DISTINCT ON (c."isoCode")
                  c."isoCode" AS "key",
                  m."id",
                  m."title",
                  m."backdropUrl",
                  m."posterUrl",
                  EXTRACT(YEAR FROM m."releaseDate")::int AS "releaseYear",
                  COALESCE(m."popularity", 0)::double precision AS "popularity"
                FROM "public"."countries" c
                JOIN "public"."movie_countries" mc ON mc."countryId" = c."id"
                JOIN "public"."movies" m ON m."id" = mc."movieId"
                WHERE c."isoCode" IN (${Prisma.join(missingCountryCodes)})
                  AND m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
                  AND COALESCE(m."backdropUrl", m."posterUrl") IS NOT NULL
                ORDER BY c."isoCode", (m."backdropUrl" IS NULL) ASC, COALESCE(m."popularity", 0) DESC, m."id" ASC
              `)
            : Promise.resolve([]),
          missingProviderIds.length > 0
            ? runner.$queryRaw<GapRow[]>(Prisma.sql`
                SELECT DISTINCT ON (ppm."providerTmdbId")
                  ppm."providerTmdbId" AS "key",
                  m."id",
                  m."title",
                  m."backdropUrl",
                  m."posterUrl",
                  EXTRACT(YEAR FROM m."releaseDate")::int AS "releaseYear",
                  COALESCE(m."popularity", 0)::double precision AS "popularity"
                FROM "public"."public_provider_movies" ppm
                JOIN "public"."movies" m ON m."id" = ppm."movieId"
                WHERE ppm."providerTmdbId" IN (${Prisma.join(missingProviderIds)})
                  AND COALESCE(m."backdropUrl", m."posterUrl") IS NOT NULL
                ORDER BY ppm."providerTmdbId", (m."backdropUrl" IS NULL) ASC, COALESCE(m."popularity", 0) DESC, m."id" ASC
              `)
            : Promise.resolve([]),
        ]);

        const ensureGapMovie = (row: GapRow) => {
          const imageUrl = row.backdropUrl || row.posterUrl;
          if (!imageUrl) return null;
          let existing = byMovie.get(row.id);
          if (!existing) {
            existing = {
              id: row.id,
              title: row.title,
              backdropUrl: imageUrl,
              posterUrl: row.posterUrl,
              releaseYear: row.releaseYear,
              runtimeMinutes: null,
              popularity: Number(row.popularity) || 0,
              voteAverage: 0,
              voteCount: 0,
              revenue: '0',
              released: true,
              revenueNum: 0,
              genreIds: new Set<string>(),
              countryCodes: new Set<string>(),
              languageCodes: new Set<string>(),
              companyTmdbIds: new Set<number>(),
              keywordTmdbIds: new Set<number>(),
              providerTmdbIds: new Set<number>(),
            };
            byMovie.set(row.id, existing);
          }
          return existing;
        };

        for (const r of gapCompanies) ensureGapMovie(r)?.companyTmdbIds.add(Number(r.key));
        for (const r of gapKeywords) ensureGapMovie(r)?.keywordTmdbIds.add(Number(r.key));
        for (const r of gapCountries) ensureGapMovie(r)?.countryCodes.add(String(r.key).toUpperCase());
        for (const r of gapProviders) ensureGapMovie(r)?.providerTmdbIds.add(Number(r.key));

        return {
          movies: Array.from(byMovie.values()),
          providerLogos: new Map(providerLogoRows.map((r) => [Number(r.tmdbId), r.logoUrl])),
          companyLogos: new Map(companyLogoRows.map((r) => [Number(r.tmdbId), r.logoUrl])),
        };
      },
      30,
    );
  }

  static async countOriginGroups(
    origins: Array<{ slug: string; countryCodes: string[]; languageCodes: string[] }>,
    db: DbClient = prisma,
  ) {
    if (!origins.length) return new Map<string, number>();
    const payload = JSON.stringify(origins);
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; total: number }>>(Prisma.sql`
          WITH published_movies AS MATERIALIZED (
            SELECT m."id"
            FROM "movies" m
            WHERE m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
          ),
          origin_code_map AS (
            SELECT item."slug", 'country'::text AS "kind", code::text AS "code"
            FROM jsonb_to_recordset(${payload}::jsonb)
              AS item("slug" text, "countryCodes" jsonb, "languageCodes" jsonb)
            CROSS JOIN LATERAL jsonb_array_elements_text(item."countryCodes") AS code
            UNION ALL
            SELECT item."slug", 'language'::text AS "kind", code::text AS "code"
            FROM jsonb_to_recordset(${payload}::jsonb)
              AS item("slug" text, "countryCodes" jsonb, "languageCodes" jsonb)
            CROSS JOIN LATERAL jsonb_array_elements_text(item."languageCodes") AS code
          ),
          matched_movies AS (
            SELECT ocm."slug", mc."movieId"
            FROM origin_code_map ocm
            JOIN "countries" c ON ocm."kind" = 'country' AND c."isoCode" = ocm."code"
            JOIN "movie_countries" mc ON mc."countryId" = c."id"
            JOIN published_movies pm ON pm."id" = mc."movieId"
            UNION
            SELECT ocm."slug", ml."movieId"
            FROM origin_code_map ocm
            JOIN "languages" l ON ocm."kind" = 'language' AND l."isoCode" = ocm."code"
            JOIN "movie_languages" ml ON ml."languageId" = l."id"
            JOIN published_movies pm ON pm."id" = ml."movieId"
          )
          SELECT mm."slug", COUNT(*)::int AS "total"
          FROM matched_movies mm
          GROUP BY mm."slug"
        `),
      60,
    );
    return new Map(rows.map((row) => [row.slug, Number(row.total)]));
  }

  private static async runReadOnlyAggregateQuery<T>(
    db: DbClient,
    fn: (runner: DbClient) => Promise<T>,
    timeoutSec = 45,
    lane: CatalogQueryLane = 'heavy',
  ): Promise<T> {
    return runReadOnlyCatalogTransaction(db, fn, { timeoutSec, workMemMb: 16, lane });
  }

  static async countStreamingGroups(
    platforms: Array<{ slug: string; tmdbIds: number[] }>,
    db: DbClient = prisma,
  ) {
    if (!platforms.length) return new Map<string, number>();
    const counts = new Map<string, number>();

    // Query the compact PUBLISHED-only `public_provider_movies` MV in a single indexed pass
    // (already deduplicated across countries & access types; zero join to `movies`).
    const validPlatforms = platforms
      .map((p) => ({ slug: p.slug, tmdbIds: [...new Set(p.tmdbIds)] }))
      .filter((p) => p.tmdbIds.length > 0);
    for (const p of platforms) counts.set(p.slug, 0);
    if (!validPlatforms.length) return counts;

    const allTmdbIds = [...new Set(validPlatforms.flatMap((p) => p.tmdbIds))];
    const payload = JSON.stringify(validPlatforms);
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; total: number }>>(Prisma.sql`
          WITH platform_filters AS (
            SELECT "slug", jsonb_array_elements_text("tmdbIds")::int AS "tmdbId"
            FROM jsonb_to_recordset(${payload}::jsonb)
              AS item("slug" text, "tmdbIds" jsonb)
          )
          SELECT pf."slug", COUNT(DISTINCT ppm."movieId")::int AS "total"
          FROM platform_filters pf
          JOIN "public_provider_movies" ppm ON ppm."providerTmdbId" = pf."tmdbId"
          WHERE ppm."providerTmdbId" IN (${Prisma.join(allTmdbIds)})
          GROUP BY pf."slug"
        `),
      30,
    );
    for (const row of rows) {
      counts.set(row.slug, Number(row.total || 0));
    }

    return counts;
  }

  static async countStudioGroups(
    studios: Array<{ slug: string; tmdbIds: number[] }>,
    db: DbClient = prisma,
  ) {
    if (!studios.length) return new Map<string, number>();
    const allTmdbIds = [...new Set(studios.flatMap((s) => s.tmdbIds))];
    if (!allTmdbIds.length) return new Map<string, number>();
    const payload = JSON.stringify(studios);
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; total: number }>>(Prisma.sql`
          WITH studio_filters AS (
            SELECT "slug", jsonb_array_elements_text("tmdbIds")::int AS "tmdbId"
            FROM jsonb_to_recordset(${payload}::jsonb)
              AS item("slug" text, "tmdbIds" jsonb)
          ),
          matched_companies AS (
            SELECT pc."id" AS "companyId", sf."slug"
            FROM "production_companies" pc
            JOIN studio_filters sf ON sf."tmdbId" = pc."tmdbId"
            WHERE pc."tmdbId" IN (${Prisma.join(allTmdbIds)})
          )
          SELECT mc_ref."slug", COUNT(DISTINCT mc."movieId")::int AS "total"
          FROM matched_companies mc_ref
          JOIN "movie_companies" mc ON mc."companyId" = mc_ref."companyId"
          JOIN "movies" m ON m."id" = mc."movieId"
          WHERE m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
          GROUP BY mc_ref."slug"
        `),
      45,
    );
    return new Map(rows.map((row) => [row.slug, Number(row.total)]));
  }

  static async countThemeGroups(
    themes: Array<{ slug: string; keywordTmdbIds: number[] }>,
    db: DbClient = prisma,
  ) {
    if (!themes.length) return new Map<string, number>();
    const allTmdbIds = [...new Set(themes.flatMap((t) => t.keywordTmdbIds))];
    if (!allTmdbIds.length) return new Map<string, number>();
    const payload = JSON.stringify(themes);
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; total: number }>>(Prisma.sql`
          WITH theme_filters AS (
            SELECT "slug", jsonb_array_elements_text("keywordTmdbIds")::int AS "tmdbId"
            FROM jsonb_to_recordset(${payload}::jsonb)
              AS item("slug" text, "keywordTmdbIds" jsonb)
          ),
          matched_keywords AS (
            SELECT k."id" AS "keywordId", tf."slug"
            FROM "keywords" k
            JOIN theme_filters tf ON tf."tmdbId" = k."tmdbId"
            WHERE k."tmdbId" IN (${Prisma.join(allTmdbIds)})
          )
          SELECT mk_ref."slug", COUNT(DISTINCT mk."movieId")::int AS "total"
          FROM matched_keywords mk_ref
          JOIN "movie_keywords" mk ON mk."keywordId" = mk_ref."keywordId"
          JOIN "movies" m ON m."id" = mk."movieId"
          WHERE m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
          GROUP BY mk_ref."slug"
        `),
      45,
    );
    return new Map(rows.map((row) => [row.slug, Number(row.total)]));
  }

  static async resolveCanonicalSlug(
    routeParam: string,
    db: DbClient = prisma,
    options?: { skipSlugCheck?: boolean; publicOnly?: boolean },
  ) {
    const baseWhere = options?.publicOnly
      ? { deletedAt: null, status: 'PUBLISHED' as const }
      : { deletedAt: null };
    if (!options?.skipSlugCheck) {
      const bySlug = await db.movie.findFirst({ where: { slug: routeParam, ...baseWhere }, select: { slug: true } });
      if (bySlug) return bySlug.slug;
    }
    const byLegacyId = await db.movie.findFirst({ where: { id: routeParam, ...baseWhere }, select: { slug: true } });
    if (byLegacyId) return byLegacyId.slug;
    const suffix = routeParam.match(/-(\d+)$/);
    const tmdbId = suffix ? Number(suffix[1]) : NaN;
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return null;
    const byTmdbId = await db.movie.findFirst({ where: { tmdbId, ...baseWhere }, select: { slug: true } });
    return byTmdbId?.slug || null;
  }

  static async listPublishedReleaseYears(db: DbClient = prisma) {
    const stats = await this.listPublishedReleaseYearStats(db);
    return stats.map((row) => row.year);
  }

  static async listPublishedReleaseYearStats(db: DbClient = prisma) {
    return this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ year: number; count: number; updatedAt: Date }>>(Prisma.sql`
          SELECT
            EXTRACT(YEAR FROM "releaseDate")::int AS "year",
            COUNT(*)::int AS "count",
            MAX("updatedAt") AS "updatedAt"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "releaseDate" IS NOT NULL
          GROUP BY EXTRACT(YEAR FROM "releaseDate")
          ORDER BY "year" DESC
        `),
      30,
    );
  }

  static async findById(id: string, db: DbClient = prisma) {
    return db.movie.findFirst({
      where: { id, deletedAt: null },
      include: {
        genres: { include: { genre: true } },
        people: { include: { person: true } },
        trailers: true,
      },
    });
  }

  static async findBySlug(slug: string, db: DbClient = prisma, options?: { publicOnly?: boolean }) {
    // 1. Fetch the core movie row first (1 pool slot, instant null on 404 or DRAFT when publicOnly).
    const movie = await db.movie.findFirst({
      where: {
        slug,
        deletedAt: null,
        ...(options?.publicOnly ? { status: 'PUBLISHED' as const } : {}),
      },
    });
    if (!movie) return null;

    const movieId = movie.id;

    // 2. Load relations in bounded waves of at most 3 concurrent indexed queries
    // so a single detail page never saturates small PostgreSQL pools.
    const [genres, people, trailers] = await Promise.all([
      db.movieGenre.findMany({
        where: { movieId },
        include: { genre: true },
      }),
      db.moviePerson.findMany({
        where: { movieId },
        include: {
          person: {
            select: {
              id: true,
              name: true,
              slug: true,
              headshotUrl: true,
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
        take: 80,
      }),
      db.trailer.findMany({
        where: { movieId },
      }),
    ]);

    const [tier1ProviderLinks, otherProviderLinks, images, companies] = await Promise.all([
      db.movieWatchProviderLink.findMany({
        where: { movieId, countryCode: { in: TIER1_COUNTRY_CODES } },
        orderBy: [{ countryCode: 'asc' }, { accessType: 'asc' }],
        take: 350,
        select: {
          countryCode: true,
          accessType: true,
          provider: {
            select: {
              id: true,
              tmdbId: true,
              name: true,
              logoUrl: true,
              displayPriority: true,
            },
          },
        },
      }),
      db.movieWatchProviderLink.findMany({
        where: { movieId, countryCode: { notIn: TIER1_COUNTRY_CODES } },
        orderBy: [{ countryCode: 'asc' }, { accessType: 'asc' }],
        take: 150,
        select: {
          countryCode: true,
          accessType: true,
          provider: {
            select: {
              id: true,
              tmdbId: true,
              name: true,
              logoUrl: true,
              displayPriority: true,
            },
          },
        },
      }),
      db.movieImage.findMany({
        where: { movieId },
        orderBy: { sortOrder: 'asc' },
        take: 24,
        select: {
          id: true,
          imageUrl: true,
          imageType: true,
          aspectRatio: true,
          width: true,
          height: true,
          voteAverage: true,
        },
      }),
      db.movieCompany.findMany({
        where: { movieId },
        include: { company: true },
      }),
    ]);
    const watchProviderLinks = [...tier1ProviderLinks, ...otherProviderLinks];

    const [keywords, countries, languages] = await Promise.all([
      db.movieKeyword.findMany({
        where: { movieId },
        take: 40,
        include: { keyword: true },
      }),
      db.movieCountry.findMany({
        where: { movieId },
        include: { country: true },
      }),
      db.movieLanguage.findMany({
        where: { movieId },
        include: { language: true },
      }),
    ]);

    const [collections, tags] = await Promise.all([
      db.collectionMovie.findMany({
        where: {
          movieId,
          collection: {
            isActive: true,
            slug: { not: '' },
          },
        },
        include: { collection: true },
      }),
      db.movieTag.findMany({
        where: { movieId },
        include: { tag: true },
      }),
    ]);

    const [alternativeTitles, movieReviews] = await Promise.all([
      db.movieAlternativeTitle.findMany({
        where: { movieId },
        take: 15,
        select: { id: true, title: true },
      }),
      db.movieReview.findMany({
        where: { movieId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    return {
      ...movie,
      genres,
      people,
      trailers,
      collections,
      tags,
      companies,
      countries,
      languages,
      keywords,
      images,
      alternativeTitles,
      watchProviderLinks,
      movieReviews,
    };
  }

  static async findByTmdbId(tmdbId: number, db: DbClient = prisma) {
    return db.movie.findUnique({
      where: { tmdbId },
    });
  }

  static async create(data: Prisma.MovieCreateInput, db: DbClient = prisma) {
    return db.movie.create({ data });
  }

  static async update(id: string, data: Prisma.MovieUpdateInput, db: DbClient = prisma) {
    return db.movie.update({ where: { id }, data });
  }

  static async upsert(
    tmdbId: number,
    create: Prisma.MovieCreateInput,
    update: Prisma.MovieUpdateInput,
    db: DbClient = prisma
  ) {
    return db.movie.upsert({
      where: { tmdbId },
      create,
      update,
    });
  }

  static async delete(id: string, db: DbClient = prisma) {
    // Soft delete per architecture
    return db.movie.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  static async list(
    params: {
      skip?: number;
      take?: number;
      search?: string;
      status?: import('@prisma/client').MovieStatus;
      orderBy?: { [key: string]: 'asc' | 'desc' };
      excludeId?: string;
    },
    db: DbClient = prisma
  ) {
    const where: Prisma.MovieWhereInput = { deletedAt: null };

    if (params.search) {
      where.title = { contains: params.search, mode: 'insensitive' };
    }

    if (params.status) {
      where.status = params.status;
    }

    if (params.excludeId) {
      where.id = { not: params.excludeId };
    }

    const [data, total] = await Promise.all([
      db.movie.findMany({
        skip: params.skip,
        take: params.take,
        where,
        orderBy: params.orderBy || { createdAt: 'desc' },
        include: {
          genres: { include: { genre: true } },
        },
      }),
      db.movie.count({ where }),
    ]);

    return { data, total };
  }

  static async search(
    params: {
      skip?: number;
      take?: number;
      search?: string;
      status?: import('@prisma/client').MovieStatus;
      orderBy?: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[];
      genreSlug?: string;
      genreIds?: string[];
      collectionSlug?: string;
      tagSlug?: string;
      excludeId?: string;
      countryCodes?: string[];
      languageCodes?: string[];
      releaseYear?: number;
      releaseDateLte?: Date;
    },
    db: DbClient = prisma
  ): Promise<{ data: PublicMovieCardRecord[]; total: number; totalCapped?: boolean }> {
    const defaultOrder: Prisma.MovieOrderByWithRelationInput[] = params.search
      ? [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }]
      : [{ createdAt: 'desc' }, { id: 'asc' }];
    const effectiveOrder = params.orderBy || defaultOrder;

    if (params.status === 'PUBLISHED') {
      const fastResult = await this.executeFastPublicCardQuery(
        {
          ...params,
          orderBy: effectiveOrder,
          capSearchTotal: Boolean(params.search),
        },
        db,
      );
      if (fastResult) {
        return fastResult;
      }
    }

    const where = buildCatalogWhere(params);
    const safeSkip = Math.max(0, params.skip || 0);
    const safeTake = Math.min(Math.max(1, params.take || 24), 48);

    return runReadOnlyCatalogTransaction(
      db,
      async (runner) => {
        const data = await runner.movie.findMany({
          skip: safeSkip,
          take: safeTake,
          where,
          orderBy: effectiveOrder,
          select: PUBLIC_MOVIE_CARD_SELECT,
        });
        const total = await runner.movie.count({ where });
        return { data, total };
      },
      { timeoutSec: 30, workMemMb: 16 },
    );
  }

  static async findRelatedCandidates(
    params: {
      excludeIds: string[];
      genreIds?: string[];
      take: number;
    },
    db: DbClient = prisma
  ): Promise<PublicMovieCardRecord[]> {
    const where: Prisma.MovieWhereInput = {
      deletedAt: null,
      status: 'PUBLISHED',
      id: params.excludeIds.length === 1
        ? { not: params.excludeIds[0] }
        : { notIn: params.excludeIds },
      ...(params.genreIds?.length
        ? { genres: { some: { genreId: { in: params.genreIds } } } }
        : {}),
    };

    return db.movie.findMany({
      take: params.take,
      where,
      orderBy: [
        { popularity: 'desc' },
        { releaseDate: 'desc' },
        { id: 'asc' },
      ],
      select: PUBLIC_MOVIE_CARD_SELECT,
    });
  }

  /**
   * Unified literal-`'PUBLISHED'` SQL catalog query engine executed inside
   * `runReadOnlyCatalogTransaction` (`work_mem=16MB`, `jit=off`, `timeoutSec=30`,
   * bounded to `MAX_CONCURRENT_CATALOG_QUERIES=3`):
   * - Path A (no join filters, no text search): Direct Deferred Join over partial
   *   covering B-tree indexes (`movies_public_*_idx`) so even deep pages
   *   (`OFFSET 60000`) finish in <200ms with zero disk sorts.
   * - Path B (any join filter without text search): Deduplicated `MATERIALIZED`
   *   join CTEs (`provider_ids`, `origin_ids`, `genre_ids`, `company_ids`,
   *   `keyword_ids`, `collection_ids`, `tag_ids`) returning `total` + 24 hydrated
   *   cards in a single pass.
   * - Path C (text search `params.search`): Literal `'PUBLISHED'` partial trigram
   *   indexes (`movies_public_title_trgm_idx` / `movies_public_original_title_trgm_idx`)
   *   with Deferred Join + bounded `LIMIT 2401` count so broad queries like `"the"`
   *   or `"s"` never scan the 697 MB heap.
   */
  private static async executeFastPublicCardQuery(
    params: CatalogFilters & {
      skip?: number;
      take?: number;
      orderBy?: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[];
      capSearchTotal?: boolean;
    },
    db: DbClient,
  ): Promise<{ data: PublicMovieCardRecord[]; total: number; totalCapped?: boolean } | null> {
    if (!('$queryRaw' in db) || typeof db.$queryRaw !== 'function') {
      return null;
    }
    const fastOrderClauses = buildFastPublicCardOrderBy(params.orderBy);
    if (!fastOrderClauses) return null;

    const ctes: Prisma.Sql[] = [];
    const joins: Prisma.Sql[] = [];
    const conditions: Prisma.Sql[] = [Prisma.sql`m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL`];

    if (params.excludeId) {
      conditions.push(Prisma.sql`m."id" <> ${params.excludeId}`);
    }

    if (params.providerTmdbIds?.length) {
      const normalizedCountry = params.providerCountryCode?.trim().toUpperCase();
      const isSingleProvider = params.providerTmdbIds.length === 1;
      if (
        normalizedCountry &&
        TIER1_STREAMING_TERRITORY_CODE_SET.has(normalizedCountry) &&
        params.providerTmdbIds.every((id) => TIER1_TERRITORY_MV_PROVIDER_TMDB_IDS.has(id))
      ) {
        const distinctKw = isSingleProvider ? Prisma.empty : Prisma.sql`DISTINCT `;
        ctes.push(Prisma.sql`
          provider_ids AS MATERIALIZED (
            SELECT ${distinctKw}pptm."movieId"
            FROM "public_provider_territory_movies" pptm
            WHERE pptm."providerTmdbId" IN (${Prisma.join(params.providerTmdbIds)})
              AND pptm."countryCode" = ${normalizedCountry}
          )
        `);
      } else if (!normalizedCountry) {
        const distinctKw = isSingleProvider ? Prisma.empty : Prisma.sql`DISTINCT `;
        ctes.push(Prisma.sql`
          provider_ids AS MATERIALIZED (
            SELECT ${distinctKw}ppm."movieId"
            FROM "public_provider_movies" ppm
            WHERE ppm."providerTmdbId" IN (${Prisma.join(params.providerTmdbIds)})
          )
        `);
      } else {
        ctes.push(Prisma.sql`
          provider_ids AS MATERIALIZED (
            SELECT DISTINCT mwpl."movieId"
            FROM "watch_providers" wp
            JOIN "movie_watch_provider_links" mwpl ON mwpl."providerId" = wp."id"
            WHERE wp."tmdbId" IN (${Prisma.join(params.providerTmdbIds)})
              AND mwpl."countryCode" = ${normalizedCountry}
          )
        `);
      }
      joins.push(Prisma.sql`JOIN provider_ids p_ref ON p_ref."movieId" = m."id"`);
    }

    const originParts: Prisma.Sql[] = [];
    const singleCountryOnly =
      params.countryCodes?.length === 1 && !params.languageCodes?.length;
    const singleLanguageOnly =
      params.languageCodes?.length === 1 && !params.countryCodes?.length;
    if (params.countryCodes?.length) {
      originParts.push(Prisma.sql`
        SELECT mc."movieId"
        FROM "countries" c
        JOIN "movie_countries" mc ON mc."countryId" = c."id"
        WHERE c."isoCode" IN (${Prisma.join(params.countryCodes)})
      `);
    }
    if (params.languageCodes?.length) {
      originParts.push(Prisma.sql`
        SELECT ml."movieId"
        FROM "languages" l
        JOIN "movie_languages" ml ON ml."languageId" = l."id"
        WHERE l."isoCode" IN (${Prisma.join(params.languageCodes)})
      `);
    }
    if (originParts.length === 1) {
      if (singleCountryOnly || singleLanguageOnly) {
        ctes.push(Prisma.sql`
          origin_ids AS MATERIALIZED (
            ${originParts[0]}
          )
        `);
      } else {
        // Single branch with 2+ country/language codes requires explicit DISTINCT so
        // co-productions never appear multiple times on the same catalog page.
        ctes.push(Prisma.sql`
          origin_ids AS MATERIALIZED (
            SELECT DISTINCT sub."movieId"
            FROM (${originParts[0]}) sub
          )
        `);
      }
      joins.push(Prisma.sql`JOIN origin_ids o_ref ON o_ref."movieId" = m."id"`);
    } else if (originParts.length > 1) {
      ctes.push(Prisma.sql`
        origin_ids AS MATERIALIZED (
          ${Prisma.join(originParts, ' UNION ')}
        )
      `);
      joins.push(Prisma.sql`JOIN origin_ids o_ref ON o_ref."movieId" = m."id"`);
    }

    if (params.genreIds?.length) {
      const distinctKw = params.genreIds.length === 1 ? Prisma.empty : Prisma.sql`DISTINCT `;
      ctes.push(Prisma.sql`
        genre_ids AS MATERIALIZED (
          SELECT ${distinctKw}mg."movieId"
          FROM "movie_genres" mg
          WHERE mg."genreId" IN (${Prisma.join(params.genreIds)})
        )
      `);
      joins.push(Prisma.sql`JOIN genre_ids g_ref ON g_ref."movieId" = m."id"`);
    } else if (params.genreSlug) {
      // Single unique genre slug + PK (movieId, genreId) guarantees unique movieIds without HashAggregate DISTINCT.
      ctes.push(Prisma.sql`
        genre_ids AS MATERIALIZED (
          SELECT mg."movieId"
          FROM "genres" g
          JOIN "movie_genres" mg ON mg."genreId" = g."id"
          WHERE g."slug" = ${params.genreSlug}
        )
      `);
      joins.push(Prisma.sql`JOIN genre_ids g_ref ON g_ref."movieId" = m."id"`);
    }

    if (params.companyTmdbIds?.length) {
      const distinctKw = params.companyTmdbIds.length === 1 ? Prisma.empty : Prisma.sql`DISTINCT `;
      ctes.push(Prisma.sql`
        company_ids AS MATERIALIZED (
          SELECT ${distinctKw}mc."movieId"
          FROM "production_companies" pc
          JOIN "movie_companies" mc ON mc."companyId" = pc."id"
          WHERE pc."tmdbId" IN (${Prisma.join(params.companyTmdbIds)})
        )
      `);
      joins.push(Prisma.sql`JOIN company_ids co_ref ON co_ref."movieId" = m."id"`);
    }

    if (params.keywordTmdbIds?.length) {
      const distinctKw = params.keywordTmdbIds.length === 1 ? Prisma.empty : Prisma.sql`DISTINCT `;
      ctes.push(Prisma.sql`
        keyword_ids AS MATERIALIZED (
          SELECT ${distinctKw}mk."movieId"
          FROM "keywords" k
          JOIN "movie_keywords" mk ON mk."keywordId" = k."id"
          WHERE k."tmdbId" IN (${Prisma.join(params.keywordTmdbIds)})
        )
      `);
      joins.push(Prisma.sql`JOIN keyword_ids kw_ref ON kw_ref."movieId" = m."id"`);
    }

    if (params.collectionSlug) {
      ctes.push(Prisma.sql`
        collection_ids AS MATERIALIZED (
          SELECT cm."movieId"
          FROM "collections" c
          JOIN "collection_movies" cm ON cm."collectionId" = c."id"
          WHERE c."slug" = ${params.collectionSlug}
        )
      `);
      joins.push(Prisma.sql`JOIN collection_ids col_ref ON col_ref."movieId" = m."id"`);
    }

    if (params.tagSlug) {
      ctes.push(Prisma.sql`
        tag_ids AS MATERIALIZED (
          SELECT mt."movieId"
          FROM "tags" t
          JOIN "movie_tags" mt ON mt."tagId" = t."id"
          WHERE t."slug" = ${params.tagSlug}
        )
      `);
      joins.push(Prisma.sql`JOIN tag_ids t_ref ON t_ref."movieId" = m."id"`);
    }

    if (params.releaseYear) {
      conditions.push(
        Prisma.sql`m."releaseDate" >= ${new Date(Date.UTC(params.releaseYear, 0, 1))} AND m."releaseDate" < ${new Date(Date.UTC(params.releaseYear + 1, 0, 1))}`,
      );
    }
    if (params.releaseYearFrom !== undefined) {
      conditions.push(Prisma.sql`m."releaseDate" >= ${new Date(Date.UTC(params.releaseYearFrom, 0, 1))}`);
    }
    if (params.releaseYearTo !== undefined) {
      conditions.push(Prisma.sql`m."releaseDate" < ${new Date(Date.UTC(params.releaseYearTo + 1, 0, 1))}`);
    }
    if (params.releaseDateGte) {
      conditions.push(Prisma.sql`m."releaseDate" >= ${params.releaseDateGte}`);
    }
    if (params.releaseDateLt) {
      conditions.push(Prisma.sql`m."releaseDate" < ${params.releaseDateLt}`);
    }
    if (params.upcomingOnly) {
      conditions.push(Prisma.sql`m."releaseDate" IS NOT NULL AND m."releaseDate" > (NOW() AT TIME ZONE 'UTC')`);
    } else if (params.latestReleasesOnly) {
      conditions.push(Prisma.sql`m."releaseDate" IS NOT NULL AND m."releaseDate" <= (NOW() AT TIME ZONE 'UTC')`);
    } else if (params.releaseDateLte) {
      conditions.push(Prisma.sql`m."releaseDate" IS NOT NULL AND m."releaseDate" <= ${params.releaseDateLte}`);
    }
    if (params.minimumVotes) {
      conditions.push(Prisma.sql`m."voteAverage" IS NOT NULL AND m."voteCount" >= ${params.minimumVotes}`);
    }
    if (params.minRuntimeMinutes !== undefined) {
      conditions.push(Prisma.sql`m."runtimeMinutes" IS NOT NULL AND m."runtimeMinutes" >= ${params.minRuntimeMinutes}`);
    }
    if (params.maxRuntimeMinutes !== undefined) {
      conditions.push(Prisma.sql`m."runtimeMinutes" IS NOT NULL AND m."runtimeMinutes" <= ${params.maxRuntimeMinutes}`);
    }
    if (params.mpaaRatings?.length) {
      conditions.push(Prisma.sql`m."mpaaRating" IN (${Prisma.join(params.mpaaRatings)})`);
    }
    if (params.minRevenue !== undefined) {
      conditions.push(Prisma.sql`m."revenue" IS NOT NULL AND m."revenue" >= ${BigInt(Math.floor(params.minRevenue))}`);
    }

    const searchTerms = params.search ? extractSearchTerms(params.search) : [];
    for (const term of searchTerms) {
      const escaped = term.replace(/[\\%_]/g, '\\$&');
      if (term.length < 3) {
        const prefixPattern = `${escaped}%`;
        const wordPattern = `% ${escaped}%`;
        // Explicit `m."originalTitle" IS NOT NULL` lets PostgreSQL match the partial
        // `movies_public_original_title_trgm_idx` index alongside `movies_public_title_trgm_idx`.
        conditions.push(
          Prisma.sql`(m."title" ILIKE ${prefixPattern} OR m."title" ILIKE ${wordPattern} OR (m."originalTitle" IS NOT NULL AND (m."originalTitle" ILIKE ${prefixPattern} OR m."originalTitle" ILIKE ${wordPattern})))`,
        );
      } else {
        const containsPattern = `%${escaped}%`;
        conditions.push(
          Prisma.sql`(m."title" ILIKE ${containsPattern} OR (m."originalTitle" IS NOT NULL AND m."originalTitle" ILIKE ${containsPattern}))`,
        );
      }
    }

    const skip = Math.max(0, params.skip || 0);
    const take = Math.min(Math.max(1, params.take || 24), 48);
    const sortColumnsSelect = Prisma.join(
      fastOrderClauses.columns.map((c) => SORT_COLUMN_SQL[c].m),
      ', ',
    );
    const pageColumnsSelect = Prisma.join(
      fastOrderClauses.columns.map((c) => SORT_COLUMN_SQL[c].mi),
      ', ',
    );
    const whereClause = Prisma.join(conditions, ' AND ');
    const joinsClause = joins.length ? Prisma.join(joins, ' ') : Prisma.empty;

    // Path C: Text search with Deferred Join + bounded LIMIT (cap + 1) count so broad
    // queries like "the" or "s" never scan all 80,620 heap rows (592 MB) just to count.
    if (searchTerms.length > 0 && params.capSearchTotal) {
      const capPlusOne = PUBLIC_SEARCH_TOTAL_CAP + 1;
      const searchCtes: Prisma.Sql[] = [
        ...ctes,
        Prisma.sql`
          page_ids AS (
            SELECT ${sortColumnsSelect}
            FROM "movies" m
            ${joinsClause}
            WHERE ${whereClause}
            ORDER BY ${fastOrderClauses.directInner}
            LIMIT ${take} OFFSET ${skip}
          )
        `,
        Prisma.sql`
          counted AS (
            SELECT 1
            FROM "movies" m
            ${joinsClause}
            WHERE ${whereClause}
            LIMIT ${capPlusOne}
          )
        `,
      ];
      const rows = await this.runReadOnlyAggregateQuery(
        db,
        (runner) =>
          runner.$queryRaw<
            Array<{
              total: number;
              cards: Array<Omit<PublicMovieCardRecord, 'releaseDate'> & { releaseDate: string | null }>;
            }>
          >(Prisma.sql`
            WITH ${Prisma.join(searchCtes, ', ')}
            SELECT
              (SELECT COUNT(*)::int FROM counted) AS "total",
              COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'id', m."id",
                    'tmdbId', m."tmdbId",
                    'title', m."title",
                    'slug', m."slug",
                    'posterUrl', m."posterUrl",
                    'releaseDate', CASE
                      WHEN m."releaseDate" IS NULL THEN NULL
                      ELSE to_char(m."releaseDate", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                    END,
                    'runtimeMinutes', m."runtimeMinutes",
                    'mpaaRating', m."mpaaRating",
                    'voteAverage', m."voteAverage",
                    'youtubeTrailerId', m."youtubeTrailerId"
                  )
                  ORDER BY ${fastOrderClauses.outer}
                )
                FROM page_ids
                JOIN "movies" m ON m."id" = page_ids."id"
              ), '[]'::json) AS "cards"
          `),
        30,
        'fast',
      );
      const row = rows[0];
      const rawTotal = Number(row?.total || 0);
      const totalCapped = rawTotal > PUBLIC_SEARCH_TOTAL_CAP;
      return {
        data: mapSqlCardRows(row?.cards),
        total: totalCapped ? PUBLIC_SEARCH_TOTAL_CAP : rawTotal,
        ...(totalCapped ? { totalCapped: true } : {}),
      };
    }

    // Path A: Direct Deferred Join when there are no join-table CTEs (/movies, /popular/*,
    // /year/*, /upcoming*, /movies/under-*, and unfiltered /search sorts). Avoids materializing
    // 80k rows on page=1 and eliminates 256MB+ heap scans & disk sorts on deep pages.
    if (joins.length === 0 && searchTerms.length === 0) {
      const rows = await this.runReadOnlyAggregateQuery(
        db,
        (runner) =>
          runner.$queryRaw<
            Array<{
              total: number;
              cards: Array<Omit<PublicMovieCardRecord, 'releaseDate'> & { releaseDate: string | null }>;
            }>
          >(Prisma.sql`
            WITH page_ids AS (
              SELECT ${sortColumnsSelect}
              FROM "movies" m
              WHERE ${whereClause}
              ORDER BY ${fastOrderClauses.directInner}
              LIMIT ${take} OFFSET ${skip}
            )
            SELECT
              (SELECT COUNT(*)::int FROM "movies" m WHERE ${whereClause}) AS "total",
              COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'id', m."id",
                    'tmdbId', m."tmdbId",
                    'title', m."title",
                    'slug', m."slug",
                    'posterUrl', m."posterUrl",
                    'releaseDate', CASE
                      WHEN m."releaseDate" IS NULL THEN NULL
                      ELSE to_char(m."releaseDate", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                    END,
                    'runtimeMinutes', m."runtimeMinutes",
                    'mpaaRating', m."mpaaRating",
                    'voteAverage', m."voteAverage",
                    'youtubeTrailerId', m."youtubeTrailerId"
                  )
                  ORDER BY ${fastOrderClauses.outer}
                )
                FROM page_ids
                JOIN "movies" m ON m."id" = page_ids."id"
              ), '[]'::json) AS "cards"
          `),
        30,
        'fast',
      );
      const row = rows[0];
      return { data: mapSqlCardRows(row?.cards), total: Number(row?.total || 0) };
    }

    // Path B: Single-pass Materialized Join CTE for filtered hubs (/streaming/*, /origin/*,
    // /genre/*, /studio/*, /theme/*, /collection/*, /tag/*).
    ctes.push(Prisma.sql`
      matched_ids AS MATERIALIZED (
        SELECT ${sortColumnsSelect}
        FROM "movies" m
        ${joinsClause}
        WHERE ${whereClause}
      )
    `);

    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<
          Array<{
            total: number;
            cards: Array<Omit<PublicMovieCardRecord, 'releaseDate'> & { releaseDate: string | null }>;
          }>
        >(Prisma.sql`
          WITH ${Prisma.join(ctes, ', ')}
          SELECT
            (SELECT COUNT(*)::int FROM matched_ids) AS "total",
            COALESCE((
              SELECT json_agg(
                json_build_object(
                  'id', m."id",
                  'tmdbId', m."tmdbId",
                  'title', m."title",
                  'slug', m."slug",
                  'posterUrl', m."posterUrl",
                  'releaseDate', CASE
                    WHEN m."releaseDate" IS NULL THEN NULL
                    ELSE to_char(m."releaseDate", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                  END,
                  'runtimeMinutes', m."runtimeMinutes",
                  'mpaaRating', m."mpaaRating",
                  'voteAverage', m."voteAverage",
                  'youtubeTrailerId', m."youtubeTrailerId"
                )
                ORDER BY ${fastOrderClauses.outer}
              )
              FROM (
                SELECT ${pageColumnsSelect}
                FROM matched_ids mi
                ORDER BY ${fastOrderClauses.cteInner}
                LIMIT ${take} OFFSET ${skip}
              ) page_ids
              JOIN "movies" m ON m."id" = page_ids."id"
            ), '[]'::json) AS "cards"
        `),
      30,
      'fast',
    );

    const row = rows[0];
    return { data: mapSqlCardRows(row?.cards), total: Number(row?.total || 0) };
  }

  static async searchPublicCards(
    params: {
      skip?: number;
      take?: number;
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
      releaseDateGte?: Date;
      releaseDateLt?: Date;
      releaseDateLte?: Date;
      latestReleasesOnly?: boolean;
      upcomingOnly?: boolean;
      minimumVotes?: number;
      minRuntimeMinutes?: number;
      maxRuntimeMinutes?: number;
      mpaaRatings?: string[];
      minRevenue?: number;
    },
    db: DbClient = prisma
  ): Promise<{ data: PublicMovieCardRecord[]; total: number }> {
    const fastResult = await this.executeFastPublicCardQuery(params, db);
    if (fastResult) {
      return { data: fastResult.data, total: fastResult.total };
    }

    const where = buildCatalogWhere({ ...params, status: 'PUBLISHED' });
    const safeSkip = Math.max(0, params.skip || 0);
    const safeTake = Math.min(Math.max(1, params.take || 24), 48);
    const fallbackOrder: Prisma.MovieOrderByWithRelationInput | Prisma.MovieOrderByWithRelationInput[] =
      params.orderBy || [
        { releaseDate: { sort: 'desc', nulls: 'last' } },
        { popularity: 'desc' },
        { createdAt: 'desc' },
        { id: 'asc' },
      ];

    return runReadOnlyCatalogTransaction(
      db,
      async (runner) => {
        const data = await runner.movie.findMany({
          skip: safeSkip,
          take: safeTake,
          where,
          orderBy: fallbackOrder,
          select: PUBLIC_MOVIE_CARD_SELECT,
        });
        const total = await runner.movie.count({ where });
        return { data, total };
      },
      { timeoutSec: 30, workMemMb: 16, lane: 'fast' },
    );
  }

  static async getCatalogStats(filters: CatalogFilters, db: DbClient = prisma) {
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{
          total: number; earliestYear: number | null; latestYear: number | null;
          dominantGenres: Array<{ name: string; count: number }>;
          highlights: Array<{ title: string; slug: string; voteAverage: number | null }>;
        }>>(catalogStatsQuery(filters)),
      30,
    );
    return rows[0] || { total: 0, earliestYear: null, latestYear: null, dominantGenres: [], highlights: [] };
  }

  static async findPublicCardsByTmdbIds(
    tmdbIds: number[],
    db: DbClient = prisma,
  ): Promise<PublicMovieCardRecord[]> {
    const cleanIds = [...new Set(tmdbIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
    if (cleanIds.length === 0) return [];
    const rows = await db.movie.findMany({
      where: {
        tmdbId: { in: cleanIds },
        status: 'PUBLISHED',
        deletedAt: null,
        importQualityStatus: 'READY',
        posterUrl: { not: null },
      },
      select: PUBLIC_MOVIE_CARD_SELECT,
    });
    const byTmdb = new Map<number, PublicMovieCardRecord>();
    for (const row of rows) {
      if (typeof row.tmdbId === 'number') byTmdb.set(row.tmdbId, row);
    }
    return cleanIds.flatMap((id) => (byTmdb.has(id) ? [byTmdb.get(id)!] : []));
  }

  static async searchTopRated(
    params: { skip: number; take: number; minimumVotes?: number },
    db: DbClient = prisma
  ): Promise<{ data: PublicMovieCardRecord[]; total: number }> {
    const minimumVotes = Math.max(1, params.minimumVotes || 50);
    const skip = Math.max(0, params.skip || 0);
    const take = Math.min(Math.max(1, params.take || 24), 48);
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<
          Array<{
            total: number;
            cards: Array<Omit<PublicMovieCardRecord, 'releaseDate'> & { releaseDate: string | null }>;
          }>
        >(Prisma.sql`
          WITH eligible AS MATERIALIZED (
            SELECT "id", "voteAverage", "voteCount",
              AVG("voteAverage") OVER () AS catalog_mean
            FROM "movies"
            WHERE "status" = 'PUBLISHED'
              AND "deletedAt" IS NULL
              AND "voteAverage" IS NOT NULL
              AND "voteCount" >= ${minimumVotes}
          ),
          ranked AS (
            SELECT
              "id",
              (("voteCount"::float / ("voteCount" + ${minimumVotes})) * "voteAverage")
                + ((${minimumVotes}::float / ("voteCount" + ${minimumVotes})) * catalog_mean) AS bayes_score,
              "voteCount"
            FROM eligible
            ORDER BY bayes_score DESC, "voteCount" DESC, "id" ASC
            OFFSET ${skip}
            LIMIT ${take}
          )
          SELECT
            (SELECT COUNT(*)::int FROM eligible) AS "total",
            COALESCE((
              SELECT json_agg(
                json_build_object(
                  'id', m."id",
                  'tmdbId', m."tmdbId",
                  'title', m."title",
                  'slug', m."slug",
                  'posterUrl', m."posterUrl",
                  'releaseDate', CASE
                    WHEN m."releaseDate" IS NULL THEN NULL
                    ELSE to_char(m."releaseDate", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                  END,
                  'runtimeMinutes', m."runtimeMinutes",
                  'mpaaRating', m."mpaaRating",
                  'voteAverage', m."voteAverage",
                  'youtubeTrailerId', m."youtubeTrailerId"
                )
                ORDER BY r.bayes_score DESC, r."voteCount" DESC, r."id" ASC
              )
              FROM ranked r
              JOIN "movies" m ON m."id" = r."id"
            ), '[]'::json) AS "cards"
        `),
      30,
      'fast',
    );
    const row = rows[0];
    const data: PublicMovieCardRecord[] = (row?.cards || []).map((card) => ({
      ...card,
      releaseDate: card.releaseDate
        ? new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(card.releaseDate) ? card.releaseDate : `${card.releaseDate}Z`)
        : null,
    }));
    return {
      data,
      total: Number(row?.total || 0),
    };
  }

  static async listIndexableFacetGuides(
    params: {
      platforms: Array<{ slug: string; tmdbIds: number[] }>;
      origins: Array<{ slug: string; countryCodes: string[]; languageCodes: string[] }>;
      minCount?: number;
    },
    db: DbClient = prisma,
  ) {
    const minCount = Math.max(3, params.minCount ?? 10);
    const originsJson = JSON.stringify(params.origins);

    // Run per-platform sequentially against the compact PUBLISHED-only `public_provider_movies` MV
    // (already deduplicated across countries & access types; zero join to `movies`).
    const streamingGenre: Array<{ streamingSlug: string; genreSlug: string; count: number }> = [];
    for (const platform of params.platforms) {
      const uniqueTmdbIds = [...new Set(platform.tmdbIds)];
      if (!uniqueTmdbIds.length) continue;
      const distinctKw = uniqueTmdbIds.length === 1 ? Prisma.empty : Prisma.sql`DISTINCT `;
      const rows = await this.runReadOnlyAggregateQuery(db, (runner) =>
        runner.$queryRaw<Array<{ genreSlug: string; count: number }>>(Prisma.sql`
          WITH provider_movies AS (
            SELECT ${distinctKw}ppm."movieId"
            FROM "public_provider_movies" ppm
            WHERE ppm."providerTmdbId" IN (${Prisma.join(uniqueTmdbIds)})
          )
          SELECT g."slug" AS "genreSlug", COUNT(*)::int AS "count"
          FROM provider_movies pm
          JOIN "movie_genres" mg ON mg."movieId" = pm."movieId"
          JOIN "genres" g ON g."id" = mg."genreId"
          WHERE g."description" IS NOT NULL
            AND BTRIM(g."description") <> ''
          GROUP BY g."slug"
          HAVING COUNT(*) >= ${minCount}
        `),
      );
      for (const row of rows) {
        streamingGenre.push({
          streamingSlug: platform.slug,
          genreSlug: row.genreSlug,
          count: Number(row.count),
        });
      }
    }
    streamingGenre.sort(
      (a, b) =>
        b.count - a.count ||
        a.streamingSlug.localeCompare(b.streamingSlug) ||
        a.genreSlug.localeCompare(b.genreSlug),
    );

    const genreYear = await this.runReadOnlyAggregateQuery(db, (runner) =>
      runner.$queryRaw<Array<{ genreSlug: string; year: number; count: number }>>(Prisma.sql`
        SELECT
          g."slug" AS "genreSlug",
          EXTRACT(YEAR FROM m."releaseDate")::int AS "year",
          COUNT(DISTINCT m."id")::int AS "count"
        FROM "movies" m
        JOIN "movie_genres" mg ON mg."movieId" = m."id"
        JOIN "genres" g ON g."id" = mg."genreId"
        WHERE m."status" = 'PUBLISHED'
          AND m."deletedAt" IS NULL
          AND m."releaseDate" IS NOT NULL
          AND g."description" IS NOT NULL
          AND BTRIM(g."description") <> ''
        GROUP BY g."slug", EXTRACT(YEAR FROM m."releaseDate")::int
        HAVING COUNT(DISTINCT m."id") >= ${minCount}
        ORDER BY "year" DESC, "count" DESC, g."slug" ASC
      `),
    );

    const originGenre = params.origins.length
      ? await this.runReadOnlyAggregateQuery(db, (runner) =>
          runner.$queryRaw<Array<{ originSlug: string; genreSlug: string; count: number }>>(Prisma.sql`
            WITH published_movies AS MATERIALIZED (
              SELECT m."id"
              FROM "movies" m
              WHERE m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
            ),
            origin_code_map AS (
              SELECT item."slug" AS "originSlug", 'country'::text AS "kind", code::text AS "code"
              FROM jsonb_to_recordset(${originsJson}::jsonb)
                AS item("slug" text, "countryCodes" jsonb, "languageCodes" jsonb)
              CROSS JOIN LATERAL jsonb_array_elements_text(item."countryCodes") AS code
              UNION ALL
              SELECT item."slug" AS "originSlug", 'language'::text AS "kind", code::text AS "code"
              FROM jsonb_to_recordset(${originsJson}::jsonb)
                AS item("slug" text, "countryCodes" jsonb, "languageCodes" jsonb)
              CROSS JOIN LATERAL jsonb_array_elements_text(item."languageCodes") AS code
            ),
            matched_countries AS (
              SELECT ocm."originSlug", mc."movieId"
              FROM origin_code_map ocm
              JOIN "countries" c ON ocm."kind" = 'country' AND c."isoCode" = ocm."code"
              JOIN "movie_countries" mc ON mc."countryId" = c."id"
              JOIN published_movies pm ON pm."id" = mc."movieId"
            ),
            matched_languages AS (
              SELECT ocm."originSlug", ml."movieId"
              FROM origin_code_map ocm
              JOIN "languages" l ON ocm."kind" = 'language' AND l."isoCode" = ocm."code"
              JOIN "movie_languages" ml ON ml."languageId" = l."id"
              JOIN published_movies pm ON pm."id" = ml."movieId"
            ),
            origin_movies AS (
              SELECT "originSlug", "movieId" FROM matched_countries
              UNION
              SELECT "originSlug", "movieId" FROM matched_languages
            )
            SELECT om."originSlug", g."slug" AS "genreSlug", COUNT(*)::int AS "count"
            FROM origin_movies om
            JOIN "movie_genres" mg ON mg."movieId" = om."movieId"
            JOIN "genres" g ON g."id" = mg."genreId"
            WHERE g."description" IS NOT NULL
              AND BTRIM(g."description") <> ''
            GROUP BY om."originSlug", g."slug"
            HAVING COUNT(*) >= ${minCount}
            ORDER BY "count" DESC, om."originSlug" ASC, g."slug" ASC
          `),
        )
      : [];

    return {
      streamingGenre,
      genreYear: genreYear.map((row) => ({
        genreSlug: row.genreSlug,
        year: Number(row.year),
        count: Number(row.count),
      })),
      originGenre: originGenre.map((row) => ({
        originSlug: row.originSlug,
        genreSlug: row.genreSlug,
        count: Number(row.count),
      })),
    };
  }

  static async listIndexableStreamingTerritoryGuides(
    params: {
      platforms: Array<{ slug: string; tmdbIds: number[] }>;
      countryCodes: string[];
      minCount?: number;
    },
    db: DbClient = prisma,
  ): Promise<Array<{ streamingSlug: string; countryCode: string; count: number }>> {
    const minCount = Math.max(10, params.minCount ?? 40);
    const cleanCountries = [...new Set(params.countryCodes.map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))];
    if (!params.platforms.length || !cleanCountries.length) return [];

    const allTier1Countries = cleanCountries.every((c) => TIER1_STREAMING_TERRITORY_CODE_SET.has(c));
    const results: Array<{ streamingSlug: string; countryCode: string; count: number }> = [];
    for (const platform of params.platforms) {
      const uniqueTmdbIds = [...new Set(platform.tmdbIds)];
      if (!uniqueTmdbIds.length) continue;
      const useTerritoryMv =
        allTier1Countries &&
        uniqueTmdbIds.every((id) => TIER1_TERRITORY_MV_PROVIDER_TMDB_IDS.has(id));
      const isSingleProvider = uniqueTmdbIds.length === 1;
      const rows = await this.runReadOnlyAggregateQuery(db, (runner) =>
        useTerritoryMv
          ? isSingleProvider
            ? runner.$queryRaw<Array<{ countryCode: string; count: number }>>(Prisma.sql`
                SELECT pptm."countryCode", COUNT(*)::int AS "count"
                FROM "public_provider_territory_movies" pptm
                WHERE pptm."providerTmdbId" = ${uniqueTmdbIds[0]}
                  AND pptm."countryCode" IN (${Prisma.join(cleanCountries)})
                GROUP BY pptm."countryCode"
                HAVING COUNT(*) >= ${minCount}
              `)
            : runner.$queryRaw<Array<{ countryCode: string; count: number }>>(Prisma.sql`
                WITH dedup AS (
                  SELECT DISTINCT pptm."countryCode", pptm."movieId"
                  FROM "public_provider_territory_movies" pptm
                  WHERE pptm."providerTmdbId" IN (${Prisma.join(uniqueTmdbIds)})
                    AND pptm."countryCode" IN (${Prisma.join(cleanCountries)})
                )
                SELECT "countryCode", COUNT(*)::int AS "count"
                FROM dedup
                GROUP BY "countryCode"
                HAVING COUNT(*) >= ${minCount}
              `)
          : runner.$queryRaw<Array<{ countryCode: string; count: number }>>(Prisma.sql`
              WITH provider_country_movies AS (
                SELECT DISTINCT mwpl."countryCode", mwpl."movieId"
                FROM "watch_providers" wp
                JOIN "movie_watch_provider_links" mwpl ON mwpl."providerId" = wp."id"
                WHERE wp."tmdbId" IN (${Prisma.join(uniqueTmdbIds)})
                  AND mwpl."countryCode" IN (${Prisma.join(cleanCountries)})
              )
              SELECT pcm."countryCode", COUNT(*)::int AS "count"
              FROM provider_country_movies pcm
              JOIN "movies" m ON m."id" = pcm."movieId"
              WHERE m."status" = 'PUBLISHED'
                AND m."deletedAt" IS NULL
              GROUP BY pcm."countryCode"
              HAVING COUNT(*) >= ${minCount}
            `),
        45,
      );
      for (const row of rows) {
        results.push({
          streamingSlug: platform.slug,
          countryCode: row.countryCode,
          count: Number(row.count),
        });
      }
    }

    results.sort(
      (a, b) =>
        b.count - a.count ||
        a.streamingSlug.localeCompare(b.streamingSlug) ||
        a.countryCode.localeCompare(b.countryCode),
    );
    return results;
  }

  static async countPublishedDirectRecommendations(movieId: string, db: DbClient = prisma) {
    return db.movieRecommendation.count({
      where: {
        sourceMovieId: movieId,
        targetMovie: { status: 'PUBLISHED', deletedAt: null },
      },
    });
  }

  static async findSimilarMoviesGuideBySlug(slug: string, db: DbClient = prisma) {
    const movie = await db.movie.findFirst({
      where: { slug, status: 'PUBLISHED', deletedAt: null },
      select: {
        id: true,
        title: true,
        slug: true,
        synopsis: true,
        posterUrl: true,
        backdropUrl: true,
        releaseDate: true,
        runtimeMinutes: true,
        mpaaRating: true,
        voteAverage: true,
        voteCount: true,
        updatedAt: true,
        importQualityStatus: true,
        genres: {
          select: {
            genre: { select: { id: true, name: true, slug: true } },
          },
        },
        keywords: {
          take: 20,
          select: {
            keyword: { select: { name: true } },
          },
        },
        people: {
          where: { roleType: 'DIRECTOR' },
          take: 3,
          select: {
            person: { select: { name: true } },
          },
        },
      },
    });
    if (!movie) return null;

    const recs = await db.movieRecommendation.findMany({
      where: {
        sourceMovieId: movie.id,
        targetMovie: { status: 'PUBLISHED', deletedAt: null },
      },
      orderBy: [{ sortOrder: 'asc' }, { score: 'desc' }],
      take: MOVIES_LIKE_DISPLAY_LIMIT,
      select: {
        targetMovie: {
          select: {
            id: true,
            tmdbId: true,
            title: true,
            slug: true,
            posterUrl: true,
            backdropUrl: true,
            synopsis: true,
            releaseDate: true,
            runtimeMinutes: true,
            mpaaRating: true,
            voteAverage: true,
            voteCount: true,
            importQualityStatus: true,
            youtubeTrailerId: true,
            watchProviders: true,
            genres: {
              select: {
                genre: { select: { name: true, slug: true } },
              },
            },
            keywords: {
              take: 15,
              select: {
                keyword: { select: { name: true } },
              },
            },
            people: {
              where: { roleType: 'DIRECTOR' },
              take: 2,
              select: {
                person: { select: { name: true } },
              },
            },
            watchProviderLinks: {
              take: 12,
              select: {
                provider: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    return {
      movie,
      recommendations: recs.map((r) => r.targetMovie),
    };
  }

  static async countIndexableMoviesLike(db: DbClient = prisma) {
    const minVotes = getSitemapMoviesLikeMinVotes();
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
          SELECT COUNT(*)::bigint AS "count"
          FROM (
            SELECT mr."sourceMovieId"
            FROM "movie_recommendations" mr
            JOIN "movies" src ON src."id" = mr."sourceMovieId"
            JOIN "movies" tgt ON tgt."id" = mr."targetMovieId"
            WHERE src."status" = 'PUBLISHED'
              AND src."deletedAt" IS NULL
              AND src."importQualityStatus" = 'READY'
              AND COALESCE(src."voteCount", 0) >= ${minVotes}
              AND tgt."status" = 'PUBLISHED'
              AND tgt."deletedAt" IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM "seo_pages" s
                WHERE s."seoableType" IN ('Movie', 'MoviesLikeGuide') AND s."seoableId" = src."id" AND (s."isNoindex" OR NOT s."inSitemap")
              )
            GROUP BY mr."sourceMovieId"
            HAVING COUNT(DISTINCT mr."targetMovieId") >= ${MOVIES_LIKE_MIN_RECOMMENDATIONS}
          ) eligible
        `),
      60,
    );
    const rawCount = Number(rows[0]?.count || 0);
    const maxMoviesLike = getSitemapMaxMoviesLike();
    return maxMoviesLike > 0 ? Math.min(rawCount, maxMoviesLike) : rawCount;
  }

  static async listUpcomingReleaseYears(db: DbClient = prisma) {
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ year: number; count: number; updatedAt: Date }>>(Prisma.sql`
          SELECT
            EXTRACT(YEAR FROM "releaseDate")::int AS "year",
            COUNT(*)::int AS "count",
            MAX("updatedAt") AS "updatedAt"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "releaseDate" IS NOT NULL
            AND "releaseDate" > (NOW() AT TIME ZONE 'UTC')
          GROUP BY EXTRACT(YEAR FROM "releaseDate")
          HAVING COUNT(*) >= 3
          ORDER BY "year" ASC
        `),
      30,
    );
    return rows.map((row) => ({
      year: Number(row.year),
      count: Number(row.count),
      updatedAt: row.updatedAt,
    }));
  }

  static async listUpcomingReleaseMonths(db: DbClient = prisma) {
    const rows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ year: number; month: number; count: number; updatedAt: Date }>>(Prisma.sql`
          SELECT
            EXTRACT(YEAR FROM "releaseDate")::int AS "year",
            EXTRACT(MONTH FROM "releaseDate")::int AS "month",
            COUNT(*)::int AS "count",
            MAX("updatedAt") AS "updatedAt"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "releaseDate" IS NOT NULL
            AND "releaseDate" > (NOW() AT TIME ZONE 'UTC')
            AND "releaseDate" <= ((NOW() AT TIME ZONE 'UTC') + INTERVAL '18 months')
          GROUP BY EXTRACT(YEAR FROM "releaseDate"), EXTRACT(MONTH FROM "releaseDate")
          HAVING COUNT(*) >= 3
          ORDER BY "year" ASC, "month" ASC
        `),
      30,
    );
    return rows.map((row) => ({
      year: Number(row.year),
      month: Number(row.month),
      count: Number(row.count),
      updatedAt: row.updatedAt,
    }));
  }

  static async findTonightDeckCandidates(
    params: {
      tmdbIds?: number[];
      genreSlugs?: string[];
      countryCodes?: string[];
      languageCodes?: string[];
      providerTmdbIds?: number[];
      maxRuntimeMinutes?: number;
      minVoteAverage?: number;
      minVoteCount?: number;
      take?: number;
    },
    db: DbClient = prisma,
  ) {
    const take = Math.min(Math.max(15, params.take || 60), 100);
    const ctes: Prisma.Sql[] = [];
    const joins: Prisma.Sql[] = [];
    const conditions: Prisma.Sql[] = [
      Prisma.sql`m."status" = 'PUBLISHED'`,
      Prisma.sql`m."deletedAt" IS NULL`,
      Prisma.sql`m."posterUrl" IS NOT NULL`,
      Prisma.sql`m."releaseDate" IS NOT NULL`,
      Prisma.sql`m."releaseDate" <= (NOW() AT TIME ZONE 'UTC')`,
    ];

    if (params.tmdbIds?.length) {
      conditions.push(Prisma.sql`m."tmdbId" IN (${Prisma.join(params.tmdbIds)})`);
    }

    if (params.providerTmdbIds?.length) {
      const distinctKw = params.providerTmdbIds.length === 1 ? Prisma.empty : Prisma.sql`DISTINCT `;
      ctes.push(Prisma.sql`
        provider_ids AS MATERIALIZED (
          SELECT ${distinctKw}ppm."movieId"
          FROM "public_provider_movies" ppm
          WHERE ppm."providerTmdbId" IN (${Prisma.join(params.providerTmdbIds)})
        )
      `);
      joins.push(Prisma.sql`JOIN provider_ids p_ref ON p_ref."movieId" = m."id"`);
    }

    const originParts: Prisma.Sql[] = [];
    if (params.countryCodes?.length) {
      originParts.push(Prisma.sql`
        SELECT mc."movieId"
        FROM "countries" c
        JOIN "movie_countries" mc ON mc."countryId" = c."id"
        WHERE c."isoCode" IN (${Prisma.join(params.countryCodes)})
      `);
    }
    if (params.languageCodes?.length) {
      originParts.push(Prisma.sql`
        SELECT ml."movieId"
        FROM "languages" l
        JOIN "movie_languages" ml ON ml."languageId" = l."id"
        WHERE l."isoCode" IN (${Prisma.join(params.languageCodes)})
      `);
    }
    if (originParts.length === 1) {
      ctes.push(Prisma.sql`
        origin_ids AS MATERIALIZED (
          SELECT DISTINCT sub."movieId" FROM (${originParts[0]}) sub
        )
      `);
      joins.push(Prisma.sql`JOIN origin_ids o_ref ON o_ref."movieId" = m."id"`);
    } else if (originParts.length > 1) {
      ctes.push(Prisma.sql`
        origin_ids AS MATERIALIZED (
          ${Prisma.join(originParts, ' UNION ')}
        )
      `);
      joins.push(Prisma.sql`JOIN origin_ids o_ref ON o_ref."movieId" = m."id"`);
    }

    if (params.genreSlugs?.length) {
      ctes.push(Prisma.sql`
        genre_ids AS MATERIALIZED (
          SELECT DISTINCT mg."movieId"
          FROM "genres" g
          JOIN "movie_genres" mg ON mg."genreId" = g."id"
          WHERE g."slug" IN (${Prisma.join(params.genreSlugs)})
        )
      `);
      joins.push(Prisma.sql`JOIN genre_ids g_ref ON g_ref."movieId" = m."id"`);
    }

    if (params.maxRuntimeMinutes && params.maxRuntimeMinutes > 0) {
      conditions.push(Prisma.sql`m."runtimeMinutes" IS NOT NULL AND m."runtimeMinutes" >= 40 AND m."runtimeMinutes" <= ${params.maxRuntimeMinutes}`);
    }
    if (params.minVoteAverage && params.minVoteAverage > 0) {
      conditions.push(Prisma.sql`m."voteAverage" IS NOT NULL AND m."voteAverage" >= ${params.minVoteAverage}`);
    }
    const minVotes = params.minVoteCount ?? 50;
    if (minVotes > 0) {
      conditions.push(Prisma.sql`m."voteCount" IS NOT NULL AND m."voteCount" >= ${minVotes}`);
    }

    const withClause = ctes.length ? Prisma.sql`WITH ${Prisma.join(ctes, ', ')}` : Prisma.empty;
    const idRows = await this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          ${withClause}
          SELECT m."id"
          FROM "movies" m
          ${joins.length ? Prisma.join(joins, ' ') : Prisma.empty}
          WHERE ${Prisma.join(conditions, ' AND ')}
            AND (
              m."youtubeTrailerId" IS NOT NULL
              OR EXISTS (
                SELECT 1 FROM "trailers" t
                WHERE t."movieId" = m."id" AND t."status" = 'ACTIVE' AND t."sourceType" = 'YOUTUBE'
              )
            )
          ORDER BY m."popularity" DESC NULLS LAST, m."voteAverage" DESC NULLS LAST, m."voteCount" DESC NULLS LAST
          LIMIT ${take}
        `),
      25,
      'fast',
    );

    const ids = idRows.map((row) => row.id);
    if (ids.length === 0) return [];

    const hydrated = await db.movie.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        tmdbId: true,
        title: true,
        slug: true,
        synopsis: true,
        posterUrl: true,
        backdropUrl: true,
        releaseDate: true,
        runtimeMinutes: true,
        voteAverage: true,
        youtubeTrailerId: true,
        genres: {
          take: 3,
          select: {
            genre: { select: { name: true } },
          },
        },
        trailers: {
          where: { status: 'ACTIVE', sourceType: 'YOUTUBE' },
          orderBy: [{ isPrimary: 'desc' }, { publishedDate: 'desc' }],
          take: 1,
          select: { sourceId: true },
        },
        watchProviderLinks: {
          take: 10,
          select: {
            provider: { select: { name: true } },
          },
        },
      },
    });

    const byId = new Map(hydrated.map((m) => [m.id, m]));
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  static async findPublicMoviesByTmdbIds(tmdbIds: number[], db: DbClient = prisma) {
    const bounded = [...new Set(tmdbIds.filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 40);
    if (bounded.length === 0) return [];
    const movies = await db.movie.findMany({
      where: {
        tmdbId: { in: bounded },
        status: 'PUBLISHED',
        deletedAt: null,
      },
      select: {
        ...PUBLIC_MOVIE_CARD_SELECT,
        tmdbId: true,
      },
    });
    const byTmdb = new Map(movies.map((m) => [m.tmdbId, m]));
    return bounded
      .map((id) => byTmdb.get(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
  }

  static async listIndexableMoviesLikeForSitemap(
    params: { skip?: number; take?: number } = {},
    db: DbClient = prisma,
  ) {
    const skip = Math.max(0, params.skip || 0);
    const maxMoviesLike = getSitemapMaxMoviesLike();
    if (maxMoviesLike > 0 && skip >= maxMoviesLike) return [];
    const remainingBudget = maxMoviesLike > 0 ? maxMoviesLike - skip : 10_000;
    const take = Math.min(10_000, remainingBudget, Math.max(1, params.take || 10_000));
    const minVotes = getSitemapMoviesLikeMinVotes();
    return this.runReadOnlyAggregateQuery(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; title: string; posterUrl: string | null; updatedAt: Date }>>(Prisma.sql`
          SELECT src."slug", src."title", src."posterUrl", src."updatedAt"
          FROM "movie_recommendations" mr
          JOIN "movies" src ON src."id" = mr."sourceMovieId"
          JOIN "movies" tgt ON tgt."id" = mr."targetMovieId"
          WHERE src."status" = 'PUBLISHED'
            AND src."deletedAt" IS NULL
            AND src."importQualityStatus" = 'READY'
            AND COALESCE(src."voteCount", 0) >= ${minVotes}
            AND tgt."status" = 'PUBLISHED'
            AND tgt."deletedAt" IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM "seo_pages" s
              WHERE s."seoableType" IN ('Movie', 'MoviesLikeGuide') AND s."seoableId" = src."id" AND (s."isNoindex" OR NOT s."inSitemap")
            )
          GROUP BY src."id", src."slug", src."title", src."posterUrl", src."updatedAt", src."popularity"
          HAVING COUNT(DISTINCT mr."targetMovieId") >= ${MOVIES_LIKE_MIN_RECOMMENDATIONS}
          ORDER BY COALESCE(src."popularity", 0) DESC, src."id" ASC
          OFFSET ${skip}
          LIMIT ${take}
        `),
      60,
    );
  }
}
