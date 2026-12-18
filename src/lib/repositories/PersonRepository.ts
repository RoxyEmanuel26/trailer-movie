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
          popularity: true,
          youtubeTrailerId: true,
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
          SELECT COUNT(*)::bigint AS "count"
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
            AND NOT EXISTS (
              SELECT 1 FROM "seo_pages" s
              WHERE s."seoableType" = 'Person' AND s."seoableId" = p."id" AND (s."isNoindex" OR NOT s."inSitemap")
            )
        `),
      { timeoutSec: 45, workMemMb: 32 },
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
          SELECT p."slug", p."name", p."headshotUrl", p."updatedAt"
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
            AND NOT EXISTS (
              SELECT 1 FROM "seo_pages" s
              WHERE s."seoableType" = 'Person' AND s."seoableId" = p."id" AND (s."isNoindex" OR NOT s."inSitemap")
            )
          ORDER BY p."popularity" DESC, p."id" ASC
          OFFSET ${skip}
          LIMIT ${take}
        `),
      { timeoutSec: 45, workMemMb: 32 },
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
