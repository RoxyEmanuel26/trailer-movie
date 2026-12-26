import {
  extractDatabaseErrorCode,
  isDatabaseUnavailableError,
  isTransientDatabaseError,
} from './database-errors';
import { logger } from './logger';

export const REQUEST_OVERLOAD_STORE_KEY = '__movieflixRequestOverloadStore';
export const DB_CIRCUIT_STATE_KEY = '__movieflixDbCircuitState';

const CIRCUIT_BACKOFF_SCHEDULE_MS = [8_000, 15_000, 30_000] as const;
const TRANSIENT_LOG_THROTTLE_MS = 15_000;

export interface RequestOverloadContext {
  transientOverload?: boolean;
  retryAfterSec?: number;
}

interface RequestOverloadAsyncStore {
  getStore?: () => RequestOverloadContext | undefined;
}

export interface DbCircuitState {
  openUntilMs: number;
  consecutiveTrips: number;
  probeInFlight: boolean;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastTripAtMs: number;
  lastWarnAtMs: number;
  suppressedErrorCount: number;
}

function getMutableCircuitState(): DbCircuitState {
  const g = globalThis as typeof globalThis & {
    [DB_CIRCUIT_STATE_KEY]?: DbCircuitState;
  };
  if (!g[DB_CIRCUIT_STATE_KEY]) {
    g[DB_CIRCUIT_STATE_KEY] = {
      openUntilMs: 0,
      consecutiveTrips: 0,
      probeInFlight: false,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastTripAtMs: 0,
      lastWarnAtMs: 0,
      suppressedErrorCount: 0,
    };
  }
  return g[DB_CIRCUIT_STATE_KEY]!;
}

export function getDatabaseCircuitState(): Readonly<DbCircuitState> {
  return getMutableCircuitState();
}

export function resetDatabaseCircuitForTests(): void {
  const state = getMutableCircuitState();
  state.openUntilMs = 0;
  state.consecutiveTrips = 0;
  state.probeInFlight = false;
  state.lastErrorCode = null;
  state.lastErrorMessage = null;
  state.lastTripAtMs = 0;
  state.lastWarnAtMs = 0;
  state.suppressedErrorCount = 0;
}

export function markCurrentRequestTransientOverload(retryAfterSec = 10): void {
  const g = globalThis as typeof globalThis & {
    [REQUEST_OVERLOAD_STORE_KEY]?: RequestOverloadAsyncStore;
  };
  const store = g[REQUEST_OVERLOAD_STORE_KEY]?.getStore?.();
  if (store) {
    store.transientOverload = true;
    store.retryAfterSec = Math.max(store.retryAfterSec ?? 0, Math.max(5, Math.min(60, Math.ceil(retryAfterSec))));
  }
}

export function markTransientOverloadIfDatabaseError(error: unknown): boolean {
  if (isTransientDatabaseError(error)) {
    const retryAfterSec = isDatabaseUnavailableError(error) ? 15 : 10;
    markCurrentRequestTransientOverload(retryAfterSec);
    return true;
  }
  return false;
}

export function isDatabaseCircuitOpen(now = Date.now()): boolean {
  const state = getMutableCircuitState();
  return state.openUntilMs > now;
}

export function beginDatabaseAttempt(now = Date.now()): {
  allowed: boolean;
  isProbe: boolean;
  retryAfterSec: number;
} {
  const state = getMutableCircuitState();
  if (state.openUntilMs === 0) {
    return { allowed: true, isProbe: false, retryAfterSec: 0 };
  }
  if (now < state.openUntilMs) {
    const remainingSec = Math.max(10, Math.min(30, Math.ceil((state.openUntilMs - now) / 1000) + 5));
    return { allowed: false, isProbe: false, retryAfterSec: remainingSec };
  }
  // Cooldown elapsed: allow exactly one half-open probe at a time.
  if (state.probeInFlight) {
    return { allowed: false, isProbe: false, retryAfterSec: 15 };
  }
  state.probeInFlight = true;
  return { allowed: true, isProbe: true, retryAfterSec: 0 };
}

export function recordDatabaseSuccess(isProbe = false): void {
  const state = getMutableCircuitState();
  const wasOpen = state.openUntilMs > 0 || state.consecutiveTrips > 0 || isProbe;
  const suppressed = state.suppressedErrorCount;
  state.openUntilMs = 0;
  state.consecutiveTrips = 0;
  state.probeInFlight = false;
  state.lastErrorCode = null;
  state.lastErrorMessage = null;
  if (wasOpen) {
    state.suppressedErrorCount = 0;
    logger.info(
      { suppressedErrorCount: suppressed },
      '[DB_CIRCUIT_CLOSED] PostgreSQL recovered and is accepting queries again',
    );
  }
}

export function recordDatabaseUnavailableError(
  error: unknown,
  isProbe = false,
  now = Date.now(),
): void {
  const state = getMutableCircuitState();
  const alreadyOpen = state.openUntilMs > now;
  if (isProbe) {
    state.probeInFlight = false;
  }
  if (!alreadyOpen || isProbe) {
    state.consecutiveTrips += 1;
  }
  const idx = Math.min(Math.max(0, state.consecutiveTrips - 1), CIRCUIT_BACKOFF_SCHEDULE_MS.length - 1);
  const cooldownMs = CIRCUIT_BACKOFF_SCHEDULE_MS[idx];
  state.openUntilMs = Math.max(state.openUntilMs, now + cooldownMs);
  state.lastTripAtMs = now;
  state.lastErrorCode = extractDatabaseErrorCode(error) ?? state.lastErrorCode ?? '57P03';
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Database unavailable';
  state.lastErrorMessage = rawMessage.split('\n')[0].slice(0, 220);

  logDatabaseErrorThrottled(state.lastErrorMessage, error, now);
}

export function createCircuitOpenDatabaseError(retryAfterSec = 15): Error & {
  code: string;
  retryAfterSec: number;
} {
  const state = getMutableCircuitState();
  const code = state.lastErrorCode || '57P03';
  const err = new Error('the database system is in recovery mode (circuit breaker open)') as Error & {
    code: string;
    retryAfterSec: number;
  };
  err.name = 'DatabaseCircuitOpenError';
  err.code = code;
  err.retryAfterSec = Math.max(10, Math.min(60, Math.ceil(retryAfterSec)));
  return err;
}

/**
 * Throttles repetitive transient database errors (57P03 recovery loops, 57014, 53300,
 * connection refused) to at most 1 concise warning per 15 seconds while passing all
 * genuine non-transient SQL/schema bugs straight through to logger.error immediately.
 */
export function logDatabaseErrorThrottled(
  message: string,
  error?: unknown,
  now = Date.now(),
): boolean {
  const transient = isTransientDatabaseError(error) || isTransientDatabaseError(message);
  if (!transient) {
    logger.error({ err: error, message }, '[DB_ERROR] Non-transient database error');
    return true;
  }

  const state = getMutableCircuitState();
  if (now - state.lastWarnAtMs < TRANSIENT_LOG_THROTTLE_MS) {
    state.suppressedErrorCount += 1;
    return false;
  }

  const suppressed = state.suppressedErrorCount;
  state.suppressedErrorCount = 0;
  state.lastWarnAtMs = now;
  const code = extractDatabaseErrorCode(error) ?? extractDatabaseErrorCode(message) ?? state.lastErrorCode ?? 'TRANSIENT';
  const summary = message.replace(/\s+/g, ' ').trim().slice(0, 240);
  logger.warn(
    {
      code,
      circuitOpen: state.openUntilMs > now,
      consecutiveTrips: state.consecutiveTrips,
      suppressedDuplicates: suppressed,
      detail: summary,
    },
    '[DB_UNAVAILABLE] Transient PostgreSQL error (rate-limited log)',
  );
  return true;
}

interface SqlQueryableLike {
  readonly provider?: string;
  readonly adapterName?: string;
  queryRaw: (query: any) => Promise<any>;
  executeRaw: (query: any) => Promise<number>;
}

interface SqlTransactionLike extends SqlQueryableLike {
  readonly options: any;
  commit: () => Promise<void>;
  rollback: () => Promise<void>;
}

interface SqlDriverAdapterLike extends SqlQueryableLike {
  executeScript: (script: string) => Promise<void>;
  startTransaction: (isolationLevel?: any) => Promise<SqlTransactionLike>;
  getConnectionInfo?: () => any;
  underlyingDriver?: () => any;
  dispose: () => Promise<void>;
}

interface SqlDriverAdapterFactoryLike {
  readonly provider: string;
  readonly adapterName: string;
  connect: () => Promise<SqlDriverAdapterLike>;
  connectToShadowDb?: () => Promise<SqlDriverAdapterLike>;
}

function wrapTransaction(tx: SqlTransactionLike): SqlTransactionLike {
  return {
    get provider() {
      return tx.provider;
    },
    get adapterName() {
      return tx.adapterName;
    },
    get options() {
      return tx.options;
    },
    async queryRaw(query: unknown) {
      try {
        const res = await tx.queryRaw(query);
        recordDatabaseSuccess(false);
        return res;
      } catch (err) {
        markTransientOverloadIfDatabaseError(err);
        if (isDatabaseUnavailableError(err)) {
          recordDatabaseUnavailableError(err, false);
        }
        throw err;
      }
    },
    async executeRaw(query: unknown) {
      try {
        const res = await tx.executeRaw(query);
        recordDatabaseSuccess(false);
        return res;
      } catch (err) {
        markTransientOverloadIfDatabaseError(err);
        if (isDatabaseUnavailableError(err)) {
          recordDatabaseUnavailableError(err, false);
        }
        throw err;
      }
    },
    // Lifecycle hooks only — Prisma issues COMMIT/ROLLBACK via executeRaw.
    commit() {
      return tx.commit();
    },
    rollback() {
      return tx.rollback();
    },
  };
}

function wrapConnectedAdapter(adapter: SqlDriverAdapterLike): SqlDriverAdapterLike {
  const runGuarded = async <T>(fn: () => Promise<T>): Promise<T> => {
    const attempt = beginDatabaseAttempt();
    if (!attempt.allowed) {
      markCurrentRequestTransientOverload(Math.max(15, attempt.retryAfterSec));
      const state = getMutableCircuitState();
      state.suppressedErrorCount += 1;
      throw createCircuitOpenDatabaseError(attempt.retryAfterSec);
    }

    try {
      const result = await fn();
      recordDatabaseSuccess(attempt.isProbe);
      return result;
    } catch (err) {
      if (attempt.isProbe) {
        const state = getMutableCircuitState();
        state.probeInFlight = false;
      }
      markTransientOverloadIfDatabaseError(err);
      if (isDatabaseUnavailableError(err)) {
        recordDatabaseUnavailableError(err, attempt.isProbe);
      }
      throw err;
    }
  };

  return {
    get provider() {
      return adapter.provider;
    },
    get adapterName() {
      return adapter.adapterName;
    },
    queryRaw(query: unknown) {
      return runGuarded(() => adapter.queryRaw(query));
    },
    executeRaw(query: unknown) {
      return runGuarded(() => adapter.executeRaw(query));
    },
    executeScript(script: string) {
      return runGuarded(() => adapter.executeScript(script));
    },
    async startTransaction(isolationLevel?: unknown) {
      const tx = await runGuarded(() => adapter.startTransaction(isolationLevel));
      return wrapTransaction(tx);
    },
    ...(typeof adapter.getConnectionInfo === 'function'
      ? { getConnectionInfo: () => adapter.getConnectionInfo!() }
      : {}),
    ...(typeof adapter.underlyingDriver === 'function'
      ? { underlyingDriver: () => adapter.underlyingDriver!() }
      : {}),
    dispose() {
      return adapter.dispose();
    },
  };
}

/**
 * Wraps any Prisma 7 SqlDriverAdapterFactory (PrismaPg / PrismaNeon) so every
 * Prisma model call, raw query, and transaction automatically participates in:
 * 1. Global recovery circuit breaking (<1 ms fast-fail during PostgreSQL 57P03).
 * 2. Universal HTTP 503 SEO overload signaling across every SSR/RSC route.
 */
export function wrapDriverAdapterWithCircuitBreaker<TFactory extends SqlDriverAdapterFactoryLike>(
  factory: TFactory,
): TFactory {
  return {
    get provider() {
      return factory.provider;
    },
    get adapterName() {
      return factory.adapterName;
    },
    async connect() {
      const connected = await factory.connect();
      return wrapConnectedAdapter(connected);
    },
    ...(typeof factory.connectToShadowDb === 'function'
      ? { connectToShadowDb: () => factory.connectToShadowDb!() }
      : {}),
  } as unknown as TFactory;
}
