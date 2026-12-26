import { PrismaClient } from '@prisma/client';
import { neonConfig } from '@neondatabase/serverless';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaPg } from '@prisma/adapter-pg';
import WebSocket from 'ws';
import { databaseConnectionTimeout } from './db-connection-settings';
import { isDatabaseUnavailableError } from './database-errors';
import {
  logDatabaseErrorThrottled,
  recordDatabaseUnavailableError,
  wrapDriverAdapterWithCircuitBreaker,
} from './db-circuit-breaker';

// Neon needs a WebSocket implementation in bare Node.js processes such as tsx scripts.
neonConfig.webSocketConstructor = WebSocket;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const driver = process.env.DATABASE_DRIVER || 'neon';

if (driver !== 'neon' && driver !== 'pg') {
  throw new Error('DATABASE_DRIVER must be neon or pg');
}

export function getEffectiveDatabaseUrl(inputUrl?: string): string {
  const raw = inputUrl || process.env.DATABASE_URL || '';
  if (!raw) return raw;

  try {
    const url = new URL(raw);
    // When running on Linux inside NuraHost container (Pterodactyl),
    // loopback to the public domain 'nano-1.nurahost.com' fails with timeout because
    // Docker containers cannot loop back to their own host's public IP (hairpin NAT blocked).
    // In that environment, route to the internal container Docker network instead.
    if (
      process.platform === 'linux' &&
      (url.hostname === 'nano-1.nurahost.com' || url.hostname === 'nano-1.nura.host')
    ) {
      const internalHost = process.env.INTERNAL_DB_HOST || '461b710f-642a-4ea8-af0a-668edcfa5d6a.pterodactyl_nw';
      url.hostname = internalHost;
      return url.toString();
    }
  } catch {
    // If URL parsing fails, fallback to raw string
  }

  return raw;
}

function postgresAdapter() {
  const connectionString = getEffectiveDatabaseUrl();
  const url = new URL(connectionString);
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  const sslmode = url.searchParams.get('sslmode');
  const insecureOverride = process.env.ALLOW_INSECURE_POSTGRES === 'true' && sslmode === 'disable';
  if (!isLocal && sslmode !== 'verify-full' && !insecureOverride) {
    throw new Error('Remote PostgreSQL requires sslmode=verify-full, or an explicit ALLOW_INSECURE_POSTGRES=true override with sslmode=disable');
  }
  if (!isLocal && insecureOverride) {
    console.warn('WARNING: PostgreSQL connection is unencrypted. Credentials and data may be exposed in transit.');
  }

  const rawPoolMax = process.env.DB_POOL_MAX?.trim();
  const configuredMax = rawPoolMax ? Number(rawPoolMax) : NaN;
  const max = Number.isSafeInteger(configuredMax) && configuredMax > 0 && configuredMax <= 24
    ? configuredMax
    : process.env.IMPORT_EXECUTION_MODE === 'local' ? 12 : 6;

  const rawStmtTimeout = process.env.DB_STATEMENT_TIMEOUT_MS?.trim();
  const configuredStmtTimeout = rawStmtTimeout ? Number(rawStmtTimeout) : NaN;
  const statementTimeout =
    Number.isSafeInteger(configuredStmtTimeout) && configuredStmtTimeout >= 0 && configuredStmtTimeout <= 120_000
      ? configuredStmtTimeout
      : 30_000;

  return wrapDriverAdapterWithCircuitBreaker(
    new PrismaPg(
      {
        connectionString,
        max,
        // Public reads can fall back to a catalog snapshot; do not hold a request
        // for 30 seconds merely waiting for a pool slot under import load.
        connectionTimeoutMillis: databaseConnectionTimeout(process.env.DB_CONNECTION_TIMEOUT_MS),
        idleTimeoutMillis: 15_000,
        ...(statementTimeout > 0 ? { statement_timeout: statementTimeout } : {}),
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
      },
      {
        onPoolError: (err: Error) => {
          if (isDatabaseUnavailableError(err)) {
            recordDatabaseUnavailableError(err, false);
          } else {
            logDatabaseErrorThrottled(err.message, err);
          }
        },
        onConnectionError: (err: Error) => {
          if (isDatabaseUnavailableError(err)) {
            recordDatabaseUnavailableError(err, false);
          } else {
            logDatabaseErrorThrottled(err.message, err);
          }
        },
      },
    ),
  );
}

function createPrismaClient(): PrismaClient {
  const connectionString = getEffectiveDatabaseUrl();
  const adapter = driver === 'pg'
    ? postgresAdapter()
    : wrapDriverAdapterWithCircuitBreaker(new PrismaNeon({ connectionString }));
  const client = new PrismaClient({
    adapter,
    log: [
      { emit: 'event', level: 'error' },
      { emit: 'event', level: 'warn' },
    ],
  });
  client.$on('error', (event) => {
    logDatabaseErrorThrottled(event.message);
  });
  if (process.env.NODE_ENV === 'development') {
    client.$on('warn', (event) => {
      console.warn('[prisma:warn]', event.message);
    });
  }
  return client as unknown as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Reuse the same pool in development, production runtimes, and Next.js build
// workers. Creating the adapter before this cache check leaked an unused pool
// for every route bundle during prerendering.
globalForPrisma.prisma = prisma;
