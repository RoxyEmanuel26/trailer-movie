import assert from 'node:assert/strict';
import test from 'node:test';
import { ImportBatchSchema } from '../src/lib/api/schemas';
import { classifyJobError } from '../src/lib/jobs/error-classification';
import { NonRetryableJobError, PartialJobError, RetryableJobError } from '../src/lib/jobs/retry';
import {
  evaluateLegacyMovieQuality,
  evaluateMovieQuality,
  isUpcomingTrailerReady,
} from '../src/lib/services/ImportQualityService';
import { TmdbError } from '../src/lib/tmdb/errors';
import { getImportThroughput, runBounded } from '../src/lib/jobs/throughput';
import { ImportRepository, shouldRefreshExistingMovie } from '../src/lib/repositories/ImportRepository';
import { ImportJobStatus } from '@prisma/client';
import { safeUpsertCompany, safeUpsertKeyword } from '../src/lib/services/import-service';
import { ImportBatchService, computeDailyDiscoveryWindow } from '../src/lib/services/ImportBatchService';
import { drainImportQueue } from '../src/lib/jobs/drain-import-queue';
import {
  DailyAutoImportService,
  GENTLE_SERVER_THROUGHPUT,
  computeNextScheduledRunIso,
  computeScheduleSlotDate,
  getAutoImportConfig,
  isDailyAutoImportDue,
  type AutoImportPersistedState,
} from '../src/lib/services/DailyAutoImportService';

const completeMovie = {
  title: 'Complete movie',
  releaseDate: new Date('2026-01-01T00:00:00.000Z'),
  synopsis: 'A complete synopsis.',
  posterUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
  productionStatus: 'Released',
  youtubeTrailerId: 'video-id',
  genreCount: 1,
  activeYoutubeTrailerCount: 0,
};

test('new imports publish only when every quality requirement is present', () => {
  assert.deepEqual(evaluateMovieQuality(completeMovie), []);
  assert.deepEqual(
    evaluateMovieQuality({ ...completeMovie, synopsis: null, genreCount: 0, youtubeTrailerId: null }),
    ['missing_synopsis', 'missing_genre', 'missing_trailer'],
  );
});

test('an active YouTube trailer record satisfies the trailer quality gate', () => {
  assert.deepEqual(evaluateMovieQuality({ ...completeMovie, youtubeTrailerId: null, activeYoutubeTrailerCount: 1 }), []);
});

test('upcoming trailer-ready movies within 18 months pass the quality gate while trailerless or past drafts do not', () => {
  const now = new Date('2026-11-23T00:00:00.000Z');
  const upcomingReady = {
    title: 'Avengers: Doomsday',
    releaseDate: new Date('2026-12-18T00:00:00.000Z'),
    synopsis: 'Earth’s mightiest heroes reunite to confront a multiversal threat orchestrated by Victor von Doom.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/doomsday.jpg',
    productionStatus: 'Post Production',
    youtubeTrailerId: 'X1aFkAkFASk',
    genreCount: 3,
    activeYoutubeTrailerCount: 1,
  };

  assert.equal(isUpcomingTrailerReady(upcomingReady, now), true);
  assert.deepEqual(evaluateMovieQuality(upcomingReady, now), []);

  // Missing trailer still blocks upcoming draft
  assert.deepEqual(
    evaluateMovieQuality({ ...upcomingReady, youtubeTrailerId: null, activeYoutubeTrailerCount: 0 }, now),
    ['tmdb_not_released', 'missing_trailer'],
  );

  // Placeholder short synopsis (<40 chars) blocks upcoming early publish
  assert.equal(isUpcomingTrailerReady({ ...upcomingReady, synopsis: 'Coming soon.' }, now), false);
  assert.deepEqual(evaluateMovieQuality({ ...upcomingReady, synopsis: 'Coming soon.' }, now), ['tmdb_not_released']);

  // Far-future movie (> 540 days out) stays draft
  assert.equal(
    isUpcomingTrailerReady({ ...upcomingReady, releaseDate: new Date('2029-12-20T00:00:00.000Z') }, now),
    false,
  );

  // Past-release non-Released movie keeps tmdb_not_released (backwards-compatible with refresh checks)
  assert.deepEqual(
    evaluateMovieQuality({ ...upcomingReady, releaseDate: new Date('2026-01-01T00:00:00.000Z') }, now),
    ['tmdb_not_released'],
  );
});

test('legacy quality gate checks only poster and effective trailer', () => {
  assert.deepEqual(
    evaluateLegacyMovieQuality({ posterUrl: null, youtubeTrailerId: null, activeYoutubeTrailerCount: 0 }),
    ['missing_poster', 'missing_trailer'],
  );
  assert.deepEqual(
    evaluateLegacyMovieQuality({ posterUrl: 'poster.jpg', youtubeTrailerId: null, activeYoutubeTrailerCount: 1 }),
    [],
  );
});

test('retry classification distinguishes permanent, transient, and partial errors', () => {
  assert.equal(classifyJobError(new NonRetryableJobError('invalid')).retryable, false);
  assert.equal(classifyJobError(new RetryableJobError('temporary')).retryable, true);
  assert.deepEqual(classifyJobError(new TmdbError(404, 'Not found')), {
    code: 'TMDB_404',
    message: 'TMDB API Error (404): Not found',
    retryable: false,
  });
  assert.deepEqual(classifyJobError(new PartialJobError('reviews unavailable')), {
    code: 'PARTIAL_IMPORT',
    message: 'reviews unavailable',
    retryable: true,
  });
  assert.equal(classifyJobError({ code: 'P2024', message: 'connection pool timeout' }).retryable, true);
  assert.equal(classifyJobError({ code: 'P2028', message: 'expired transaction' }).retryable, true);
  assert.equal(classifyJobError({ code: 'P2002', message: 'unique constraint' }).retryable, false);
  assert.deepEqual(classifyJobError({ statusCode: 504, message: 'Request to api.themoviedb.org timed out after 10000ms.' }), {
    code: 'UPSTREAM_TIMEOUT',
    message: 'Request to api.themoviedb.org timed out after 10000ms.',
    retryable: true,
  });
  assert.equal(classifyJobError(new Error('The upstream request timed out')).retryable, true);
});

test('bulk discovery rejects invalid date ranges and country codes', () => {
  assert.equal(ImportBatchSchema.safeParse({ startDate: '2026-02-30', endDate: '2026-03-01' }).success, false);
  assert.equal(ImportBatchSchema.safeParse({ startDate: '2026-03-02', endDate: '2026-03-01' }).success, false);
  assert.equal(ImportBatchSchema.safeParse({ startDate: '2026-03-01', endDate: '2026-03-02', country: 'id' }).success, false);
  assert.equal(ImportBatchSchema.safeParse({ startDate: '2026-03-01', endDate: '2026-03-02', country: 'ID' }).success, true);
});

test('import worker uses VPS-safe batch defaults with bounded concurrency', () => {
  assert.deepEqual(getImportThroughput({}), {
    movieBatchSize: 20,
    personBatchSize: 40,
    movieConcurrency: 4,
    personConcurrency: 8,
  });
  assert.deepEqual(getImportThroughput({
    IMPORT_MOVIE_BATCH_SIZE: '3', IMPORT_PERSON_BATCH_SIZE: '4',
    IMPORT_MOVIE_CONCURRENCY: '10', IMPORT_PERSON_CONCURRENCY: '10',
  }), {
    movieBatchSize: 3, personBatchSize: 4, movieConcurrency: 3, personConcurrency: 4,
  });
  assert.equal(getImportThroughput({ IMPORT_MOVIE_BATCH_SIZE: '-1' }).movieBatchSize, 20);
  assert.equal(getImportThroughput({ IMPORT_PERSON_BATCH_SIZE: '1000' }).personBatchSize, 40);
});

test('bounded runner never exceeds its concurrency and retains failed results', async () => {
  let active = 0;
  let peak = 0;
  const results = await runBounded([1, 2, 3, 4, 5, 6], 2, async (value) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    if (value === 4) throw new Error('test failure');
  });
  assert.equal(peak, 2);
  assert.deepEqual(results.map((result) => result.status), [
    'fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled',
  ]);
});

test('person bulk enqueue deduplicates IDs without requeueing recently completed or permanent jobs', async () => {
  const calls: Array<{ operation: string; args: unknown }> = [];
  const db = {
    importJob: {
      createMany: async (args: unknown) => { calls.push({ operation: 'createMany', args }); },
      updateMany: async (args: unknown) => { calls.push({ operation: 'updateMany', args }); },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.enqueuePersons>[1]>;
  await ImportRepository.enqueuePersons([976, 976, 31, -1, 0], db);
  assert.equal(calls.length, 2);
  assert.deepEqual((calls[0].args as { data: Array<{ tmdbId: number }> }).data.map((job) => job.tmdbId), [976, 31]);
  const filter = (calls[1].args as { where: { OR: Array<Record<string, unknown>> } }).where.OR;
  assert.deepEqual(filter[0], { status: { in: ['FAILED', 'PARTIAL'] }, retryable: true });
  assert.equal(filter[1].status, 'COMPLETED');
});

test('person bulk enqueue skips profiles with fresh tmdbSyncedAt even after completed jobs are pruned', async () => {
  const calls: Array<{ operation: string; args: unknown }> = [];
  const db = {
    person: {
      findMany: async () => [{ tmdbId: 976 }],
    },
    importJob: {
      createMany: async (args: unknown) => { calls.push({ operation: 'createMany', args }); },
      updateMany: async (args: unknown) => { calls.push({ operation: 'updateMany', args }); },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.enqueuePersons>[1]>;
  await ImportRepository.enqueuePersons([976, 31], db);
  assert.equal(calls.length, 2);
  assert.deepEqual((calls[0].args as { data: Array<{ tmdbId: number }> }).data.map((job) => job.tmdbId), [31]);
});

test('worker state uses one aggregate query and normalizes bigint counts', async () => {
  let calls = 0;
  const db = {
    $queryRaw: async () => {
      calls++;
      return [{ remaining: BigInt(115_499), ready: BigInt(115_497) }];
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.getWorkerState>[0]>;

  assert.deepEqual(await ImportRepository.getWorkerState(db), {
    remaining: 115_499,
    ready: 115_497,
  });
  assert.equal(calls, 1);
});

test('bulk work state uses one aggregate query', async () => {
  let calls = 0;
  const nextRunAt = new Date('2026-09-30T00:00:00.000Z');
  const db = {
    $queryRaw: async () => {
      calls++;
      return [{ remaining: BigInt(2), ready: BigInt(1), nextRunAt }];
    },
  } as unknown as NonNullable<Parameters<typeof ImportBatchService.getWorkState>[0]>;

  assert.deepEqual(await ImportBatchService.getWorkState(db), {
    remaining: 2,
    ready: 1,
    nextRunAt,
  });
  assert.equal(calls, 1);
});

test('batch finalization aggregates statuses instead of loading every job row', async () => {
  const updates: unknown[] = [];
  let findManyArgs: unknown;
  const db = {
    importBatch: {
      findMany: async (args: unknown) => {
        findManyArgs = args;
        return [{ id: 'batch-1' }];
      },
      update: async (args: unknown) => {
        updates.push(args);
        return {};
      },
    },
    importJob: {
      groupBy: async () => [
        { importBatchId: 'batch-1', status: 'COMPLETED', _count: { _all: 9_998 } },
        { importBatchId: 'batch-1', status: 'SKIPPED', _count: { _all: 2 } },
      ],
    },
  } as unknown as NonNullable<Parameters<typeof ImportBatchService.finalizeImporting>[0]>;

  assert.equal(await ImportBatchService.finalizeImporting(db), 1);
  assert.deepEqual(findManyArgs, { where: { status: 'IMPORTING' }, select: { id: true } });
  assert.equal(updates.length, 1);
  const update = updates[0] as { data: Record<string, unknown> };
  assert.equal(update.data.importedCount, 9_998);
  assert.equal(update.data.unavailableCount, 2);
  assert.equal(update.data.status, 'COMPLETED');
});

test('movie bulk discovery enqueues unique new IDs with one createMany call', async () => {
  const calls: unknown[] = [];
  const db = {
    movie: {
      findMany: async () => [{ tmdbId: 20 }],
    },
    importJob: {
      createMany: async (args: unknown) => {
        calls.push(args);
        return { count: 2 };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.enqueueMoviesForBatch>[2]>;

  const result = await ImportRepository.enqueueMoviesForBatch([10, 20, 10, 30, -1], 'batch-1', db);
  assert.deepEqual(result, { queued: 2, skipped: 1 });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    data: [
      { tmdbId: 10, entityType: 'Movie', status: ImportJobStatus.PENDING, importBatchId: 'batch-1' },
      { tmdbId: 30, entityType: 'Movie', status: ImportJobStatus.PENDING, importBatchId: 'batch-1' },
    ],
    skipDuplicates: true,
  });
});

test('movie bulk discovery counts a concurrent duplicate insert as skipped', async () => {
  const db = {
    movie: { findMany: async () => [] },
    importJob: { createMany: async () => ({ count: 1 }) },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.enqueueMoviesForBatch>[2]>;

  assert.deepEqual(
    await ImportRepository.enqueueMoviesForBatch([10, 20], 'batch-1', db),
    { queued: 1, skipped: 1 },
  );
});

test('legacy failed P2028 batches are recovered without touching other failures', async () => {
  let captured: unknown;
  const db = {
    importBatch: {
      updateMany: async (args: unknown) => {
        captured = args;
        return { count: 1 };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportBatchService.recoverMisclassifiedTransactionTimeouts>[0]>;

  const result = await ImportBatchService.recoverMisclassifiedTransactionTimeouts(db);
  assert.equal(result.count, 1);
  const input = captured as {
    where: { status: string; errorMessage: { startsWith: string; contains: string; mode: string } };
    data: { status: string; nextRunAt: Date; completedAt: null; errorMessage: null };
  };
  assert.deepEqual(input.where, {
    status: 'FAILED',
    errorMessage: { startsWith: '[P2028]', contains: 'expired transaction', mode: 'insensitive' },
  });
  assert.equal(input.data.status, 'PENDING');
  assert.ok(input.data.nextRunAt instanceof Date);
  assert.equal(input.data.completedAt, null);
  assert.equal(input.data.errorMessage, null);
});

test('queue listing excludes completed history unless it is explicitly requested', async () => {
  const capturedWhere: unknown[] = [];
  let activeSql = '';
  const db = {
    $queryRaw: async (query: { sql: string }) => { activeSql = query.sql; return []; },
    importJob: {
      findMany: async ({ where }: { where: unknown }) => {
        capturedWhere.push(where);
        return [];
      },
      count: async ({ where }: { where: unknown }) => {
        capturedWhere.push(where);
        return 0;
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.list>[1]>;

  await ImportRepository.list({ take: 50, includeCompleted: false }, db);
  assert.deepEqual(capturedWhere[0], { status: { notIn: ['COMPLETED', 'SKIPPED', 'CANCELED'] } });
  assert.match(activeSql, /NOT IN \('COMPLETED', 'SKIPPED', 'CANCELED'\)/);

  capturedWhere.length = 0;
  await ImportRepository.list({ take: 50, status: ImportJobStatus.COMPLETED }, db);
  assert.deepEqual(capturedWhere[0], { status: ImportJobStatus.COMPLETED });
});

test('legacy UNKNOWN timeout jobs are made retryable without touching other failures', async () => {
  let captured: unknown;
  const db = {
    importJob: {
      updateMany: async (args: unknown) => {
        captured = args;
        return { count: 1 };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.recoverMisclassifiedTimeouts>[0]>;
  const result = await ImportRepository.recoverMisclassifiedTimeouts(db);
  assert.equal(result.count, 1);
  assert.deepEqual(captured, {
    where: {
      status: 'FAILED',
      retryable: false,
      errorCode: 'UNKNOWN',
      errorMessage: { contains: 'timed out', mode: 'insensitive' },
    },
    data: {
      status: 'PENDING',
      stage: 'QUEUED',
      retryable: true,
      nextAttemptAt: (captured as { data: { nextAttemptAt: Date } }).data.nextAttemptAt,
      lockedUntil: null,
      errorCode: 'UPSTREAM_TIMEOUT',
    },
  });
  assert.ok((captured as { data: { nextAttemptAt: unknown } }).data.nextAttemptAt instanceof Date);
});

test('keyword creation tolerates a concurrent insert without emitting P2002', async () => {
  const created = { id: 'keyword-1', tmdbId: 123, name: 'Time travel' };
  let lookupCount = 0;
  let createManyArgs: unknown;
  const db = {
    keyword: {
      findUnique: async () => (++lookupCount === 1 ? null : created),
      findFirst: async () => null,
      createMany: async (args: unknown) => {
        createManyArgs = args;
        return { count: 0 };
      },
    },
  };
  assert.equal(await safeUpsertKeyword(db, { id: 123, name: 'Time travel' }), created);
  assert.deepEqual(createManyArgs, {
    data: [{ name: 'Time travel', tmdbId: 123 }],
    skipDuplicates: true,
  });
});

test('production-company creation tolerates a concurrent insert without emitting P2002', async () => {
  const created = { id: 'company-1', tmdbId: 456, name: 'Studio', logoUrl: null, slug: 'studio-456' };
  let tmdbLookupCount = 0;
  let createManyArgs: unknown;
  const db = {
    productionCompany: {
      findUnique: async ({ where }: { where: { tmdbId?: number; slug?: string } }) => {
        if (where.tmdbId) return ++tmdbLookupCount === 1 ? null : created;
        return null;
      },
      findFirst: async () => null,
      createMany: async (args: unknown) => {
        createManyArgs = args;
        return { count: 0 };
      },
    },
  };
  assert.equal(await safeUpsertCompany(db, { id: 456, name: 'Studio' }), created);
  assert.deepEqual(createManyArgs, {
    data: [{ name: 'Studio', tmdbId: 456, logoUrl: null, slug: 'studio-456' }],
    skipDuplicates: true,
  });
});

test('drainImportQueue continues through duplicate-only discovery pages and enforces 1000ms minimum backoff on no-progress cycles', async () => {
  const pauses: number[] = [];
  let step = 0;
  const pastDate = new Date(Date.now() - 10_000);
  const result = await drainImportQueue({
    processBatch: async () => {
      step++;
      if (step <= 12) {
        return {
          claimed: 0, completed: 0, skipped: 0, partial: 0, failed: 0, deferred: 0,
          remaining: 0, readyRemaining: 0, busy: false,
          discoveryProcessed: step % 2 === 1,
          discoveryRemaining: 7,
          discoveryReady: 6,
          nextDiscoveryAt: pastDate,
          qualityProcessed: 0, qualityUnpublished: 0,
        };
      }
      return {
        claimed: 0, completed: 0, skipped: 0, partial: 0, failed: 0, deferred: 0,
        remaining: 0, readyRemaining: 0, busy: false,
        discoveryProcessed: false,
        discoveryRemaining: 0,
        discoveryReady: 0,
        nextDiscoveryAt: null,
        qualityProcessed: 0, qualityUnpublished: 0,
      };
    },
    shouldStop: () => false,
    onBatch: () => {},
    pause: async (ms) => { pauses.push(ms); },
  });

  assert.equal(result.reason, 'drained');
  assert.equal(result.cycles, 13);
  // Odd steps (discoveryProcessed: true) pause 250ms; even steps (no progress with discoveryReady > 0) pause 1000ms
  assert.equal(pauses[0], 250);
  assert.equal(pauses[1], 1_000);
});

test('shouldRefreshExistingMovie re-queues past-release non-Released DRAFTs and skips published, future, deleted, or fresh movies', () => {
  const now = new Date('2026-11-23T00:00:00.000Z');
  const staleSync = new Date('2026-09-29T00:00:00.000Z');
  const freshSync = new Date('2026-11-22T18:00:00.000Z');
  const pastRelease = new Date('2026-11-18T00:00:00.000Z');
  const futureRelease = new Date('2026-12-25T00:00:00.000Z');

  // Exact Ebenezer / Sunrise on the Reaping case: imported as Post Production before release, now released
  assert.equal(
    shouldRefreshExistingMovie(
      {
        tmdbId: 1300968,
        status: 'DRAFT',
        deletedAt: null,
        productionStatus: 'Post Production',
        releaseDate: pastRelease,
        importQualityStatus: 'INCOMPLETE',
        tmdbSyncedAt: staleSync,
      },
      now,
    ),
    true,
  );

  // Freshly synced (<24h) Post Production draft should not loop
  assert.equal(
    shouldRefreshExistingMovie(
      {
        tmdbId: 1300968,
        status: 'DRAFT',
        deletedAt: null,
        productionStatus: 'Post Production',
        releaseDate: pastRelease,
        importQualityStatus: 'INCOMPLETE',
        tmdbSyncedAt: freshSync,
      },
      now,
    ),
    false,
  );

  // Future upcoming draft should wait until release date
  assert.equal(
    shouldRefreshExistingMovie(
      {
        tmdbId: 999999,
        status: 'DRAFT',
        deletedAt: null,
        productionStatus: 'Post Production',
        releaseDate: futureRelease,
        importQualityStatus: 'INCOMPLETE',
        tmdbSyncedAt: staleSync,
      },
      now,
    ),
    false,
  );

  // Published, Archived, and soft-deleted movies must be skipped
  assert.equal(
    shouldRefreshExistingMovie(
      {
        tmdbId: 1,
        status: 'PUBLISHED',
        deletedAt: null,
        productionStatus: 'Released',
        releaseDate: pastRelease,
        tmdbSyncedAt: staleSync,
      },
      now,
    ),
    false,
  );
  assert.equal(
    shouldRefreshExistingMovie(
      {
        tmdbId: 2,
        status: 'DRAFT',
        deletedAt: new Date('2026-10-01T00:00:00.000Z'),
        productionStatus: 'Post Production',
        releaseDate: pastRelease,
        tmdbSyncedAt: staleSync,
      },
      now,
    ),
    false,
  );

  // Recently released INCOMPLETE draft (>7d stale) should refresh to pick up newly added trailers/posters
  assert.equal(
    shouldRefreshExistingMovie(
      {
        tmdbId: 3,
        status: 'DRAFT',
        deletedAt: null,
        productionStatus: 'Released',
        releaseDate: pastRelease,
        importQualityStatus: 'INCOMPLETE',
        tmdbSyncedAt: staleSync,
      },
      now,
    ),
    true,
  );
});

test('movie bulk discovery re-queues stale past-release DRAFT movies and resets completed import jobs', async () => {
  const createCalls: unknown[] = [];
  const updateCalls: unknown[] = [];
  const db = {
    movie: {
      findMany: async () => [
        {
          tmdbId: 1300968,
          status: 'DRAFT',
          deletedAt: null,
          productionStatus: 'Post Production',
          releaseDate: new Date('2026-11-18T00:00:00.000Z'),
          importQualityStatus: 'INCOMPLETE',
          tmdbSyncedAt: new Date('2026-09-29T00:00:00.000Z'),
        },
        {
          tmdbId: 20,
          status: 'PUBLISHED',
          deletedAt: null,
          productionStatus: 'Released',
          releaseDate: new Date('2025-05-01T00:00:00.000Z'),
          importQualityStatus: 'READY',
          tmdbSyncedAt: new Date('2025-05-02T00:00:00.000Z'),
        },
      ],
    },
    importJob: {
      createMany: async (args: unknown) => {
        createCalls.push(args);
        // Suppose 10 is newly inserted, while 1300968 still has a COMPLETED job so createMany skips it
        return { count: 1 };
      },
      updateMany: async (args: unknown) => {
        updateCalls.push(args);
        // 1300968 COMPLETED job gets reset to PENDING
        return { count: 1 };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.enqueueMoviesForBatch>[2]>;

  const result = await ImportRepository.enqueueMoviesForBatch([10, 20, 1300968], 'batch-nov', db);
  assert.deepEqual(result, { queued: 2, skipped: 1 });
  assert.equal(createCalls.length, 1);
  assert.equal(updateCalls.length, 1);
  const resetWhere = (updateCalls[0] as { where: { tmdbId: { in: number[] } } }).where;
  assert.deepEqual(resetWhere.tmdbId.in, [1300968]);
});

test('enqueueNewlyReleasedDrafts prioritizes tmdb_not_released movies and resets terminal jobs', async () => {
  let capturedSql = '';
  const createCalls: unknown[] = [];
  const updateCalls: unknown[] = [];
  const db = {
    $queryRaw: async (query: { sql: string }) => {
      capturedSql = query.sql;
      return [{ tmdbId: 1300968 }, { tmdbId: 1567605 }];
    },
    importJob: {
      createMany: async (args: unknown) => {
        createCalls.push(args);
        return { count: 1 };
      },
      updateMany: async (args: unknown) => {
        updateCalls.push(args);
        return { count: 1 };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportRepository.enqueueNewlyReleasedDrafts>[1]>;

  const result = await ImportRepository.enqueueNewlyReleasedDrafts({ limit: 100 }, db);
  assert.deepEqual(result, { candidates: 2, queued: 2 });
  assert.match(capturedSql, /\["tmdb_not_released"\]/);
  assert.equal(createCalls.length, 1);
  assert.equal(updateCalls.length, 1);
});

test('computeDailyDiscoveryWindow and createIfNotDuplicateToday are deterministic and idempotent', async () => {
  const now = new Date('2026-12-06T20:05:00.000Z');
  assert.deepEqual(computeDailyDiscoveryWindow(now, 3, 14), {
    startDate: '2026-12-03',
    endDate: '2026-12-20',
  });

  let createdCount = 0;
  const fakeBatch = { id: 'batch-daily-1' };
  const dbExisting = {
    importBatch: {
      findFirst: async () => fakeBatch,
      create: async () => {
        createdCount += 1;
        return { id: 'batch-should-not-be-created' };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportBatchService.createIfNotDuplicateToday>[1]>;

  const dup = await ImportBatchService.createIfNotDuplicateToday(
    { startDate: '2026-12-03', endDate: '2026-12-20' },
    dbExisting,
    now,
  );
  assert.equal(dup.created, false);
  assert.equal(createdCount, 0);

  const dbEmpty = {
    importBatch: {
      findFirst: async () => null,
      create: async () => {
        createdCount += 1;
        return { id: 'batch-new-1' };
      },
    },
  } as unknown as NonNullable<Parameters<typeof ImportBatchService.createIfNotDuplicateToday>[1]>;

  const fresh = await ImportBatchService.createIfNotDuplicateToday(
    { startDate: '2026-12-03', endDate: '2026-12-20' },
    dbEmpty,
    now,
  );
  assert.equal(fresh.created, true);
  assert.equal(createdCount, 1);
});

test('DailyAutoImportService schedule slots survive restarts and catch up after downtime', () => {
  const cfg = getAutoImportConfig({
    ENABLE_AUTO_DAILY_IMPORT: 'true',
    AUTO_IMPORT_HOUR_UTC: '20',
    AUTO_IMPORT_LOOKBACK_DAYS: '3',
    AUTO_IMPORT_LOOKAHEAD_DAYS: '14',
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.hourUtc, 20);

  // 19:59 UTC (02:59 WIB) belongs to previous slot `2026-12-05`
  const beforeSlot = new Date('2026-12-06T19:59:00.000Z');
  assert.equal(computeScheduleSlotDate(20, beforeSlot), '2026-12-05');

  const alreadyRanYesterday: AutoImportPersistedState = {
    lastDailyDate: '2026-12-05',
    lastRunAt: '2026-12-05T20:01:00.000Z',
    lastCompletedAt: '2026-12-05T20:05:00.000Z',
    lastMode: 'daily',
    lastError: null,
    lastSummary: null,
  };
  assert.equal(isDailyAutoImportDue(alreadyRanYesterday, 20, beforeSlot), false);
  assert.equal(computeNextScheduledRunIso(alreadyRanYesterday, 20, beforeSlot), '2026-12-06T20:00:00.000Z');

  // 20:00 UTC (03:00 WIB) opens new slot `2026-12-06`
  const atSlot = new Date('2026-12-06T20:00:00.000Z');
  assert.equal(computeScheduleSlotDate(20, atSlot), '2026-12-06');
  assert.equal(isDailyAutoImportDue(alreadyRanYesterday, 20, atSlot), true);

  // Even after downtime until 01:00 UTC next morning (08:00 WIB), slot is still `2026-12-06` -> catches up once
  const afterDowntime = new Date('2026-12-07T01:00:00.000Z');
  assert.equal(computeScheduleSlotDate(20, afterDowntime), '2026-12-06');
  assert.equal(isDailyAutoImportDue(alreadyRanYesterday, 20, afterDowntime), true);

  const afterCatchUp: AutoImportPersistedState = { ...alreadyRanYesterday, lastDailyDate: '2026-12-06' };
  assert.equal(isDailyAutoImportDue(afterCatchUp, 20, afterDowntime), false);
  assert.equal(computeNextScheduledRunIso(afterCatchUp, 20, afterDowntime), '2026-12-07T20:00:00.000Z');
});

test('DailyAutoImportService enforces gentle throughput, idle drain fast-exit, singleflight lock, and SEO cascade', async () => {
  // 1. Drain mode exits cleanly when idle without touching discovery or SEO
  let seoCalled = 0;
  const idleSummary = await DailyAutoImportService.runCycle({
    mode: 'drain',
    deps: {
      now: () => new Date('2026-12-06T21:00:00.000Z'),
      pause: async () => undefined,
      measureEventLoopLagMs: async () => 5,
      readState: async () => null,
      writeState: async () => undefined,
      recoverQueues: async () => undefined,
      getWorkerState: async () => ({ remaining: 0, ready: 0 }),
      getDiscoveryState: async () => ({ remaining: 0, ready: 0, nextRunAt: null }),
      runSeoMaintenance: async () => {
        seoCalled += 1;
        throw new Error('should not run SEO on idle drain');
      },
    },
  });
  assert.equal(idleSummary.skipped, true);
  assert.equal(idleSummary.reason, 'idle');
  assert.equal(seoCalled, 0);

  // 2. Daily mode runs discovery + draft refresh + gentle throughput + SEO cascade + persists state + rejects concurrent overlap
  const seenThroughputs: Array<{ movieConcurrency: number; personConcurrency: number; movieBatchSize: number }> = [];
  let persistedState: AutoImportPersistedState | null = null;
  let submittedIndexNowUrls: string[] = [];
  let revalidatedPaths: string[] = [];
  let cleanupCalled = 0;
  let batchCallCount = 0;

  let releaseFirstBatch!: () => void;
  const firstBatchGate = new Promise<void>((resolve) => {
    releaseFirstBatch = resolve;
  });

  const dailyPromise = DailyAutoImportService.runCycle({
    mode: 'daily',
    config: {
      enabled: true,
      hourUtc: 20,
      lookbackDays: 3,
      lookaheadDays: 14,
      maxMoviesPerRun: 25,
      maxPersonsPerRun: 40,
      interBatchDelayMs: 1,
    },
    deps: {
      now: () => new Date('2026-12-06T20:05:00.000Z'),
      pause: async () => undefined,
      measureEventLoopLagMs: async () => 5,
      readState: async () => null,
      writeState: async (state) => {
        persistedState = state;
      },
      recoverQueues: async () => undefined,
      createDailyBatch: async () => ({ created: true }),
      enqueueNewlyReleasedDrafts: async () => ({ candidates: 12, queued: 4 }),
      processBatch: async (throughput) => {
        seenThroughputs.push({
          movieConcurrency: throughput.movieConcurrency,
          personConcurrency: throughput.personConcurrency,
          movieBatchSize: throughput.movieBatchSize,
        });
        batchCallCount += 1;
        if (batchCallCount === 1) {
          await firstBatchGate;
          return {
            claimed: 5, completed: 5, skipped: 0, partial: 0, failed: 0, deferred: 0,
            remaining: 0, readyRemaining: 0, busy: false,
            discoveryProcessed: true, discoveryRemaining: 0, discoveryReady: 0,
            nextDiscoveryAt: null, qualityProcessed: 0, qualityUnpublished: 0,
            completedMoviePaths: ['/movie/new-hit-2026-999999'],
          };
        }
        return {
          claimed: 0, completed: 0, skipped: 0, partial: 0, failed: 0, deferred: 0,
          remaining: 0, readyRemaining: 0, busy: false,
          discoveryProcessed: false, discoveryRemaining: 0, discoveryReady: 0,
          nextDiscoveryAt: null, qualityProcessed: 0, qualityUnpublished: 0,
          completedMoviePaths: [],
        };
      },
      runSeoMaintenance: async () => ({
        mode: 'apply',
        executedAt: '2026-12-06T20:06:00.000Z',
        upcoming: { scannedDrafts: 10, qualifyingCount: 2, promotedCount: 2, promotedPaths: ['/movie/upcoming-gem-888'], topTitles: [] },
        franchises: { qualifyingCount: 1, updatedCount: 1, updatedPaths: ['/collection/epic-saga-777'], topTitles: [] },
        indexNow: { submitted: 0, ok: false },
        sitemapRefreshTriggered: true,
      }),
      revalidateCatalog: (paths, refreshSitemaps) => {
        revalidatedPaths = paths;
        return { revalidatedCount: paths.length + 10, sitemapTriggered: refreshSitemaps };
      },
      submitIndexNow: async (urls) => {
        submittedIndexNowUrls = urls;
        return { submitted: urls.length, ok: true };
      },
      cleanupCompletedJobs: async () => {
        cleanupCalled += 1;
      },
    },
  });

  // Wait one microtask tick so dailyPromise acquires inFlightRun, then fire an overlapping call
  await new Promise((r) => setTimeout(r, 10));
  const overlap = await DailyAutoImportService.runCycle({ mode: 'manual' });
  assert.equal(overlap.skipped, true);
  assert.equal(overlap.reason, 'already_running');

  releaseFirstBatch();
  const dailyResult = await dailyPromise;

  assert.equal(dailyResult.skipped, false);
  assert.equal(dailyResult.batchCreated, true);
  assert.equal(dailyResult.releasedDraftsQueued, 4);
  assert.equal(dailyResult.completed, 5);
  assert.equal(dailyResult.publishedMovieCount, 1);
  assert.equal(dailyResult.seo.ran, true);
  assert.equal(dailyResult.seo.upcomingPromoted, 2);
  assert.equal(dailyResult.seo.franchisesActivated, 1);
  assert.equal(dailyResult.seo.sitemapRefreshTriggered, true);
  assert.equal(dailyResult.seo.indexNowOk, true);
  assert.equal(cleanupCalled, 1);
  assert.ok(seenThroughputs.length >= 1);
  for (const t of seenThroughputs) {
    assert.ok(t.movieConcurrency <= GENTLE_SERVER_THROUGHPUT.movieConcurrency);
    assert.ok(t.personConcurrency <= GENTLE_SERVER_THROUGHPUT.personConcurrency);
  }
  assert.ok(revalidatedPaths.includes('/movie/new-hit-2026-999999'));
  assert.ok(revalidatedPaths.includes('/movie/upcoming-gem-888'));
  assert.ok(revalidatedPaths.includes('/collection/epic-saga-777'));
  assert.ok(submittedIndexNowUrls.some((u) => u.endsWith('/movie/new-hit-2026-999999')));
  assert.equal((persistedState as AutoImportPersistedState | null)?.lastDailyDate, '2026-12-06');
});
