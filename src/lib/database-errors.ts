const DATABASE_UNAVAILABLE_CODES = new Set([
  'P1001',
  'P1002',
  'P1017',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08P01',
  '53100',
  '53200',
  '57P01',
  '57P02',
  '57P03',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
]);

const TRANSIENT_DATABASE_CODES = new Set([
  ...DATABASE_UNAVAILABLE_CODES,
  'P1008',
  'P2010',
  'P2024',
  'P2028',
  'P2034',
  '53300',
  '53400',
  '57014',
]);

const DATABASE_UNAVAILABLE_KINDS = new Set([
  'DatabaseNotReachable',
  'ConnectionClosed',
]);

const TRANSIENT_DATABASE_KINDS = new Set([
  ...DATABASE_UNAVAILABLE_KINDS,
  'SocketTimeout',
  'TooManyConnections',
]);

const DATABASE_UNAVAILABLE_MESSAGE_PATTERN =
  /the database system is not yet accepting connections|the database system is in recovery mode|the database system is starting up|the database system is shutting down|terminating connection due to (?:administrator command|crash)|can't reach database server|databasenotreachable|connectionclosed|connection refused|econnrefused|server (?:has )?closed the connection|connection terminated unexpectedly|database temporarily recovering \(circuit breaker open\)|code:\s*`?(?:57P01|57P02|57P03|08001|08006|53100|53200)`?/i;

const TRANSIENT_DATABASE_MESSAGE_PATTERN =
  /timeout exceeded when trying to connect|operation has timed out|canceling statement due to statement timeout|connection terminated (?:unexpectedly|due to connection timeout)|too many clients already|toomanyconnections|remaining connection slots|timed out fetching a new connection|socket timeout|sockettimeout|catalog query wait queue|code:\s*`?(?:57014|53300)`?/i;

function matchDatabaseError(
  error: unknown,
  codes: Set<string>,
  kinds: Set<string>,
  messagePatterns: RegExp[],
  seen = new Set<unknown>(),
): boolean {
  if (!error) return false;
  if (typeof error === 'string') {
    return codes.has(error) || kinds.has(error) || messagePatterns.some((re) => re.test(error));
  }
  if (typeof error !== 'object' || seen.has(error)) return false;
  seen.add(error);

  const candidate = error as {
    code?: unknown;
    originalCode?: unknown;
    kind?: unknown;
    message?: unknown;
    originalMessage?: unknown;
    cause?: unknown;
    meta?: unknown;
  };

  if (typeof candidate.code === 'string' && codes.has(candidate.code)) return true;
  if (typeof candidate.originalCode === 'string' && codes.has(candidate.originalCode)) return true;
  if (typeof candidate.kind === 'string' && kinds.has(candidate.kind)) return true;
  if (typeof candidate.message === 'string' && messagePatterns.some((re) => re.test(candidate.message as string))) {
    return true;
  }
  if (
    typeof candidate.originalMessage === 'string' &&
    messagePatterns.some((re) => re.test(candidate.originalMessage as string))
  ) {
    return true;
  }

  if (candidate.meta && typeof candidate.meta === 'object') {
    if (matchDatabaseError(candidate.meta, codes, kinds, messagePatterns, seen)) return true;
    for (const val of Object.values(candidate.meta as Record<string, unknown>)) {
      if (matchDatabaseError(val, codes, kinds, messagePatterns, seen)) return true;
    }
  }

  return candidate.cause && candidate.cause !== error
    ? matchDatabaseError(candidate.cause, codes, kinds, messagePatterns, seen)
    : false;
}

/**
 * Returns true when PostgreSQL itself is down, restarting, or in crash recovery
 * (e.g. 57P03, 57P01, 57P02, P1001, ECONNREFUSED, 53100 disk full, 53200 OOM).
 * Single-query statement timeouts (57014) do NOT trip this predicate.
 */
export function isDatabaseUnavailableError(error: unknown): boolean {
  return matchDatabaseError(error, DATABASE_UNAVAILABLE_CODES, DATABASE_UNAVAILABLE_KINDS, [
    DATABASE_UNAVAILABLE_MESSAGE_PATTERN,
  ]);
}

export function isTransientDatabaseError(error: unknown): boolean {
  return matchDatabaseError(error, TRANSIENT_DATABASE_CODES, TRANSIENT_DATABASE_KINDS, [
    DATABASE_UNAVAILABLE_MESSAGE_PATTERN,
    TRANSIENT_DATABASE_MESSAGE_PATTERN,
  ]);
}

export function extractDatabaseErrorCode(error: unknown, seen = new Set<unknown>()): string | null {
  if (!error) return null;
  if (typeof error === 'string') {
    const match = error.match(/Code:\s*`?([A-Z0-9]{5})`?/i);
    return match ? match[1].toUpperCase() : null;
  }
  if (typeof error !== 'object' || seen.has(error)) return null;
  seen.add(error);

  const candidate = error as {
    code?: unknown;
    originalCode?: unknown;
    message?: unknown;
    meta?: unknown;
    cause?: unknown;
  };
  if (typeof candidate.originalCode === 'string' && TRANSIENT_DATABASE_CODES.has(candidate.originalCode)) {
    return candidate.originalCode;
  }
  if (typeof candidate.code === 'string' && TRANSIENT_DATABASE_CODES.has(candidate.code)) {
    return candidate.code;
  }
  if (candidate.cause && candidate.cause !== error) {
    const nested = extractDatabaseErrorCode(candidate.cause, seen);
    if (nested) return nested;
  }
  if (candidate.meta && typeof candidate.meta === 'object') {
    const fromMeta = extractDatabaseErrorCode(candidate.meta, seen);
    if (fromMeta) return fromMeta;
    for (const val of Object.values(candidate.meta as Record<string, unknown>)) {
      const found = extractDatabaseErrorCode(val, seen);
      if (found) return found;
    }
  }
  if (typeof candidate.message === 'string') {
    const fromMessage = extractDatabaseErrorCode(candidate.message, seen);
    if (fromMessage) return fromMessage;
  }
  return null;
}
