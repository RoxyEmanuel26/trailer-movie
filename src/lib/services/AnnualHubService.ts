import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { createMemoryCache } from '../memory-cache';
import { runReadOnlyCatalogTransaction } from '../repositories/MovieRepository';

export interface AnnualBoxOfficeMovie {
  id: string;
  tmdbId: number | null;
  title: string;
  slug: string;
  posterUrl: string | null;
  releaseDate: Date | null;
  runtimeMinutes: number | null;
  mpaaRating: string | null;
  voteAverage: number | null;
  youtubeTrailerId: string | null;
  revenueUsd: number;
  budgetUsd: number | null;
  roiMultiple: number | null;
}

export interface AnnualBoxOfficeReport {
  year: number;
  totalTrackedMovies: number;
  combinedGrossUsd: number;
  topMovie: AnnualBoxOfficeMovie | null;
  highestRoiMovie: AnnualBoxOfficeMovie | null;
  movies: AnnualBoxOfficeMovie[];
  updatedAt: string;
}

const annualBoxOfficeCache = createMemoryCache<AnnualBoxOfficeReport>({
  maxEntries: 40,
  ttlMs: 6 * 3_600_000,
  staleOnErrorMs: 48 * 3_600_000,
});

export async function getAnnualBoxOfficeReport(year: number): Promise<AnnualBoxOfficeReport> {
  return annualBoxOfficeCache.getOrLoad(`box-office:${year}`, async () => {
    const startDate = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    const endDate = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0));

    const [rows, summaryRows] = await runReadOnlyCatalogTransaction(
      prisma,
      async (runner) => {
        const list = await runner.$queryRaw<
          Array<{
            id: string;
            tmdbId: number | null;
            title: string;
            slug: string;
            posterUrl: string | null;
            releaseDate: Date | null;
            runtimeMinutes: number | null;
            mpaaRating: string | null;
            voteAverage: number | null;
            youtubeTrailerId: string | null;
            revenue: bigint;
            budget: bigint | null;
          }>
        >(Prisma.sql`
          SELECT
            "id",
            "tmdbId",
            "title",
            "slug",
            "posterUrl",
            "releaseDate",
            "runtimeMinutes",
            "mpaaRating",
            "voteAverage",
            "youtubeTrailerId",
            "revenue",
            "budget"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "revenue" IS NOT NULL
            AND "revenue" > 0
            AND "releaseDate" >= ${startDate}
            AND "releaseDate" < ${endDate}
          ORDER BY "revenue" DESC, "popularity" DESC, "id" ASC
          LIMIT 25
        `);

        const agg = await runner.$queryRaw<
          Array<{ count: number; totalGross: bigint | null; latestUpdate: Date | null }>
        >(Prisma.sql`
          SELECT
            COUNT(*)::int AS "count",
            SUM("revenue")::bigint AS "totalGross",
            MAX("updatedAt") AS "latestUpdate"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "revenue" IS NOT NULL
            AND "revenue" > 0
            AND "releaseDate" >= ${startDate}
            AND "releaseDate" < ${endDate}
        `);

        return [list, agg] as const;
      },
      { timeoutSec: 20, workMemMb: 8 },
    );

    const movies: AnnualBoxOfficeMovie[] = rows.map((row) => {
      const revenueUsd = Number(row.revenue);
      const budgetUsd = row.budget && Number(row.budget) > 0 ? Number(row.budget) : null;
      const roiMultiple =
        budgetUsd && budgetUsd >= 100_000 ? Number((revenueUsd / budgetUsd).toFixed(1)) : null;
      return {
        id: row.id,
        tmdbId: row.tmdbId,
        title: row.title,
        slug: row.slug,
        posterUrl: row.posterUrl,
        releaseDate: row.releaseDate ? new Date(row.releaseDate) : null,
        runtimeMinutes: row.runtimeMinutes,
        mpaaRating: row.mpaaRating,
        voteAverage: typeof row.voteAverage === 'number' ? row.voteAverage : null,
        youtubeTrailerId: row.youtubeTrailerId,
        revenueUsd,
        budgetUsd,
        roiMultiple,
      };
    });

    const highestRoiMovie =
      [...movies]
        .filter((m) => typeof m.roiMultiple === 'number' && m.roiMultiple > 0)
        .sort((a, b) => (b.roiMultiple || 0) - (a.roiMultiple || 0))[0] ?? null;

    const summary = summaryRows[0];
    return {
      year,
      totalTrackedMovies: Number(summary?.count || movies.length),
      combinedGrossUsd: Number(summary?.totalGross || 0),
      topMovie: movies[0] ?? null,
      highestRoiMovie,
      movies,
      updatedAt: (summary?.latestUpdate ? new Date(summary.latestUpdate) : new Date()).toISOString(),
    };
  });
}

export function formatUsdShort(amount: number): string {
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${Math.round(amount / 1_000_000).toLocaleString('en-US')}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000).toLocaleString('en-US')}K`;
  return `$${amount.toLocaleString('en-US')}`;
}
