const TRANSIENT_DATABASE_CODES = new Set([
  'P1001', 'P1002', 'P1008', 'P1017', 'P2010', 'P2024', 'P2028', 'P2034',
  '08000', '08001', '08003', '08006', '53300', '57014', '57P03',
  'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT',
]);

const TRANSIENT_DATABASE_MESSAGE_PATTERN =
  /timeout exceeded when trying to connect|operation has timed out|canceling statement due to statement timeout|connection terminated (?:unexpectedly|due to connection timeout)|too many clients already|remaining connection slots|timed out fetching a new connection|socket timeout|catalog query wait queue/i;

export function isTransientDatabaseError(error: unknown, seen = new Set<unknown>()): boolean {
  if (!error || typeof error !== 'object' || seen.has(error)) return false;
  seen.add(error);
  const candidate = error as { code?: unknown; message?: unknown; cause?: unknown; meta?: unknown };
  if (typeof candidate.code === 'string' && TRANSIENT_DATABASE_CODES.has(candidate.code)) return true;
  if (typeof candidate.message === 'string' && TRANSIENT_DATABASE_MESSAGE_PATTERN.test(candidate.message)) {
    return true;
  }
  if (candidate.meta && typeof candidate.meta === 'object') {
    if (isTransientDatabaseError(candidate.meta, seen)) return true;
    const metaValues = Object.values(candidate.meta as Record<string, unknown>);
    for (const val of metaValues) {
      if (typeof val === 'string' && (TRANSIENT_DATABASE_CODES.has(val) || TRANSIENT_DATABASE_MESSAGE_PATTERN.test(val))) {
        return true;
      }
      if (val && typeof val === 'object' && isTransientDatabaseError(val, seen)) {
        return true;
      }
    }
  }
  return candidate.cause && candidate.cause !== error
    ? isTransientDatabaseError(candidate.cause, seen)
    : false;
}
