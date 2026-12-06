import { ImportRepository } from '@/lib/repositories/ImportRepository';
import { MovieImportPipeline } from './pipelines/MovieImportPipeline';
import { PersonImportPipeline } from './pipelines/PersonImportPipeline';
import { ImportBatchService } from '@/lib/services/ImportBatchService';
import { ImportQualityService } from '@/lib/services/ImportQualityService';
import { logger } from '@/lib/logger';
import { getImportThroughput, runBounded, type ImportThroughput } from './throughput';
import { prisma } from '@/lib/prisma';
import { moviePath } from '@/lib/public-routes';

export type ImportWorkerSummary = {
  claimed: number;
  movieClaimed?: number;
  personClaimed?: number;
  completed: number;
  skipped: number;
  partial: number;
  failed: number;
  deferred: number;
  remaining: number;
  readyRemaining: number;
  busy: boolean;
  discoveryProcessed: boolean;
  discoveryRemaining: number;
  discoveryReady: number;
  nextDiscoveryAt: Date | null;
  qualityProcessed: number;
  qualityUnpublished: number;
  completedMoviePaths?: string[];
};

export class ImportQueueWorker {
  private isProcessing = false;
  private lastRecoveryAt = 0;
  private lastCleanupAt = 0;
  private lastFinalizationAt = 0;
  private lastDiscoveryPollAt = 0;
  private lastDiscoveryStateAt = 0;
  private discoveryState = { remaining: 0, ready: 0, nextRunAt: null as Date | null };

  private async readDiscoveryState(force = false) {
    if (!force && Date.now() - this.lastDiscoveryStateAt < 30_000) return this.discoveryState;
    this.discoveryState = await ImportBatchService.getWorkState();
    this.lastDiscoveryStateAt = Date.now();
    return this.discoveryState;
  }

  async processNextBatch(options?: { throughput?: Partial<ImportThroughput> }): Promise<ImportWorkerSummary> {
    const empty: ImportWorkerSummary = {
      claimed: 0, completed: 0, skipped: 0, partial: 0, failed: 0, deferred: 0, remaining: 0,
      readyRemaining: 0, busy: false,
      discoveryProcessed: false, discoveryRemaining: 0, discoveryReady: 0,
      nextDiscoveryAt: null, qualityProcessed: 0, qualityUnpublished: 0,
    };
    if (this.isProcessing) {
      const [workerState, discoveryState] = await Promise.all([
        ImportRepository.getWorkerState(),
        this.readDiscoveryState(),
      ]);
      return {
        ...empty,
        busy: true,
        remaining: workerState.remaining,
        readyRemaining: workerState.ready,
        discoveryRemaining: discoveryState.remaining,
        discoveryReady: discoveryState.ready,
        nextDiscoveryAt: discoveryState.nextRunAt,
      };
    }
    this.isProcessing = true;

    try {
      const baseThroughput = getImportThroughput();
      const movieBatchSize = Math.max(
        0,
        Math.min(20, Math.floor(options?.throughput?.movieBatchSize ?? baseThroughput.movieBatchSize)),
      );
      const personBatchSize = Math.max(
        0,
        Math.min(40, Math.floor(options?.throughput?.personBatchSize ?? baseThroughput.personBatchSize)),
      );
      const throughput: ImportThroughput = {
        movieBatchSize,
        personBatchSize,
        movieConcurrency: Math.max(
          1,
          Math.min(Math.max(1, movieBatchSize), 10, Math.floor(options?.throughput?.movieConcurrency ?? baseThroughput.movieConcurrency)),
        ),
        personConcurrency: Math.max(
          1,
          Math.min(Math.max(1, personBatchSize), 20, Math.floor(options?.throughput?.personConcurrency ?? baseThroughput.personConcurrency)),
        ),
      };
      const now = Date.now();
      if (now - this.lastRecoveryAt >= 60_000) {
        await Promise.all([
          ImportRepository.recoverExpiredLeases(),
          ImportBatchService.recoverStuck(),
          ImportBatchService.recoverMisclassifiedTransactionTimeouts(),
        ]);
        this.lastRecoveryAt = now;
      }
      const [movieJobs, personJobs] = await Promise.all([
        throughput.movieBatchSize > 0 ? ImportRepository.claimJobs('Movie', throughput.movieBatchSize) : Promise.resolve([]),
        throughput.personBatchSize > 0 ? ImportRepository.claimJobs('Person', throughput.personBatchSize) : Promise.resolve([]),
      ]);
      const jobs = [...movieJobs, ...personJobs];
      const discoveryCooldownMs = jobs.length === 0 ? 200 : 5_000;
      const shouldPollDiscovery = now - this.lastDiscoveryPollAt >= discoveryCooldownMs;
      if (shouldPollDiscovery) this.lastDiscoveryPollAt = now;
      const discoveryPromise = shouldPollDiscovery
        ? ImportBatchService.processNextPage({ allowEarlyClaim: jobs.length === 0 }).catch((error) => {
            logger.warn({ err: error }, '[ImportQueueWorker] Bulk discovery page deferred');
            return { processed: false };
          })
        : Promise.resolve({ processed: false });

      const [movieResults, personResults, discovery] = await Promise.all([
        runBounded(movieJobs, throughput.movieConcurrency, (job) => new MovieImportPipeline(job.id).run({ tmdbId: job.tmdbId })),
        runBounded(personJobs, throughput.personConcurrency, (job) => new PersonImportPipeline(job.id).run({ tmdbId: job.tmdbId })),
        discoveryPromise,
      ]);
      for (const failure of [...movieResults, ...personResults]) {
        if (failure.status === 'rejected') logger.error({ err: failure.reason }, '[ImportQueueWorker] Failed to persist job outcome');
      }

      const states = await ImportRepository.findStatuses(jobs.map((job) => job.id));
      const publishableJobIds = new Set(
        states
          .filter((job) => job?.status === 'COMPLETED' || job?.status === 'PARTIAL')
          .map((job) => job.id),
      );
      const completedMovieTmdbIds = movieJobs
        .filter((job) => publishableJobIds.has(job.id))
        .map((job) => job.tmdbId);
      let completedMoviePaths: string[] = [];
      if (completedMovieTmdbIds.length > 0) {
        try {
          const readyMovies = await prisma.movie.findMany({
            where: {
              tmdbId: { in: completedMovieTmdbIds },
              status: 'PUBLISHED',
              deletedAt: null,
              importQualityStatus: 'READY',
            },
            select: { slug: true },
          });
          completedMoviePaths = readyMovies.map((movie) => moviePath(movie.slug));
        } catch (error) {
          logger.warn({ err: error }, '[ImportQueueWorker] Failed to resolve completed movie paths for IndexNow');
        }
      }
      const quality = process.env.IMPORT_QUALITY_BACKFILL_ENABLED === 'true'
        ? await ImportQualityService.refreshLegacyBatch(250)
        : { processed: 0, unpublished: 0, remaining: false };
      if (now - this.lastCleanupAt >= 60 * 60_000) {
        await ImportRepository.cleanupCompleted(14);
        this.lastCleanupAt = now;
      }
      const workerState = await ImportRepository.getWorkerState();
      const discoveryState = await this.readDiscoveryState(
        Boolean(discovery.processed) || workerState.ready === 0,
      );
      if (
        now - this.lastFinalizationAt >= 30_000 ||
        (workerState.ready === 0 && discoveryState.remaining === 0)
      ) {
        await ImportBatchService.finalizeImporting();
        this.lastFinalizationAt = now;
      }
      const nextPollAllowedAt = shouldPollDiscovery
        ? null
        : new Date(this.lastDiscoveryPollAt + (workerState.ready === 0 ? 200 : 5_000));
      const effectiveNextDiscoveryAt =
        discoveryState.nextRunAt && nextPollAllowedAt
          ? new Date(Math.max(discoveryState.nextRunAt.getTime(), nextPollAllowedAt.getTime()))
          : discoveryState.nextRunAt ?? nextPollAllowedAt;

      return {
        claimed: jobs.length,
        movieClaimed: movieJobs.length,
        personClaimed: personJobs.length,
        completed: states.filter((job) => job?.status === 'COMPLETED').length,
        skipped: states.filter((job) => job?.status === 'SKIPPED').length,
        partial: states.filter((job) => job?.status === 'PARTIAL').length,
        failed: states.filter((job) => job?.status === 'FAILED').length,
        deferred: states.filter((job) => job?.status === 'PENDING').length,
        remaining: workerState.remaining,
        readyRemaining: workerState.ready,
        busy: false,
        discoveryProcessed: discovery.processed,
        discoveryRemaining: discoveryState.remaining,
        discoveryReady: discoveryState.ready,
        nextDiscoveryAt: effectiveNextDiscoveryAt,
        qualityProcessed: quality.processed,
        qualityUnpublished: quality.unpublished,
        completedMoviePaths,
      };
    } catch (error) {
      logger.error({ err: error }, '[ImportQueueWorker] Critical error during polling');
      throw error;
    } finally {
      this.isProcessing = false;
    }
  }
}

const WORKER_SINGLETON_KEY = '__movieflixImportQueueWorker';

function getGlobalImportQueueWorker(): ImportQueueWorker {
  const g = globalThis as typeof globalThis & { [WORKER_SINGLETON_KEY]?: ImportQueueWorker };
  if (!g[WORKER_SINGLETON_KEY]) {
    g[WORKER_SINGLETON_KEY] = new ImportQueueWorker();
  }
  return g[WORKER_SINGLETON_KEY];
}

export const importQueueWorker = getGlobalImportQueueWorker();
