import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { createMemoryCache } from '../memory-cache';
import { readPublicSnapshotWithAge, writePublicSnapshot } from '../public-catalog-snapshot';
import { runReadOnlyCatalogTransaction, MovieRepository } from '../repositories/MovieRepository';
import { SeoRepository } from '../repositories/SeoRepository';
import { MovieService } from './MovieService';
import { DECADE_CATALOG } from '../decade-catalog';
import { STREAMING_CATALOG } from '../streaming-catalog';
import { STUDIO_CATALOG } from '../studio-catalog';

export interface TerritoryCatalogComparisonRow {
  countryCode: string;
  countryName: string;
  countrySlug: string;
  netflix: number;
  primeVideo: number;
  disneyPlus: number;
  appleTv: number;
  max: number;
}

export interface DecadeRuntimeStatRow {
  decadeSlug: string;
  decadeLabel: string;
  movieCount: number;
  avgRuntimeMinutes: number;
  avgRating: number;
}

export interface PlatformGenreDepthRow {
  streamingSlug: string;
  streamingLabel: string;
  topGenres: Array<{ slug: string; count: number }>;
  totalAcrossTopGenres: number;
}

export interface TopBoxOfficeRow {
  title: string;
  slug: string;
  releaseYear: number | null;
  revenueUsd: number;
  budgetUsd: number | null;
  voteAverage: number | null;
}

export interface GlobalCinemaStatsReport {
  generatedAt: string;
  totalCatalogMovies: number;
  featuredIndexMovies: number;
  trackedTier1Markets: number;
  territoryMatrix: TerritoryCatalogComparisonRow[];
  decadeRuntimes: DecadeRuntimeStatRow[];
  platformGenreDepth: PlatformGenreDepthRow[];
  topStudios: Array<{ slug: string; name: string; countryLabel: string; count: number }>;
  topBoxOffice: TopBoxOfficeRow[];
  upcomingMonths: Array<{ year: number; month: number; count: number }>;
}

const REPORT_TERRITORIES = [
  { code: 'US', slug: 'us', name: 'United States' },
  { code: 'GB', slug: 'uk', name: 'United Kingdom' },
  { code: 'CA', slug: 'canada', name: 'Canada' },
  { code: 'AU', slug: 'australia', name: 'Australia' },
  { code: 'DE', slug: 'germany', name: 'Germany' },
  { code: 'FR', slug: 'france', name: 'France' },
  { code: 'JP', slug: 'japan', name: 'Japan' },
  { code: 'KR', slug: 'south-korea', name: 'South Korea' },
] as const;

const statsReportCache = createMemoryCache<GlobalCinemaStatsReport>({
  maxEntries: 1,
  ttlMs: 6 * 3_600_000,
  staleOnErrorMs: 24 * 3_600_000,
  preserveOnGlobalClear: true,
});

async function computeGlobalCinemaStatsReport(): Promise<GlobalCinemaStatsReport> {
  const [
    totalCatalogMovies,
    featuredIndexMovies,
    territoryGuides,
    facetGuides,
    studioCounts,
    upcomingMonths,
    decadeRows,
    boxOfficeRows,
  ] = await Promise.all([
    SeoRepository.countTotalPublishedReadyMovies().catch(() => 0),
    SeoRepository.countIndexableMovies().catch(() => 0),
    MovieService.getCachedIndexableStreamingTerritoryGuides().catch(() => []),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    MovieService.countStudioGroups(STUDIO_CATALOG).catch(() => new Map<string, number>()),
    MovieService.listUpcomingReleaseMonths().catch(() => []),
    runReadOnlyCatalogTransaction(
      prisma,
      (runner) =>
        runner.$queryRaw<
          Array<{ decade: number; movieCount: number; avgRuntime: number; avgRating: number }>
        >(Prisma.sql`
          SELECT
            (FLOOR(EXTRACT(YEAR FROM "releaseDate") / 10) * 10)::int AS "decade",
            COUNT(*)::int AS "movieCount",
            ROUND(AVG("runtimeMinutes")::numeric, 1)::float AS "avgRuntime",
            ROUND(AVG(CASE WHEN "voteCount" >= 25 THEN "voteAverage" END)::numeric, 2)::float AS "avgRating"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "releaseDate" IS NOT NULL
            AND "runtimeMinutes" BETWEEN 60 AND 300
            AND EXTRACT(YEAR FROM "releaseDate") >= 1950
            AND EXTRACT(YEAR FROM "releaseDate") <= EXTRACT(YEAR FROM NOW())
          GROUP BY 1
          HAVING COUNT(*) >= 25
          ORDER BY 1 DESC
        `),
      { timeoutSec: 30, workMemMb: 16, lane: 'heavy' },
    ).catch(() => []),
    runReadOnlyCatalogTransaction(
      prisma,
      (runner) =>
        runner.$queryRaw<
          Array<{
            title: string;
            slug: string;
            releaseYear: number | null;
            revenue: bigint;
            budget: bigint | null;
            voteAverage: number | null;
          }>
        >(Prisma.sql`
          SELECT
            "title",
            "slug",
            EXTRACT(YEAR FROM "releaseDate")::int AS "releaseYear",
            "revenue",
            "budget",
            "voteAverage"
          FROM "movies"
          WHERE "status" = 'PUBLISHED'
            AND "deletedAt" IS NULL
            AND "revenue" IS NOT NULL
            AND "revenue" > 0
          ORDER BY "revenue" DESC, "popularity" DESC
          LIMIT 10
        `),
      { timeoutSec: 25, workMemMb: 8, lane: 'heavy' },
    ).catch(() => []),
  ]);

  // Build Tier-1 Territory x Platform matrix from cached territory guides
  const territoryLookup = new Map<string, number>();
  for (const row of territoryGuides) {
    territoryLookup.set(`${row.streamingSlug}:${row.countryCode}`, row.count);
  }
  const territoryMatrix: TerritoryCatalogComparisonRow[] = REPORT_TERRITORIES.map((t) => ({
    countryCode: t.code,
    countryName: t.name,
    countrySlug: t.slug,
    netflix: territoryLookup.get(`netflix:${t.code}`) || 0,
    primeVideo: territoryLookup.get(`prime-video:${t.code}`) || 0,
    disneyPlus: territoryLookup.get(`disney-plus:${t.code}`) || 0,
    appleTv: territoryLookup.get(`apple-tv:${t.code}`) || 0,
    max: territoryLookup.get(`max:${t.code}`) || 0,
  }));

  // Build Decade runtime evolution rows aligned with DECADE_CATALOG
  const decadeByStart = new Map(decadeRows.map((row) => [Number(row.decade), row]));
  const decadeRuntimes: DecadeRuntimeStatRow[] = DECADE_CATALOG.map((dec) => {
    const match = decadeByStart.get(dec.startYear);
    if (!match) return null;
    return {
      decadeSlug: dec.slug,
      decadeLabel: dec.label,
      movieCount: Number(match.movieCount),
      avgRuntimeMinutes: Number(match.avgRuntime || 0),
      avgRating: Number(match.avgRating || 0),
    };
  }).filter((row): row is DecadeRuntimeStatRow => Boolean(row));

  // Build Genre Depth by major streaming platform
  const targetPlatforms = ['netflix', 'prime-video', 'disney-plus', 'apple-tv', 'max', 'hulu'];
  const platformGenreDepth: PlatformGenreDepthRow[] = targetPlatforms
    .map((slug) => {
      const platform = STREAMING_CATALOG.find((item) => item.slug === slug);
      if (!platform) return null;
      const entries = (facetGuides?.streamingGenre || [])
        .filter((row) => row.streamingSlug === slug)
        .sort((a, b) => b.count - a.count)
        .slice(0, 4);
      if (entries.length === 0) return null;
      return {
        streamingSlug: slug,
        streamingLabel: platform.label,
        topGenres: entries.map((e) => ({ slug: e.genreSlug, count: e.count })),
        totalAcrossTopGenres: entries.reduce((sum, e) => sum + e.count, 0),
      };
    })
    .filter((row): row is PlatformGenreDepthRow => Boolean(row));

  const topStudios = STUDIO_CATALOG.map((studio) => ({
    slug: studio.slug,
    name: studio.name,
    countryLabel: studio.countryLabel,
    count: studioCounts.get(studio.slug) || 0,
  }))
    .filter((s) => s.count >= 10)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const topBoxOffice: TopBoxOfficeRow[] = boxOfficeRows.map((row) => ({
    title: row.title,
    slug: row.slug,
    releaseYear: row.releaseYear ? Number(row.releaseYear) : null,
    revenueUsd: Number(row.revenue),
    budgetUsd: row.budget ? Number(row.budget) : null,
    voteAverage: typeof row.voteAverage === 'number' ? row.voteAverage : null,
  }));

  return {
    generatedAt: new Date().toISOString(),
    totalCatalogMovies,
    featuredIndexMovies,
    trackedTier1Markets: 26,
    territoryMatrix,
    decadeRuntimes,
    platformGenreDepth,
    topStudios,
    topBoxOffice,
    upcomingMonths: upcomingMonths.slice(0, 12).map((m) => ({
      year: m.year,
      month: m.month,
      count: m.count,
    })),
  };
}

const STATS_REPORT_SNAPSHOT_KEY = 'global-cinema-stats-v1';
const STATS_REPORT_FRESH_TTL_MS = 6 * 3_600_000;
const STATS_REPORT_DISK_MAX_AGE_MS = 7 * 24 * 3_600_000;

function isValidStatsReport(value: unknown): value is GlobalCinemaStatsReport {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.generatedAt === 'string' &&
    typeof c.totalCatalogMovies === 'number' &&
    Array.isArray(c.territoryMatrix) &&
    Array.isArray(c.decadeRuntimes) &&
    Array.isArray(c.topBoxOffice)
  );
}

const STATS_SWR_KEY = '__movieflixGlobalCinemaStatsSwr';
function getStatsSwrState(): { inFlight: Promise<GlobalCinemaStatsReport | null> | null } {
  const g = globalThis as typeof globalThis & {
    [STATS_SWR_KEY]?: { inFlight: Promise<GlobalCinemaStatsReport | null> | null };
  };
  if (!g[STATS_SWR_KEY]) g[STATS_SWR_KEY] = { inFlight: null };
  return g[STATS_SWR_KEY]!;
}

function triggerStatsReportRefresh(): Promise<GlobalCinemaStatsReport | null> {
  const swr = getStatsSwrState();
  if (swr.inFlight) return swr.inFlight;
  const task = computeGlobalCinemaStatsReport()
    .then(async (fresh) => {
      statsReportCache.set(STATS_REPORT_SNAPSHOT_KEY, fresh, STATS_REPORT_FRESH_TTL_MS);
      if (fresh.totalCatalogMovies > 0) {
        await writePublicSnapshot(STATS_REPORT_SNAPSHOT_KEY, fresh).catch(() => undefined);
      }
      return fresh;
    })
    .catch(() => null)
    .finally(() => {
      if (swr.inFlight === task) swr.inFlight = null;
    });
  swr.inFlight = task;
  return task;
}

export class StatsReportService {
  static async getGlobalCinemaStatsReport(): Promise<GlobalCinemaStatsReport> {
    const cached = statsReportCache.get(STATS_REPORT_SNAPSHOT_KEY);
    if (cached) return cached;

    const disk = await readPublicSnapshotWithAge(
      STATS_REPORT_SNAPSHOT_KEY,
      isValidStatsReport,
      STATS_REPORT_DISK_MAX_AGE_MS,
    );
    if (disk) {
      const remainingMs = Math.max(60_000, STATS_REPORT_FRESH_TTL_MS - disk.ageMs);
      statsReportCache.set(STATS_REPORT_SNAPSHOT_KEY, disk.data, remainingMs);
      if (disk.ageMs > STATS_REPORT_FRESH_TTL_MS) {
        void triggerStatsReportRefresh();
      }
      return disk.data;
    }

    return statsReportCache.getOrLoad(STATS_REPORT_SNAPSHOT_KEY, async () => {
      const fresh = await computeGlobalCinemaStatsReport();
      if (fresh.totalCatalogMovies > 0) {
        await writePublicSnapshot(STATS_REPORT_SNAPSHOT_KEY, fresh).catch(() => undefined);
      }
      return fresh;
    });
  }
}

// Re-export repository reference for tests
export { MovieRepository };
