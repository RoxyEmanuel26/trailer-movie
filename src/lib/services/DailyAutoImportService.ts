import http from 'node:http';
import { revalidatePath, revalidateTag } from 'next/cache';
import { importQueueWorker, type ImportWorkerSummary } from '../jobs/ImportQueueWorker';
import type { ImportThroughput } from '../jobs/throughput';
import { ImportRepository } from '../repositories/ImportRepository';
import { MovieRepository } from '../repositories/MovieRepository';
import { ImportBatchService, computeDailyDiscoveryWindow } from './ImportBatchService';
import { SeoGrowthService, type DailySeoMaintenanceResult } from './SeoGrowthService';
import { readPublicSnapshotWithAge, writePublicSnapshot } from '../public-catalog-snapshot';
import { clearAllPublicMemoryCaches } from '../memory-cache';
import { HOMEPAGE_CATALOG_TAG } from '../homepage-cache';
import { coreIndexNowPaths, submitIndexNowUrls } from '../indexnow';
import { isAllowedRevalidationPath } from '../revalidation';
import { absoluteUrl } from '../site-config';
import { logger } from '../logger';
import { syncTmdbTrendingWithDatabase } from '../tmdb/trending';

export const AUTO_IMPORT_STATE_SNAPSHOT_KEY = 'auto-import-state';
const AUTO_IMPORT_STATE_MAX_AGE_MS = 365 * 24 * 3_600_000;

/**
 * Ultra-gentle concurrency profile designed for NuraHost 150% CPU / 3 GiB RAM containers.
 * Consumes at most 1–2 PostgreSQL pool slots out of 20 so public traffic and crawlers
 * never suffer pool starvation or CFS CPU throttling.
 */
export const GENTLE_SERVER_THROUGHPUT: ImportThroughput = {
  movieBatchSize: 5,
  personBatchSize: 8,
  movieConcurrency: 1,
  personConcurrency: 2,
};

export type AutoImportMode = 'daily' | 'drain' | 'manual';

export interface AutoImportConfig {
  enabled: boolean;
  hourUtc: number;
  lookbackDays: number;
  lookaheadDays: number;
  country: string | undefined;
  releasedDraftLimit: number;
  maxMoviesPerRun: number;
  maxPersonsPerRun: number;
  maxDurationMs: number;
  interBatchDelayMs: number;
}

export interface AutoImportCycleSummary {
  mode: AutoImportMode;
  skipped: boolean;
  reason?: 'already_running' | 'idle' | 'disabled' | 'missing_tmdb_token';
  startedAt: string;
  completedAt: string;
  durationMs: number;
  discoveryWindow: { startDate: string; endDate: string; country: string | null } | null;
  batchCreated: boolean;
  releasedDraftsQueued: number;
  cycles: number;
  claimed: number;
  completed: number;
  skippedJobs: number;
  partial: number;
  failed: number;
  discoveryPagesProcessed: number;
  publishedMovieCount: number;
  remainingJobs: number;
  remainingDiscoveryBatches: number;
  budgetReached: boolean;
  seo: {
    ran: boolean;
    upcomingPromoted: number;
    franchisesActivated: number;
    indexNowSubmitted: number;
    indexNowOk: boolean;
    sitemapRefreshTriggered: boolean;
    revalidatedPathCount: number;
  };
  revalidationPaths: string[];
  error: string | null;
}

export interface AutoImportPersistedState {
  lastDailyDate: string | null;
  lastRunAt: string | null;
  lastCompletedAt: string | null;
  lastMode: AutoImportMode | null;
  lastError: string | null;
  nextRetryAfterAt?: string | null;
  lastSummary: AutoImportCycleSummary | null;
}

export interface AutoImportStatusSnapshot {
  enabled: boolean;
  inProgress: boolean;
  dailyDue: boolean;
  currentSlotDate: string;
  nextScheduledRunAt: string;
  config: AutoImportConfig;
  state: AutoImportPersistedState;
}

export interface AutoImportDeps {
  now: () => Date;
  pause: (ms: number) => Promise<void>;
  measureEventLoopLagMs: () => Promise<number>;
  readState: () => Promise<AutoImportPersistedState | null>;
  writeState: (state: AutoImportPersistedState) => Promise<void>;
  recoverQueues: () => Promise<void>;
  getWorkerState: () => Promise<{ remaining: number; ready: number }>;
  getDiscoveryState: () => Promise<{ remaining: number; ready: number; nextRunAt: Date | null }>;
  createDailyBatch: (input: { startDate: string; endDate: string; country?: string }) => Promise<{ created: boolean }>;
  enqueueNewlyReleasedDrafts: (limit: number) => Promise<{ candidates: number; queued: number }>;
  syncTmdbTrending?: () => Promise<{
    total: number;
    updated: number;
    queued: number;
    decayed?: number;
    updatedPaths?: string[];
  }>;
  processBatch: (throughput: ImportThroughput) => Promise<ImportWorkerSummary>;
  runSeoMaintenance: () => Promise<DailySeoMaintenanceResult>;
  submitIndexNow: (urls: string[]) => Promise<{ submitted: number; ok: boolean }>;
  cleanupCompletedJobs: (retentionDays: number) => Promise<void>;
  hasTmdbToken?: () => boolean;
  revalidateCatalog: (
    paths: string[],
    refreshSitemaps: boolean,
  ) =>
    | { revalidatedCount: number; sitemapTriggered: boolean }
    | Promise<{ revalidatedCount: number; sitemapTriggered: boolean }>;
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function getAutoImportConfig(
  env: Record<string, string | undefined> = process.env,
): AutoImportConfig {
  const rawCountry = env.AUTO_IMPORT_COUNTRY?.trim().toUpperCase();
  const country = rawCountry && /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : undefined;
  return {
    enabled: env.ENABLE_AUTO_DAILY_IMPORT === 'true',
    hourUtc: parseBoundedInt(env.AUTO_IMPORT_HOUR_UTC, 20, 0, 23), // 20:00 UTC = 03:00 WIB
    lookbackDays: parseBoundedInt(env.AUTO_IMPORT_LOOKBACK_DAYS, 3, 0, 60),
    lookaheadDays: parseBoundedInt(env.AUTO_IMPORT_LOOKAHEAD_DAYS, 14, 0, 90),
    country,
    releasedDraftLimit: parseBoundedInt(env.AUTO_IMPORT_RELEASED_DRAFT_LIMIT, 150, 0, 500),
    maxMoviesPerRun: parseBoundedInt(env.AUTO_IMPORT_MAX_MOVIES_PER_RUN, 150, 5, 500),
    maxPersonsPerRun: parseBoundedInt(env.AUTO_IMPORT_MAX_PERSONS_PER_RUN, 240, 5, 800),
    maxDurationMs: parseBoundedInt(env.AUTO_IMPORT_MAX_DURATION_MS, 20 * 60_000, 30_000, 30 * 60_000),
    interBatchDelayMs: parseBoundedInt(env.AUTO_IMPORT_INTER_BATCH_DELAY_MS, 2_000, 200, 10_000),
  };
}

/**
 * Computes the active daily schedule slot key (`YYYY-MM-DD`) shifted by `hourUtc`.
 * Example for `hourUtc = 20` (03:00 WIB):
 * - 2026-12-06 19:59 UTC -> slot `2026-12-05`
 * - 2026-12-06 20:00 UTC -> slot `2026-12-06` (new slot opens)
 * - 2026-12-07 01:00 UTC (after downtime/restart) -> still slot `2026-12-06` (auto catch-up once)
 */
export function computeScheduleSlotDate(hourUtc: number, now = new Date()): string {
  const safeHour = Math.max(0, Math.min(23, Math.floor(hourUtc)));
  return new Date(now.getTime() - safeHour * 3_600_000).toISOString().slice(0, 10);
}

export function computeNextScheduledRunIso(
  state: AutoImportPersistedState | null,
  hourUtc: number,
  now = new Date(),
): string {
  const safeHour = Math.max(0, Math.min(23, Math.floor(hourUtc)));
  const currentSlot = computeScheduleSlotDate(safeHour, now);
  const [y, m, d] = currentSlot.split('-').map(Number);
  const slotStartMs = Date.UTC(y, m - 1, d, safeHour, 0, 0);

  if (state?.nextRetryAfterAt) {
    const retryMs = Date.parse(state.nextRetryAfterAt);
    if (Number.isFinite(retryMs) && retryMs > now.getTime() && state.lastDailyDate !== currentSlot) {
      return new Date(retryMs).toISOString();
    }
  }

  if (!state?.lastDailyDate) {
    const minutesSinceSlotStart = (now.getTime() - slotStartMs) / 60_000;
    if (minutesSinceSlotStart >= 0 && minutesSinceSlotStart < 120) {
      return now.toISOString();
    }
    return new Date(Date.UTC(y, m - 1, d + 1, safeHour, 0, 0)).toISOString();
  }

  const offsetDays = state.lastDailyDate === currentSlot ? 1 : 0;
  const targetMs = Date.UTC(y, m - 1, d + offsetDays, safeHour, 0, 0);
  if (offsetDays === 0 && targetMs <= now.getTime()) {
    // Current slot is due now (will fire on next scheduler tick)
    return now.toISOString();
  }
  return new Date(targetMs).toISOString();
}

export function isDailyAutoImportDue(
  state: AutoImportPersistedState | null,
  hourUtc: number,
  now = new Date(),
): boolean {
  const safeHour = Math.max(0, Math.min(23, Math.floor(hourUtc)));
  const currentSlot = computeScheduleSlotDate(safeHour, now);
  if (state?.nextRetryAfterAt) {
    const retryMs = Date.parse(state.nextRetryAfterAt);
    if (Number.isFinite(retryMs) && retryMs > now.getTime()) {
      return false;
    }
  }
  if (!state?.lastDailyDate) {
    // On brand-new first boot with no prior run history, wait for the scheduled
    // daily window (first 2 hours from `hourUtc`) instead of immediately firing
    // a 20-minute cycle during peak daytime traffic.
    const [y, m, d] = currentSlot.split('-').map(Number);
    const slotStartMs = Date.UTC(y, m - 1, d, safeHour, 0, 0);
    const minutesSinceSlotStart = (now.getTime() - slotStartMs) / 60_000;
    return minutesSinceSlotStart >= 0 && minutesSinceSlotStart < 120;
  }
  return state.lastDailyDate !== currentSlot;
}

function coerceIsoString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  return null;
}

function isValidPersistedState(value: unknown): value is AutoImportPersistedState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const validDateField = (v: unknown) =>
    v === null || v === undefined || typeof v === 'string' || (v instanceof Date && Number.isFinite(v.getTime()));
  return (
    (candidate.lastDailyDate === null || typeof candidate.lastDailyDate === 'string') &&
    validDateField(candidate.lastRunAt) &&
    validDateField(candidate.lastCompletedAt)
  );
}

function normalizePersistedState(raw: AutoImportPersistedState): AutoImportPersistedState {
  const rawSummary = raw.lastSummary;
  const lastSummary = rawSummary
    ? {
        ...rawSummary,
        startedAt: coerceIsoString(rawSummary.startedAt) ?? new Date(0).toISOString(),
        completedAt: coerceIsoString(rawSummary.completedAt) ?? new Date(0).toISOString(),
      }
    : null;
  return {
    lastDailyDate: raw.lastDailyDate ?? null,
    lastRunAt: coerceIsoString(raw.lastRunAt),
    lastCompletedAt: coerceIsoString(raw.lastCompletedAt),
    lastMode: raw.lastMode ?? null,
    lastError: raw.lastError ?? null,
    nextRetryAfterAt: coerceIsoString(raw.nextRetryAfterAt),
    lastSummary,
  };
}

const EMPTY_STATE: AutoImportPersistedState = {
  lastDailyDate: null,
  lastRunAt: null,
  lastCompletedAt: null,
  lastMode: null,
  lastError: null,
  nextRetryAfterAt: null,
  lastSummary: null,
};

function postLoopbackRevalidate(payload: {
  scope: 'catalog';
  paths: string[];
  refreshSitemaps: boolean;
  submitIndexNow: boolean;
  clearHeavyCaches: boolean;
}): Promise<{ revalidatedCount: number; sitemapTriggered: boolean }> {
  const secret = process.env.REVALIDATION_SECRET;
  if (!secret) return Promise.resolve({ revalidatedCount: 0, sitemapTriggered: false });
  const port = Number(process.env.PORT || process.env.SERVER_PORT || '5060');
  const originSecret = process.env.ORIGIN_GATE_SECRET || '';
  let hostHeader = 'www.movieflix.site';
  try {
    hostHeader = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://www.movieflix.site').host;
  } catch {
    // fallback default
  }
  const bodyStr = JSON.stringify(payload);
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/internal/revalidate',
        method: 'POST',
        headers: {
          Host: hostHeader,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
          Authorization: `Bearer ${secret}`,
          ...(originSecret ? { 'x-movieflix-origin-token': originSecret } : {}),
        },
        timeout: 15_000,
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          if (raw.length < 32_768) raw += chunk;
        });
        res.on('error', () => resolve({ revalidatedCount: 0, sitemapTriggered: false }));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(raw) as { paths?: unknown[]; sitemapRefreshAuthorized?: boolean };
            resolve({
              revalidatedCount: Array.isArray(parsed.paths) ? parsed.paths.length : 0,
              sitemapTriggered: Boolean(parsed.sitemapRefreshAuthorized),
            });
          } catch {
            resolve({ revalidatedCount: 0, sitemapTriggered: false });
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ revalidatedCount: 0, sitemapTriggered: false });
    });
    req.on('error', () => resolve({ revalidatedCount: 0, sitemapTriggered: false }));
    req.write(bodyStr);
    req.end();
  });
}

async function defaultRevalidateCatalog(paths: string[], refreshSitemaps: boolean) {
  // Refresh the compact PUBLISHED-only streaming Materialized Views concurrently (zero read locks)
  // before soft-expiring catalog caches so streaming hubs & sitemaps reflect newly published titles.
  if (refreshSitemaps || paths.length > 0) {
    await MovieRepository.refreshPublicProviderViews().catch(() => false);
  }
  // Preserve 60-minute heavy site-wide aggregate caches (`preserveOnGlobalClear: true`)
  // and soft-expire SWR catalog caches (`softExpire: true`) so post-import crawlers trigger fresh
  // refreshes while retaining 2-hour stale fallback protection against transient DB load.
  clearAllPublicMemoryCaches({ softExpire: true });
  const revalidated = new Set<string>();
  let sitemapTriggered = false;

  const safeRevalidate = (target: string, type: 'page' | 'layout' = 'page') => {
    try {
      revalidatePath(target, type);
      revalidated.add(target);
    } catch {
      // Ignore outside Next.js server request context (e.g. unit tests / CLI)
    }
  };

  try {
    revalidateTag(HOMEPAGE_CATALOG_TAG, { expire: 0 });
  } catch {
    // Ignore outside Next.js server request context
  }

  safeRevalidate('/');
  safeRevalidate('/opengraph-image', 'page');
  safeRevalidate('/movies', 'layout');
  safeRevalidate('/upcoming', 'layout');
  safeRevalidate('/collections');
  safeRevalidate('/collection', 'layout');
  safeRevalidate('/studios');
  safeRevalidate('/studio', 'layout');
  safeRevalidate('/themes');
  safeRevalidate('/theme', 'layout');
  safeRevalidate('/genres');
  safeRevalidate('/genre', 'layout');
  safeRevalidate('/countries');
  safeRevalidate('/origin', 'layout');
  safeRevalidate('/years');
  safeRevalidate('/year', 'layout');
  safeRevalidate('/streaming', 'layout');
  safeRevalidate('/popular', 'layout');
  safeRevalidate('/popular/trending');
  safeRevalidate('/decade', 'layout');
  safeRevalidate('/feed.xml');
  safeRevalidate('/llms.txt');
  safeRevalidate('/llms-full.txt');
  safeRevalidate('/in-theaters');
  safeRevalidate('/stats');

  for (const p of paths.slice(0, 250)) {
    if (isAllowedRevalidationPath(p)) {
      safeRevalidate(p);
    }
  }

  if (refreshSitemaps) {
    safeRevalidate('/sitemap.xml');
    safeRevalidate('/sitemaps', 'layout');
    const trigger = (globalThis as { __movieflixTriggerSitemapRefresh?: () => void })
      .__movieflixTriggerSitemapRefresh;
    if (typeof trigger === 'function') {
      trigger();
      sitemapTriggered = true;
    }
  }

  // If called asynchronously outside a Next.js request store (e.g. background admin manual trigger),
  // revalidatePath throws and revalidated.size stays 0; await a local loopback call with Host header
  // and `submitIndexNow: false` so IndexNow is never sent twice.
  if (revalidated.size === 0 && process.env.REVALIDATION_SECRET && process.env.NODE_ENV === 'production') {
    const allowedPaths = paths.filter((p) => isAllowedRevalidationPath(p)).slice(0, 250);
    const loopbackRes = await postLoopbackRevalidate({
      scope: 'catalog',
      paths: allowedPaths,
      refreshSitemaps,
      submitIndexNow: false,
      clearHeavyCaches: true,
    });
    return {
      revalidatedCount: loopbackRes.revalidatedCount,
      sitemapTriggered: sitemapTriggered || loopbackRes.sitemapTriggered,
    };
  }

  return { revalidatedCount: revalidated.size, sitemapTriggered };
}

function defaultMeasureEventLoopLagMs(): Promise<number> {
  const start = Date.now();
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(Math.max(0, Date.now() - start - 50));
    }, 50);
  });
}

function createDefaultDeps(): AutoImportDeps {
  return {
    now: () => new Date(),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    measureEventLoopLagMs: defaultMeasureEventLoopLagMs,
    readState: async () => {
      const snap = await readPublicSnapshotWithAge(
        AUTO_IMPORT_STATE_SNAPSHOT_KEY,
        isValidPersistedState,
        AUTO_IMPORT_STATE_MAX_AGE_MS,
        { reviveDates: false },
      );
      return snap ? normalizePersistedState(snap.data) : null;
    },
    writeState: async (state) => {
      await writePublicSnapshot(AUTO_IMPORT_STATE_SNAPSHOT_KEY, state);
    },
    recoverQueues: async () => {
      // Run lightweight lease/stuck recovery first (at most 2 pool slots), then
      // targeted misclassified-error recovery sequentially to stay gentle on the DB pool.
      await Promise.all([
        ImportRepository.recoverExpiredLeases(),
        ImportBatchService.recoverStuck(),
      ]);
      await ImportRepository.recoverMisclassifiedTimeouts();
      await ImportRepository.recoverMisclassifiedDictionaryRaces();
      await ImportBatchService.recoverMisclassifiedTransactionTimeouts();
    },
    getWorkerState: () => ImportRepository.getWorkerState(),
    getDiscoveryState: () => ImportBatchService.getWorkState(),
    createDailyBatch: (input) => ImportBatchService.createIfNotDuplicateToday(input),
    enqueueNewlyReleasedDrafts: (limit) =>
      ImportRepository.enqueueNewlyReleasedDrafts({ limit, staleHours: 48, lookbackDays: 365 }),
    syncTmdbTrending: () => syncTmdbTrendingWithDatabase(),
    processBatch: (throughput) => importQueueWorker.processNextBatch({ throughput }),
    runSeoMaintenance: () => SeoGrowthService.runDailyMaintenance({ dryRun: false, submitIndexNow: false }),
    submitIndexNow: (urls) => submitIndexNowUrls(urls),
    cleanupCompletedJobs: async (retentionDays) => {
      await ImportRepository.cleanupCompleted(retentionDays);
    },
    revalidateCatalog: defaultRevalidateCatalog,
  };
}

const IN_FLIGHT_RUN_KEY = '__movieflixDailyAutoImportInFlight';
const ACTIVE_FLAG_KEY = '__movieflixDailyAutoImportActive';
const FAILURE_BACKOFF_MS = 60 * 60_000;

function getGlobalInFlightRun(): Promise<AutoImportCycleSummary> | null {
  return (globalThis as typeof globalThis & { [IN_FLIGHT_RUN_KEY]?: Promise<AutoImportCycleSummary> | null })[
    IN_FLIGHT_RUN_KEY
  ] ?? null;
}

function setGlobalInFlightRun(value: Promise<AutoImportCycleSummary> | null) {
  const g = globalThis as typeof globalThis & {
    [IN_FLIGHT_RUN_KEY]?: Promise<AutoImportCycleSummary> | null;
    [ACTIVE_FLAG_KEY]?: boolean;
  };
  g[IN_FLIGHT_RUN_KEY] = value;
  g[ACTIVE_FLAG_KEY] = value !== null;
}

export class DailyAutoImportService {
  static isRunning(): boolean {
    return getGlobalInFlightRun() !== null;
  }

  static async readState(): Promise<AutoImportPersistedState> {
    const snap = await readPublicSnapshotWithAge(
      AUTO_IMPORT_STATE_SNAPSHOT_KEY,
      isValidPersistedState,
      AUTO_IMPORT_STATE_MAX_AGE_MS,
      { reviveDates: false },
    );
    return snap ? normalizePersistedState(snap.data) : { ...EMPTY_STATE };
  }

  static async getStatus(
    env: Record<string, string | undefined> = process.env,
    now = new Date(),
  ): Promise<AutoImportStatusSnapshot> {
    const config = getAutoImportConfig(env);
    const state = await this.readState();
    const currentSlotDate = computeScheduleSlotDate(config.hourUtc, now);
    return {
      enabled: config.enabled,
      inProgress: this.isRunning(),
      dailyDue: isDailyAutoImportDue(state, config.hourUtc, now),
      currentSlotDate,
      nextScheduledRunAt: computeNextScheduledRunIso(state, config.hourUtc, now),
      config,
      state,
    };
  }

  static async runCycle(options: {
    mode?: AutoImportMode;
    config?: Partial<AutoImportConfig>;
    deps?: Partial<AutoImportDeps>;
  } = {}): Promise<AutoImportCycleSummary> {
    const mode: AutoImportMode = options.mode ?? 'daily';
    const deps: AutoImportDeps = { ...createDefaultDeps(), ...options.deps };
    const startedDate = deps.now();
    const startedAtIso = startedDate.toISOString();

    if (getGlobalInFlightRun()) {
      return {
        mode,
        skipped: true,
        reason: 'already_running',
        startedAt: startedAtIso,
        completedAt: startedAtIso,
        durationMs: 0,
        discoveryWindow: null,
        batchCreated: false,
        releasedDraftsQueued: 0,
        cycles: 0,
        claimed: 0,
        completed: 0,
        skippedJobs: 0,
        partial: 0,
        failed: 0,
        discoveryPagesProcessed: 0,
        publishedMovieCount: 0,
        remainingJobs: 0,
        remainingDiscoveryBatches: 0,
        budgetReached: false,
        seo: {
          ran: false,
          upcomingPromoted: 0,
          franchisesActivated: 0,
          indexNowSubmitted: 0,
          indexNowOk: false,
          sitemapRefreshTriggered: false,
          revalidatedPathCount: 0,
        },
        revalidationPaths: [],
        error: null,
      };
    }

    const baseConfig = getAutoImportConfig();
    const config: AutoImportConfig = { ...baseConfig, ...options.config };

    const task = (async (): Promise<AutoImportCycleSummary> => {
      const startMs = startedDate.getTime();
      const prevState = (await deps.readState().catch(() => null)) ?? { ...EMPTY_STATE };

      let discoveryWindow: { startDate: string; endDate: string; country: string | null } | null = null;
      let batchCreated = false;
      let releasedDraftsQueued = 0;
      let cycles = 0;
      let claimed = 0;
      let completed = 0;
      let skippedJobs = 0;
      let partial = 0;
      let failed = 0;
      let discoveryPagesProcessed = 0;
      let remainingJobs = 0;
      let remainingDiscoveryBatches = 0;
      let budgetReached = false;
      let fatalError: string | null = null;
      let trendingUpdatedCount = 0;
      const publishedMoviePaths = new Set<string>();
      const trendingUpdatedPaths = new Set<string>();

      try {
        // Fast idle exit for periodic drain ticks when no manual, stuck, or deferred work exists.
        if (mode === 'drain') {
          const [ws, ds] = await Promise.all([deps.getWorkerState(), deps.getDiscoveryState()]);
          if (ws.remaining === 0 && ws.ready === 0 && ds.ready === 0 && ds.remaining === 0) {
            const doneDate = deps.now();
            return {
              mode,
              skipped: true,
              reason: 'idle',
              startedAt: startedAtIso,
              completedAt: doneDate.toISOString(),
              durationMs: Math.max(0, doneDate.getTime() - startMs),
              discoveryWindow: null,
              batchCreated: false,
              releasedDraftsQueued: 0,
              cycles: 0,
              claimed: 0,
              completed: 0,
              skippedJobs: 0,
              partial: 0,
              failed: 0,
              discoveryPagesProcessed: 0,
              publishedMovieCount: 0,
              remainingJobs: ws.remaining,
              remainingDiscoveryBatches: ds.remaining,
              budgetReached: false,
              seo: {
                ran: false,
                upcomingPromoted: 0,
                franchisesActivated: 0,
                indexNowSubmitted: 0,
                indexNowOk: false,
                sitemapRefreshTriggered: false,
                revalidatedPathCount: 0,
              },
              revalidationPaths: [],
              error: null,
            };
          }
        }

        const hasToken = options.deps?.hasTmdbToken
          ? options.deps.hasTmdbToken()
          : options.deps?.processBatch
            ? true
            : Boolean(process.env.TMDB_ACCESS_TOKEN?.trim());
        if (!hasToken) {
          const msg = 'TMDB_ACCESS_TOKEN is not configured on the server; auto-import aborted safely without modifying queue.';
          const doneDate = deps.now();
          const missingSummary: AutoImportCycleSummary = {
            mode,
            skipped: true,
            reason: 'missing_tmdb_token',
            startedAt: startedAtIso,
            completedAt: doneDate.toISOString(),
            durationMs: Math.max(0, doneDate.getTime() - startMs),
            discoveryWindow: null,
            batchCreated: false,
            releasedDraftsQueued: 0,
            cycles: 0,
            claimed: 0,
            completed: 0,
            skippedJobs: 0,
            partial: 0,
            failed: 0,
            discoveryPagesProcessed: 0,
            publishedMovieCount: 0,
            remainingJobs: 0,
            remainingDiscoveryBatches: 0,
            budgetReached: false,
            seo: {
              ran: false,
              upcomingPromoted: 0,
              franchisesActivated: 0,
              indexNowSubmitted: 0,
              indexNowOk: false,
              sitemapRefreshTriggered: false,
              revalidatedPathCount: 0,
            },
            revalidationPaths: [],
            error: msg,
          };
          await deps
            .writeState({
              ...prevState,
              lastRunAt: startedAtIso,
              lastMode: mode,
              lastError: msg,
              nextRetryAfterAt: new Date(doneDate.getTime() + FAILURE_BACKOFF_MS).toISOString(),
              lastSummary: missingSummary,
            })
            .catch(() => undefined);
          return missingSummary;
        }

        await deps.recoverQueues();

        // Step 1: Daily rolling TMDB discovery + newly released draft refresh
        if (mode === 'daily' || mode === 'manual') {
          const window = computeDailyDiscoveryWindow(
            deps.now(),
            config.lookbackDays,
            config.lookaheadDays,
          );
          discoveryWindow = {
            startDate: window.startDate,
            endDate: window.endDate,
            country: config.country ?? null,
          };

          const batchRes = await deps.createDailyBatch({
            startDate: window.startDate,
            endDate: window.endDate,
            country: config.country,
          });
          batchCreated = batchRes.created;

          if (config.releasedDraftLimit > 0) {
            const draftRes = await deps.enqueueNewlyReleasedDrafts(config.releasedDraftLimit);
            releasedDraftsQueued = draftRes.queued;
          }

          const shouldRunTrendingSync =
            Boolean(options.deps?.syncTmdbTrending) || !options.deps?.processBatch;
          if (shouldRunTrendingSync && deps.syncTmdbTrending) {
            try {
              const trendingSync = await deps.syncTmdbTrending();
              trendingUpdatedCount = trendingSync.updated || 0;
              if (Array.isArray(trendingSync.updatedPaths)) {
                for (const p of trendingSync.updatedPaths) {
                  trendingUpdatedPaths.add(p);
                }
              }
              logger.info(
                { trendingSync },
                '[DailyAutoImportService] Synced TMDB trending snapshot, popularity metrics & missing queue items',
              );
            } catch (trendingError) {
              logger.warn(
                { err: trendingError },
                '[DailyAutoImportService] TMDB trending sync failed (non-fatal; continuing daily cycle)',
              );
            }
          }
        }

        // Step 2: Gentle micro-batch draining bounded by time + item budget + event-loop lag guard
        let noProgressStreak = 0;
        let highLagYields = 0;
        let moviesBudgetUsed = 0;
        let personsBudgetUsed = 0;
        let loopTransientError: string | null = null;

        while (true) {
          const elapsed = deps.now().getTime() - startMs;
          const remainingMoviesBudget = Math.max(0, config.maxMoviesPerRun - moviesBudgetUsed);
          const remainingPersonsBudget = Math.max(0, config.maxPersonsPerRun - personsBudgetUsed);
          if (
            elapsed >= config.maxDurationMs ||
            (remainingMoviesBudget === 0 && remainingPersonsBudget === 0)
          ) {
            budgetReached = true;
            break;
          }

          // Self-throttle when the container event loop is busy serving public traffic
          const lagMs = await deps.measureEventLoopLagMs();
          if (lagMs > 250) {
            highLagYields += 1;
            if (highLagYields >= 3) {
              budgetReached = true;
              break;
            }
            await deps.pause(Math.min(5_000, config.interBatchDelayMs * 2));
            continue;
          }
          highLagYields = 0;

          const batchThroughput: ImportThroughput = {
            movieBatchSize: Math.min(GENTLE_SERVER_THROUGHPUT.movieBatchSize, remainingMoviesBudget),
            personBatchSize: Math.min(GENTLE_SERVER_THROUGHPUT.personBatchSize, remainingPersonsBudget),
            movieConcurrency: GENTLE_SERVER_THROUGHPUT.movieConcurrency,
            personConcurrency: GENTLE_SERVER_THROUGHPUT.personConcurrency,
          };

          let batchSummary: ImportWorkerSummary;
          try {
            batchSummary = await deps.processBatch(batchThroughput);
          } catch (batchErr) {
            // Preserve SEO cascade for movies already published earlier in this cycle.
            if (publishedMoviePaths.size > 0 || completed > 0) {
              loopTransientError = batchErr instanceof Error ? batchErr.message : String(batchErr);
              logger.warn({ err: batchErr, cycles }, '[DailyAutoImport] Batch loop stopped early; running SEO cascade for published items');
              break;
            }
            throw batchErr;
          }

          cycles += 1;
          claimed += batchSummary.claimed;
          completed += batchSummary.completed;
          skippedJobs += batchSummary.skipped;
          partial += batchSummary.partial;
          failed += batchSummary.failed;
          if (batchSummary.discoveryProcessed) discoveryPagesProcessed += 1;
          remainingJobs = batchSummary.remaining;
          remainingDiscoveryBatches = batchSummary.discoveryRemaining;

          // Accurate per-entity budget accounting (falling back conservatively for mock summaries)
          const movieShare =
            typeof batchSummary.movieClaimed === 'number'
              ? batchSummary.movieClaimed
              : Math.min(batchThroughput.movieBatchSize, batchSummary.claimed);
          const personShare =
            typeof batchSummary.personClaimed === 'number'
              ? batchSummary.personClaimed
              : Math.max(0, batchSummary.claimed - movieShare);
          moviesBudgetUsed += movieShare;
          personsBudgetUsed += personShare;

          if (batchSummary.completedMoviePaths?.length) {
            for (const p of batchSummary.completedMoviePaths) {
              if (publishedMoviePaths.size < 400) publishedMoviePaths.add(p);
            }
          }

          const queueDrained =
            !batchSummary.busy &&
            batchSummary.readyRemaining === 0 &&
            !batchSummary.discoveryProcessed &&
            batchSummary.discoveryRemaining === 0;
          if (queueDrained) {
            break;
          }

          if (!batchSummary.busy) {
            const madeProgress = batchSummary.claimed > 0 || batchSummary.discoveryProcessed;
            noProgressStreak = madeProgress ? 0 : noProgressStreak + 1;
            if (noProgressStreak >= 5) {
              break;
            }
          }

          await deps.pause(config.interBatchDelayMs);
        }

        // Step 3: Post-import Auto-SEO Cascade (upcoming promotion, franchise activation, cache/sitemap refresh, batched IndexNow)
        const allJobsFailed = claimed > 0 && failed === claimed && completed === 0 && partial === 0;
        const shouldRunSeo =
          !allJobsFailed &&
          (mode === 'daily' ||
            mode === 'manual' ||
            publishedMoviePaths.size > 0 ||
            trendingUpdatedCount > 0);

        let seoRan = false;
        let upcomingPromoted = 0;
        let franchisesActivated = 0;
        let indexNowSubmitted = 0;
        let indexNowOk = false;
        let sitemapRefreshTriggered = false;
        let revalidatedPathCount = 0;
        const revalidationPaths = new Set<string>([
          ...publishedMoviePaths,
          ...trendingUpdatedPaths,
        ]);

        if (shouldRunSeo) {
          seoRan = true;
          const seoRes = await deps.runSeoMaintenance();
          upcomingPromoted = seoRes.upcoming.promotedCount;
          franchisesActivated = seoRes.franchises.updatedCount;
          for (const p of seoRes.upcoming.promotedPaths) revalidationPaths.add(p);
          for (const p of seoRes.franchises.updatedPaths) revalidationPaths.add(p);

          const hasCatalogChanges =
            publishedMoviePaths.size > 0 ||
            trendingUpdatedCount > 0 ||
            upcomingPromoted > 0 ||
            franchisesActivated > 0;

          const revalRes = await deps.revalidateCatalog(
            Array.from(revalidationPaths),
            hasCatalogChanges || mode === 'daily',
          );
          revalidatedPathCount = revalRes.revalidatedCount;
          sitemapRefreshTriggered = revalRes.sitemapTriggered || seoRes.sitemapRefreshTriggered;

          const derivedMoviesLikeUrls = Array.from(revalidationPaths)
            .filter((p) => p.startsWith('/movie/'))
            .slice(0, 40)
            .map((p) => absoluteUrl(p.replace(/^\/movie\//, '/movies-like/')));
          const indexNowUrls = Array.from(
            new Set([
              ...coreIndexNowPaths(),
              ...Array.from(revalidationPaths).slice(0, 400).map((p) => absoluteUrl(p)),
              ...derivedMoviesLikeUrls,
            ]),
          );
          const pingRes = await deps.submitIndexNow(indexNowUrls);
          indexNowSubmitted = pingRes.submitted;
          indexNowOk = pingRes.ok;
        }

        if (mode === 'daily' && !allJobsFailed) {
          await deps.cleanupCompletedJobs(14).catch(() => undefined);
        }

        const effectiveError = allJobsFailed
          ? `All ${claimed} claimed import job(s) failed during ${mode} run.`
          : loopTransientError;

        const doneDate = deps.now();
        const summary: AutoImportCycleSummary = {
          mode,
          skipped: false,
          startedAt: startedAtIso,
          completedAt: doneDate.toISOString(),
          durationMs: Math.max(0, doneDate.getTime() - startMs),
          discoveryWindow,
          batchCreated,
          releasedDraftsQueued,
          cycles,
          claimed,
          completed,
          skippedJobs,
          partial,
          failed,
          discoveryPagesProcessed,
          publishedMovieCount: publishedMoviePaths.size,
          remainingJobs,
          remainingDiscoveryBatches,
          budgetReached,
          seo: {
            ran: seoRan,
            upcomingPromoted,
            franchisesActivated,
            indexNowSubmitted,
            indexNowOk,
            sitemapRefreshTriggered,
            revalidatedPathCount,
          },
          revalidationPaths: Array.from(revalidationPaths).slice(0, 250),
          error: effectiveError,
        };

        const nextState: AutoImportPersistedState = {
          lastDailyDate:
            mode === 'daily' && !allJobsFailed
              ? computeScheduleSlotDate(config.hourUtc, startedDate)
              : prevState.lastDailyDate,
          lastRunAt: startedAtIso,
          lastCompletedAt: allJobsFailed ? prevState.lastCompletedAt : summary.completedAt,
          lastMode: mode,
          lastError: effectiveError,
          nextRetryAfterAt: allJobsFailed
            ? new Date(doneDate.getTime() + FAILURE_BACKOFF_MS).toISOString()
            : null,
          lastSummary: summary,
        };
        await deps.writeState(nextState).catch((err) => {
          logger.warn({ err }, '[DailyAutoImport] Failed to persist state snapshot');
        });

        return summary;
      } catch (err) {
        fatalError = err instanceof Error ? err.message : String(err);
        logger.error({ err, mode }, '[DailyAutoImport] Cycle failed');
        const doneDate = deps.now();
        const errorSummary: AutoImportCycleSummary = {
          mode,
          skipped: false,
          startedAt: startedAtIso,
          completedAt: doneDate.toISOString(),
          durationMs: Math.max(0, doneDate.getTime() - startMs),
          discoveryWindow,
          batchCreated,
          releasedDraftsQueued,
          cycles,
          claimed,
          completed,
          skippedJobs,
          partial,
          failed,
          discoveryPagesProcessed,
          publishedMovieCount: publishedMoviePaths.size,
          remainingJobs,
          remainingDiscoveryBatches,
          budgetReached,
          seo: {
            ran: false,
            upcomingPromoted: 0,
            franchisesActivated: 0,
            indexNowSubmitted: 0,
            indexNowOk: false,
            sitemapRefreshTriggered: false,
            revalidatedPathCount: 0,
          },
          revalidationPaths: [],
          error: fatalError,
        };
        await deps
          .writeState({
            ...prevState,
            lastRunAt: startedAtIso,
            lastMode: mode,
            lastError: fatalError,
            nextRetryAfterAt: new Date(doneDate.getTime() + FAILURE_BACKOFF_MS).toISOString(),
            lastSummary: errorSummary,
          })
          .catch(() => undefined);
        return errorSummary;
      }
    })();

    setGlobalInFlightRun(task);
    try {
      return await task;
    } finally {
      if (getGlobalInFlightRun() === task) {
        setGlobalInFlightRun(null);
      }
    }
  }
}
