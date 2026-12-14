import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { DbClient } from './base.types';
import { runReadOnlyCatalogTransaction } from './MovieRepository';
import { getTmdbTrendingRankMap, readCachedTmdbTrendingFetchedAt } from '../tmdb/trending';

export class SeoRepository {
  static async listSitemapOverrides(db: DbClient = prisma) {
    return db.seoPage.findMany({
      where: { OR: [{ isNoindex: true }, { inSitemap: false }] },
      select: { seoableType: true, seoableId: true, routePath: true },
    });
  }
  static async sitemapExcludedIds(seoableType: string, db: DbClient = prisma) {
    const overrides = await db.seoPage.findMany({
      where: { seoableType, OR: [{ isNoindex: true }, { inSitemap: false }] },
      select: { seoableId: true },
    });
    return overrides.map((override) => override.seoableId);
  }
  static async getByRoute(routePath: string, db: DbClient = prisma) {
    return db.seoPage.findUnique({
      where: { routePath },
    });
  }

  static async getByEntity(seoableType: string, seoableId: string, db: DbClient = prisma) {
    return db.seoPage.findUnique({
      where: {
        seoableType_seoableId: { seoableType, seoableId },
      },
    });
  }

  static async upsertByRoute(routePath: string, data: Omit<Prisma.SeoPageCreateInput, 'routePath' | 'seoableType' | 'seoableId'>, db: DbClient = prisma) {
    return db.seoPage.upsert({
      where: { routePath },
      create: {
        routePath,
        seoableType: 'Page',
        seoableId: routePath === '/' ? 'home' : routePath,
        ...data,
      },
      update: data,
    });
  }

  static async upsertByEntity(
    seoableType: string,
    seoableId: string,
    data: Omit<Prisma.SeoPageCreateInput, 'seoableType' | 'seoableId'>,
    db: DbClient = prisma
  ) {
    return db.seoPage.upsert({
      where: {
        seoableType_seoableId: { seoableType, seoableId },
      },
      create: {
        seoableType,
        seoableId,
        ...data,
      },
      update: data,
    });
  }

  /**
   * Helper to find SEO data for a given entity or route, falling back to a default if not found.
   */
  static async findPageSEO(seoableType: string, seoableId: string, db: DbClient = prisma) {
    const record = await db.seoPage.findUnique({
      where: {
        seoableType_seoableId: { seoableType, seoableId },
      },
    });
    if (record) return record;
    if (seoableType === 'Page' && seoableId === 'home') {
      return db.seoPage.findUnique({ where: { routePath: '/' } });
    }
    return null;
  }

  /**
   * Helper to list all SEO pages for sitemap generation (with inSitemap = true)
   */
  static async *listAllSeoPagesChunked(chunkSize: number = 5000, db: DbClient = prisma) {
    let cursor: string | undefined = undefined;
    while (true) {
      const chunk: Prisma.SeoPageGetPayload<Prisma.SeoPageDefaultArgs>[] = await db.seoPage.findMany({
        where: { inSitemap: true },
        take: chunkSize,
        skip: cursor ? 1 : 0,
        ...(cursor ? { cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
      });
      
      if (chunk.length === 0) break;
      
      yield chunk;
      cursor = chunk[chunk.length - 1].id;
    }
  }

  static async countIndexableMovies(db: DbClient = prisma) {
    const excluded = await this.sitemapExcludedIds('Movie', db);
    return db.movie.count({
      where: { status: 'PUBLISHED', deletedAt: null, importQualityStatus: 'READY', ...(excluded.length ? { id: { notIn: excluded } } : {}) },
    });
  }

  static async listMovieSitemapShardStats(pageSize = 10_000, db: DbClient = prisma) {
    const safeSize = Math.max(1, Math.floor(pageSize));
    const excluded = await this.sitemapExcludedIds('Movie', db);
    const excludeCondition = excluded.length
      ? Prisma.sql`AND "id" NOT IN (${Prisma.join(excluded)})`
      : Prisma.empty;
    const rows = await runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ shard: number; count: number; lastModified: Date | null }>>(Prisma.sql`
          WITH ranked AS (
            SELECT "updatedAt",
                   ((ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "id" ASC) - 1) / ${safeSize})::int AS shard
            FROM "movies"
            WHERE "status" = 'PUBLISHED'
              AND "deletedAt" IS NULL
              AND "importQualityStatus" = 'READY'
              ${excludeCondition}
          )
          SELECT shard, COUNT(*)::int AS count, MAX("updatedAt") AS "lastModified"
          FROM ranked
          GROUP BY shard
          ORDER BY shard ASC
        `),
      { timeoutSec: 45, workMemMb: 16 },
    );
    return rows.map((row) => ({
      shard: Number(row.shard),
      count: Number(row.count),
      lastModified: row.lastModified ? new Date(row.lastModified) : null,
    }));
  }

  static async listIndexableMoviesForSitemap(
    params: { skip: number; take: number },
    db: DbClient = prisma
  ) {
    const skip = Math.max(0, Math.floor(params.skip));
    const take = Math.min(10_000, Math.max(1, Math.floor(params.take)));
    const excluded = await this.sitemapExcludedIds('Movie', db);
    const excludeCondition = excluded.length
      ? Prisma.sql`AND "id" NOT IN (${Prisma.join(excluded)})`
      : Prisma.empty;

    // Step 1: Select exact shard IDs using literal public-ready predicate so PostgreSQL
    // scans `idx_movies_sitemap_chrono_updated` ("createdAt" ASC, "id" ASC) cleanly
    // instead of sorting 80k+ rows via parameterized Prisma enum casts.
    const pageRows = await runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT "id"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "importQualityStatus" = 'READY'
            ${excludeCondition}
          ORDER BY "createdAt" ASC, "id" ASC
          OFFSET ${skip}
          LIMIT ${take}
        `),
      { timeoutSec: 45, workMemMb: 16 },
    );
    if (pageRows.length === 0) return [];

    const orderedIds = pageRows.map((row) => row.id);
    const CHUNK_SIZE = 2000;
    const byId = new Map<
      string,
      {
        slug: string;
        title: string;
        synopsis: string | null;
        posterUrl: string | null;
        backdropUrl: string | null;
        releaseDate: Date | null;
        updatedAt: Date;
        youtubeTrailerId: string | null;
        images: Array<{ imageUrl: string }>;
        trailers: Array<{
          sourceId: string;
          title: string | null;
          thumbnailUrl: string | null;
          publishedDate: Date | null;
        }>;
      }
    >();

    for (let i = 0; i < orderedIds.length; i += CHUNK_SIZE) {
      const chunkIds = orderedIds.slice(i, i + CHUNK_SIZE);
      const movies = await db.movie.findMany({
        where: { id: { in: chunkIds } },
        select: {
          id: true,
          slug: true,
          title: true,
          synopsis: true,
          posterUrl: true,
          backdropUrl: true,
          releaseDate: true,
          updatedAt: true,
          youtubeTrailerId: true,
          images: {
            where: { imageType: 'BACKDROP' },
            orderBy: [{ voteAverage: 'desc' }, { sortOrder: 'asc' }],
            take: 3,
            select: { imageUrl: true },
          },
          trailers: {
            where: { status: 'ACTIVE', sourceType: 'YOUTUBE' },
            orderBy: [{ isPrimary: 'desc' }, { publishedDate: 'desc' }],
            take: 1,
            select: { sourceId: true, title: true, thumbnailUrl: true, publishedDate: true },
          },
        },
      });
      for (const movie of movies) {
        byId.set(movie.id, movie);
      }
    }

    return orderedIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  static async getCoreSitemapData(db: DbClient = prisma) {
    return runReadOnlyCatalogTransaction(
      db,
      async (runner) => {
        const genres = await runner.$queryRaw<
          Array<{ id: string; slug: string; description: string; updatedAt: Date; movieCount: number }>
        >(Prisma.sql`
          SELECT g."id", g."slug", g."description", g."updatedAt", COUNT(DISTINCT mg."movieId")::int AS "movieCount"
          FROM "genres" g
          JOIN "movie_genres" mg ON mg."genreId" = g."id"
          JOIN "movies" m ON m."id" = mg."movieId"
          WHERE g."description" IS NOT NULL
            AND BTRIM(g."description") <> ''
            AND m."status" = 'PUBLISHED'
            AND m."deletedAt" IS NULL
          GROUP BY g."id", g."slug", g."description", g."updatedAt"
          HAVING COUNT(DISTINCT mg."movieId") >= 3
        `);
        const collections = await runner.$queryRaw<
          Array<{ id: string; slug: string; description: string | null; updatedAt: Date; movieCount: number }>
        >(Prisma.sql`
          SELECT c."id", c."slug", c."description", c."updatedAt", COUNT(DISTINCT cm."movieId")::int AS "movieCount"
          FROM "collections" c
          JOIN "collection_movies" cm ON cm."collectionId" = c."id"
          JOIN "movies" m ON m."id" = cm."movieId"
          WHERE c."isActive" = true
            AND BTRIM(c."slug") <> ''
            AND m."status" = 'PUBLISHED'
            AND m."deletedAt" IS NULL
          GROUP BY c."id", c."slug", c."description", c."updatedAt"
          HAVING COUNT(DISTINCT cm."movieId") >= 2
        `);

        return {
          genres: genres.map((g) => ({
            id: g.id,
            slug: g.slug,
            description: g.description,
            updatedAt: g.updatedAt,
            _count: { movies: Number(g.movieCount) },
          })),
          collections: collections.map((c) => ({
            id: c.id,
            slug: c.slug,
            description: c.description,
            updatedAt: c.updatedAt,
            _count: { movies: Number(c.movieCount) },
          })),
        };
      },
      { timeoutSec: 45, workMemMb: 16 },
    );
  }

  static async getRssFeedData(db: DbClient = prisma) {
    const [excluded, trendingMap] = await Promise.all([
      this.sitemapExcludedIds('Movie', db),
      getTmdbTrendingRankMap().catch(() => new Map<number, number>()),
    ]);
    const trendingTmdbIds = [...trendingMap.keys()].slice(0, 15);
    const now = new Date();
    const rssSelect = {
      id: true,
      tmdbId: true,
      title: true,
      slug: true,
      synopsis: true,
      posterUrl: true,
      youtubeTrailerId: true,
      releaseDate: true,
      createdAt: true,
      updatedAt: true,
      genres: {
        select: {
          genre: { select: { name: true } },
        },
        take: 4,
      },
    } satisfies Prisma.MovieSelect;
    const baseWhere: Prisma.MovieWhereInput = {
      status: 'PUBLISHED',
      deletedAt: null,
      importQualityStatus: 'READY',
      ...(excluded.length ? { id: { notIn: excluded } } : {}),
    };

    const [trendingMovies, qualityRecent] = await Promise.all([
      trendingTmdbIds.length > 0
        ? db.movie.findMany({
            where: { ...baseWhere, tmdbId: { in: trendingTmdbIds } },
            select: rssSelect,
          })
        : Promise.resolve([]),
      db.movie.findMany({
        where: {
          ...baseWhere,
          releaseDate: { not: null, lte: now },
          OR: [{ voteCount: { gte: 5 } }, { popularity: { gte: 8 } }],
        },
        select: rssSelect,
        orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { createdAt: 'desc' }],
        take: 25,
      }),
    ]);

    const sortedTrending = [...trendingMovies].sort(
      (a, b) =>
        (trendingMap.get(a.tmdbId ?? -1) ?? 999) - (trendingMap.get(b.tmdbId ?? -1) ?? 999),
    );
    const merged: typeof qualityRecent = [];
    const seen = new Set<string>();
    for (const movie of [...sortedTrending.slice(0, 15), ...qualityRecent]) {
      if (seen.has(movie.id)) continue;
      seen.add(movie.id);
      merged.push(movie);
      if (merged.length >= 25) break;
    }

    if (merged.length < 10) {
      const fallback = await db.movie.findMany({
        where: { ...baseWhere, releaseDate: { not: null, lte: now } },
        select: rssSelect,
        orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { createdAt: 'desc' }],
        take: 25,
      });
      for (const movie of fallback) {
        if (seen.has(movie.id)) continue;
        seen.add(movie.id);
        merged.push(movie);
        if (merged.length >= 25) break;
      }
    }

    return merged;
  }

  static async getHomepageLastModified(db: DbClient = prisma) {
    // Use literal public-ready predicate so PostgreSQL hits the 1.6 MB partial index
    // `movies_public_ready_updated_idx` (`("updatedAt" DESC)`) in <5ms instead of
    // Prisma's parameterized aggregate scanning 80k+ heap rows (~28s -> 57014 timeout).
    const [movieRows, section, trendingFetchedAt] = await Promise.all([
      db.$queryRaw<Array<{ updatedAt: Date | null }>>(Prisma.sql`
        SELECT "updatedAt"
        FROM "movies"
        WHERE "status" = 'PUBLISHED'
          AND "deletedAt" IS NULL
          AND "importQualityStatus" = 'READY'
        ORDER BY "updatedAt" DESC
        LIMIT 1
      `),
      db.homepageSection.aggregate({ _max: { updatedAt: true } }),
      readCachedTmdbTrendingFetchedAt().catch(() => null),
    ]);
    const latestMovieAt = movieRows[0]?.updatedAt ? new Date(movieRows[0].updatedAt) : null;
    const dates = [latestMovieAt, section._max.updatedAt, trendingFetchedAt].filter((value): value is Date => Boolean(value));
    return dates.sort((left, right) => right.getTime() - left.getTime())[0];
  }
}
