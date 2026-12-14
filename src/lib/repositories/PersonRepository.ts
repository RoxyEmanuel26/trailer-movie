import { Prisma, PersonRoleType } from '@prisma/client';
import { prisma } from '../prisma';
import { DbClient } from './base.types';
import { runReadOnlyCatalogTransaction } from './MovieRepository';

const publicProfileInclude = {
  movies: {
    where: {
      movie: {
        deletedAt: null,
        status: 'PUBLISHED',
      },
    },
    include: {
      movie: {
        select: {
          id: true,
          title: true,
          slug: true,
          posterUrl: true,
          releaseDate: true,
          voteAverage: true,
        },
      },
    },
    orderBy: {
      movie: {
        releaseDate: 'desc',
      },
    },
  },
} satisfies Prisma.PersonInclude;

export class PersonRepository {
  static async resolveCanonicalSlug(
    routeParam: string,
    db: DbClient = prisma,
    options?: { skipSlugCheck?: boolean },
  ) {
    if (!options?.skipSlugCheck) {
      const bySlug = await db.person.findUnique({
        where: { slug: routeParam },
        select: { slug: true },
      });
      if (bySlug) return bySlug.slug;
    }

    const byLegacyId = await db.person.findUnique({
      where: { id: routeParam },
      select: { slug: true },
    });
    if (byLegacyId) return byLegacyId.slug;

    const tmdbIdMatch = routeParam.match(/-(\d+)$/);
    const tmdbId = tmdbIdMatch ? Number(tmdbIdMatch[1]) : NaN;
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return null;

    const byTmdbId = await db.person.findUnique({
      where: { tmdbId },
      select: { slug: true },
    });
    return byTmdbId?.slug || null;
  }

  static async findPublicProfileBySlug(slug: string, db: DbClient = prisma) {
    return db.person.findUnique({
      where: { slug },
      include: publicProfileInclude,
    });
  }

  static async findPublicProfileById(id: string, db: DbClient = prisma) {
    return db.person.findUnique({
      where: { id },
      include: publicProfileInclude,
    });
  }

  static async findPublicProfileByTmdbId(tmdbId: number, db: DbClient = prisma) {
    return db.person.findUnique({
      where: { tmdbId },
      include: publicProfileInclude,
    });
  }

  static async countIndexableForSitemap(db: DbClient = prisma) {
    const rows = await runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
          WITH headshot_people AS MATERIALIZED (
            SELECT p."id"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL AND BTRIM(p."headshotUrl") <> ''
              AND NOT EXISTS (
                SELECT 1 FROM "seo_pages" s
                WHERE s."seoableType" = 'Person' AND s."seoableId" = p."id" AND (s."isNoindex" OR NOT s."inSitemap")
              )
          ),
          bio_people AS MATERIALIZED (
            SELECT p."id"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL
              AND BTRIM(p."headshotUrl") <> ''
              AND LENGTH(BTRIM(COALESCE(p."biography", ''))) >= 160
          ),
          published_movies AS MATERIALIZED (
            SELECT m."id"
            FROM "movies" m
            WHERE m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
          ),
          distinct_pairs AS (
            SELECT mp."personId", mp."movieId"
            FROM "movie_people" mp
            JOIN published_movies pm ON pm."id" = mp."movieId"
            JOIN headshot_people hp ON hp."id" = mp."personId"
            GROUP BY mp."personId", mp."movieId"
          ),
          published_credits AS (
            SELECT dp."personId", COUNT(*)::int AS credit_count
            FROM distinct_pairs dp
            GROUP BY dp."personId"
          )
          SELECT COUNT(*)::bigint AS "count"
          FROM published_credits pc
          LEFT JOIN bio_people bp ON bp."id" = pc."personId"
          WHERE pc.credit_count >= 3 OR (pc.credit_count >= 1 AND bp."id" IS NOT NULL)
        `),
      { timeoutSec: 90, workMemMb: 64 },
    );
    return Number(rows[0]?.count || 0);
  }

  static async listIndexableForSitemap(
    params: { skip?: number; take?: number } = {},
    db: DbClient = prisma
  ) {
    const skip = Math.max(0, params.skip || 0);
    const take = Math.min(45_000, Math.max(1, params.take || 45_000));
    return runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; name: string; headshotUrl: string | null; updatedAt: Date }>>(Prisma.sql`
          WITH headshot_people AS MATERIALIZED (
            SELECT p."id", p."slug"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL AND BTRIM(p."headshotUrl") <> ''
              AND NOT EXISTS (
                SELECT 1 FROM "seo_pages" s
                WHERE s."seoableType" = 'Person' AND s."seoableId" = p."id" AND (s."isNoindex" OR NOT s."inSitemap")
              )
          ),
          bio_people AS MATERIALIZED (
            SELECT p."id"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL
              AND BTRIM(p."headshotUrl") <> ''
              AND LENGTH(BTRIM(COALESCE(p."biography", ''))) >= 160
          ),
          published_movies AS MATERIALIZED (
            SELECT m."id"
            FROM "movies" m
            WHERE m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
          ),
          distinct_pairs AS (
            SELECT mp."personId", mp."movieId"
            FROM "movie_people" mp
            JOIN published_movies pm ON pm."id" = mp."movieId"
            JOIN headshot_people hp ON hp."id" = mp."personId"
            GROUP BY mp."personId", mp."movieId"
          ),
          published_credits AS (
            SELECT dp."personId", COUNT(*)::int AS credit_count
            FROM distinct_pairs dp
            GROUP BY dp."personId"
          ),
          eligible_ids AS (
            SELECT hp."id", hp."slug"
            FROM published_credits pc
            JOIN headshot_people hp ON hp."id" = pc."personId"
            LEFT JOIN bio_people bp ON bp."id" = pc."personId"
            WHERE pc.credit_count >= 3 OR (pc.credit_count >= 1 AND bp."id" IS NOT NULL)
            ORDER BY hp."slug" ASC
            OFFSET ${skip}
            LIMIT ${take}
          )
          SELECT p."slug", p."name", p."headshotUrl", p."updatedAt"
          FROM eligible_ids e
          JOIN "people" p ON p."id" = e."id"
          ORDER BY p."slug" ASC
        `),
      { timeoutSec: 90, workMemMb: 64 },
    );
  }

  static isIndexableProfile(person: {
    headshotUrl: string | null;
    biography: string | null;
    movies: Array<{ movieId?: string; movie: { id: string } }>;
  }) {
    const creditCount = new Set(person.movies.map((credit) => credit.movie.id)).size;
    return Boolean(
      person.headshotUrl?.trim() &&
        creditCount > 0 &&
        ((person.biography?.trim().length || 0) >= 160 || creditCount >= 3)
    );
  }

  static async upsert(
    tmdbId: number,
    create: Prisma.PersonCreateInput,
    update: Prisma.PersonUpdateInput,
    db: DbClient = prisma
  ) {
    return db.person.upsert({
      where: { tmdbId },
      create,
      update,
    });
  }

  static async clearMovieRole(movieId: string, roleType: PersonRoleType, db: DbClient = prisma) {
    return db.moviePerson.deleteMany({
      where: { movieId, roleType },
    });
  }

  static async linkMoviePerson(
    data: Prisma.MoviePersonUncheckedCreateInput,
    db: DbClient = prisma
  ) {
    return db.moviePerson.upsert({
      where: {
        movieId_personId_roleType: {
          movieId: data.movieId as string,
          personId: data.personId as string,
          roleType: data.roleType as PersonRoleType,
        },
      },
      create: data,
      update: {
        characterName: data.characterName,
        sortOrder: data.sortOrder,
      },
    });
  }
}
