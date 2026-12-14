const MAX_ROUTER_STATE_HEADER_LENGTH = 20 * 2000;
const MAX_ROUTER_STATE_DEPTH = 64;

const VALID_DYNAMIC_PARAM_TYPES = new Set([
  'c',
  'ci(..)(..)',
  'ci(.)',
  'ci(..)',
  'ci(...)',
  'oc',
  'd',
  'di(..)(..)',
  'di(.)',
  'di(..)',
  'di(...)',
]);

const VALID_REFRESH_MARKERS = new Set([
  'refetch',
  'inside-shared-layout',
  'metadata-only',
]);

function isValidSegment(value: unknown): boolean {
  if (typeof value === 'string') return true;
  if (!Array.isArray(value) || value.length !== 4) return false;
  const [paramName, paramCacheKey, dynamicParamType, staticSiblings] = value;
  if (typeof paramName !== 'string' || typeof paramCacheKey !== 'string') return false;
  if (typeof dynamicParamType !== 'string' || !VALID_DYNAMIC_PARAM_TYPES.has(dynamicParamType)) {
    return false;
  }
  if (staticSiblings !== null) {
    if (!Array.isArray(staticSiblings)) return false;
    for (const sibling of staticSiblings) {
      if (typeof sibling !== 'string') return false;
    }
  }
  return true;
}

function isValidFlightRouterStateNode(value: unknown, depth: number): boolean {
  if (depth > MAX_ROUTER_STATE_DEPTH) return false;
  if (!Array.isArray(value) || value.length < 2 || value.length > 6) return false;

  const [segment, parallelRoutes, urlTuple, refreshMarker, flags, extra] = value;

  if (!isValidSegment(segment)) return false;

  if (typeof parallelRoutes !== 'object' || parallelRoutes === null || Array.isArray(parallelRoutes)) {
    return false;
  }
  for (const child of Object.values(parallelRoutes as Record<string, unknown>)) {
    if (!isValidFlightRouterStateNode(child, depth + 1)) return false;
  }

  if (value.length >= 3 && urlTuple !== undefined && urlTuple !== null) {
    if (
      !Array.isArray(urlTuple) ||
      urlTuple.length !== 2 ||
      typeof urlTuple[0] !== 'string' ||
      typeof urlTuple[1] !== 'string'
    ) {
      return false;
    }
  }

  if (value.length >= 4 && refreshMarker !== undefined && refreshMarker !== null) {
    if (typeof refreshMarker !== 'string' || !VALID_REFRESH_MARKERS.has(refreshMarker)) {
      return false;
    }
  }

  if (value.length >= 5 && flags !== undefined && flags !== null) {
    if (typeof flags !== 'number' || !Number.isFinite(flags)) {
      return false;
    }
  }

  if (value.length >= 6 && extra !== undefined) {
    if (typeof extra !== 'string') {
      return false;
    }
  }

  return true;
}

/**
 * Mirrors Next.js 16 `parseAndValidateFlightRouterState` so malformed, fuzzed,
 * or legacy Next.js 14/15 `Next-Router-State-Tree` headers are cleanly rejected
 * with 400 Bad Request in `proxy.ts` (triggering graceful `doMpaNavigation` on
 * stale browser tabs and avoiding noisy 500 stack traces from scanners).
 */
export function isValidNextRouterStateTreeHeader(rawHeader: string): boolean {
  if (!rawHeader || rawHeader.length > MAX_ROUTER_STATE_HEADER_LENGTH) {
    return false;
  }
  try {
    const decoded = decodeURIComponent(rawHeader);
    const parsed: unknown = JSON.parse(decoded);
    return isValidFlightRouterStateNode(parsed, 0);
  } catch {
    return false;
  }
}
