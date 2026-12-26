import { Prisma, PersonRoleType } from '@prisma/client';
import { prisma } from '../prisma';
import { DbClient } from './base.types';
import { runReadOnlyCatalogTransaction } from './MovieRepository';
import {
  getSitemapMaxPeople,
  getSitemapPersonMinPopularity,
  isPersonIndexableForPublicSeo,
} from '../seo-indexability';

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
          voteCount: true,
          popularity: true,
          youtubeTrailerId: true,
          genres: {
            take: 2,
            select: {
              genre: { select: { name: true, slug: true } },
            },
          },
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
    const minPop = getSitemapPersonMinPopularity();
    const rows = await runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
          WITH eligible_people AS (
            SELECT p."id"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL
              AND BTRIM(p."headshotUrl") <> ''
              AND LENGTH(BTRIM(COALESCE(p."biography", ''))) >= 160
              AND p."popularity" >= ${minPop}
              AND EXISTS (
                SELECT 1
                FROM "movie_people" mp
                JOIN "movies" m ON m."id" = mp."movieId"
                WHERE mp."personId" = p."id"
                  AND m."status" = 'PUBLISHED'
                  AND m."deletedAt" IS NULL
              )
            UNION
            SELECT p."id"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL
              AND BTRIM(p."headshotUrl") <> ''
              AND p."popularity" >= 1.5
              AND LENGTH(BTRIM(COALESCE(p."biography", ''))) < 160
              AND (
                SELECT COUNT(DISTINCT mp."movieId")
                FROM "movie_people" mp
                JOIN "movies" m ON m."id" = mp."movieId"
                WHERE mp."personId" = p."id"
                  AND m."status" = 'PUBLISHED'
                  AND m."deletedAt" IS NULL
              ) >= 5
          )
          SELECT COUNT(*)::bigint AS "count"
          FROM eligible_people ep
          WHERE NOT EXISTS (
            SELECT 1 FROM "seo_pages" s
            WHERE s."seoableType" = 'Person' AND s."seoableId" = ep."id" AND (s."isNoindex" OR NOT s."inSitemap")
          )
        `),
      { timeoutSec: 45, workMemMb: 16 },
    );
    const rawCount = Number(rows[0]?.count || 0);
    const maxPeople = getSitemapMaxPeople();
    return maxPeople > 0 ? Math.min(rawCount, maxPeople) : rawCount;
  }

  static async listIndexableForSitemap(
    params: { skip?: number; take?: number } = {},
    db: DbClient = prisma
  ) {
    const skip = Math.max(0, params.skip || 0);
    const maxPeople = getSitemapMaxPeople();
    if (maxPeople > 0 && skip >= maxPeople) return [];
    const remainingBudget = maxPeople > 0 ? maxPeople - skip : 45_000;
    const take = Math.min(45_000, remainingBudget, Math.max(1, params.take || 45_000));
    const minPop = getSitemapPersonMinPopularity();
    return runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<Array<{ slug: string; name: string; headshotUrl: string | null; updatedAt: Date }>>(Prisma.sql`
          WITH eligible_people AS (
            SELECT p."id", p."slug", p."name", p."headshotUrl", p."updatedAt", p."popularity"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL
              AND BTRIM(p."headshotUrl") <> ''
              AND LENGTH(BTRIM(COALESCE(p."biography", ''))) >= 160
              AND p."popularity" >= ${minPop}
              AND EXISTS (
                SELECT 1
                FROM "movie_people" mp
                JOIN "movies" m ON m."id" = mp."movieId"
                WHERE mp."personId" = p."id"
                  AND m."status" = 'PUBLISHED'
                  AND m."deletedAt" IS NULL
              )
            UNION
            SELECT p."id", p."slug", p."name", p."headshotUrl", p."updatedAt", p."popularity"
            FROM "people" p
            WHERE p."headshotUrl" IS NOT NULL
              AND BTRIM(p."headshotUrl") <> ''
              AND p."popularity" >= 1.5
              AND LENGTH(BTRIM(COALESCE(p."biography", ''))) < 160
              AND (
                SELECT COUNT(DISTINCT mp."movieId")
                FROM "movie_people" mp
                JOIN "movies" m ON m."id" = mp."movieId"
                WHERE mp."personId" = p."id"
                  AND m."status" = 'PUBLISHED'
                  AND m."deletedAt" IS NULL
              ) >= 5
          )
          SELECT ep."slug", ep."name", ep."headshotUrl", ep."updatedAt"
          FROM eligible_people ep
          WHERE NOT EXISTS (
            SELECT 1 FROM "seo_pages" s
            WHERE s."seoableType" = 'Person' AND s."seoableId" = ep."id" AND (s."isNoindex" OR NOT s."inSitemap")
          )
          ORDER BY ep."popularity" DESC, ep."id" ASC
          OFFSET ${skip}
          LIMIT ${take}
        `),
      { timeoutSec: 45, workMemMb: 16 },
    );
  }

  static isIndexableProfile(person: {
    headshotUrl: string | null;
    biography: string | null;
    popularity?: number | null;
    movies: Array<{ movieId?: string; movie: { id: string } }>;
  }) {
    return isPersonIndexableForPublicSeo(person);
  }

  static async findFrequentCollaborators(
    personId: string,
    limit = 6,
    db: DbClient = prisma,
  ) {
    const safeLimit = Math.min(10, Math.max(1, Math.floor(limit)));
    return runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<
          Array<{
            id: string;
            slug: string;
            name: string;
            headshotUrl: string | null;
            knownForDepartment: string | null;
            sharedCount: number;
          }>
        >(Prisma.sql`
          WITH person_movies AS (
            SELECT mp."movieId"
            FROM "movie_people" mp
            JOIN "movies" m ON m."id" = mp."movieId"
            WHERE mp."personId" = ${personId}
              AND m."status" = 'PUBLISHED'
              AND m."deletedAt" IS NULL
            ORDER BY m."popularity" DESC
            LIMIT 40
          )
          SELECT
            p."id",
            p."slug",
            p."name",
            p."headshotUrl",
            p."knownForDepartment",
            COUNT(DISTINCT mp2."movieId")::int AS "sharedCount"
          FROM person_movies pm
          JOIN "movie_people" mp2 ON mp2."movieId" = pm."movieId"
          JOIN "people" p ON p."id" = mp2."personId"
          WHERE mp2."personId" <> ${personId}
            AND mp2."roleType" IN ('ACTOR', 'DIRECTOR')
            AND p."headshotUrl" IS NOT NULL
          GROUP BY p."id", p."slug", p."name", p."headshotUrl", p."knownForDepartment", p."popularity"
          HAVING COUNT(DISTINCT mp2."movieId") >= 2
          ORDER BY "sharedCount" DESC, p."popularity" DESC
          LIMIT ${safeLimit}
        `),
      { timeoutSec: 12, workMemMb: 8 },
    );
  }

  static async listNotableDirectors(
    params: { skip?: number; take?: number } = {},
    db: DbClient = prisma,
  ) {
    const skip = Math.max(0, Math.floor(params.skip || 0));
    const take = Math.min(60, Math.max(1, Math.floor(params.take || 36)));
    return runReadOnlyCatalogTransaction(
      db,
      (runner) =>
        runner.$queryRaw<
          Array<{
            id: string;
            slug: string;
            name: string;
            headshotUrl: string | null;
            biography: string | null;
            popularity: number | null;
            directedCount: number;
          }>
        >(Prisma.sql`
          SELECT
            p."id",
            p."slug",
            p."name",
            p."headshotUrl",
            p."biography",
            p."popularity",
            COUNT(DISTINCT mp."movieId")::int AS "directedCount"
          FROM "people" p
          JOIN "movie_people" mp ON mp."personId" = p."id" AND mp."roleType" = 'DIRECTOR'
          JOIN "movies" m ON m."id" = mp."movieId" AND m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL
          WHERE p."headshotUrl" IS NOT NULL
            AND BTRIM(p."headshotUrl") <> ''
            AND LENGTH(BTRIM(COALESCE(p."biography", ''))) >= 160
            AND p."popularity" >= 2.0
          GROUP BY p."id", p."slug", p."name", p."headshotUrl", p."biography", p."popularity"
          HAVING COUNT(DISTINCT mp."movieId") >= 2
          ORDER BY p."popularity" DESC, "directedCount" DESC, p."id" ASC
          OFFSET ${skip}
          LIMIT ${take}
        `),
      { timeoutSec: 25, workMemMb: 16 },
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
