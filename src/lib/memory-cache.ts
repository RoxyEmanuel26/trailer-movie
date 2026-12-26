export interface MemoryCacheOptions {
  maxEntries: number;
  ttlMs: number;
  /** Keep slow site-wide aggregate caches warm across routine single-entity mutations. */
  preserveOnGlobalClear?: boolean;
  /**
   * Extra grace window (ms) after `ttlMs` during which `getOrLoad` may return the
   * last good cached value if the refresh loader fails (e.g. DB queue saturation 53300).
   * Defaults to up to 4 hours for `preserveOnGlobalClear` heavy caches, or 0 otherwise.
   */
  staleOnErrorMs?: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  staleUntil: number;
}

const GLOBAL_CACHE_REGISTRY_KEY = '__movieflixActiveMemoryCaches';
const GLOBAL_HEAVY_CACHE_REGISTRY_KEY = '__movieflixHeavyMemoryCaches';

interface RegisteredCache {
  clear: () => void;
  softExpireAll: () => void;
  hasStaleFallback: boolean;
}

function getCacheRegistry(key: typeof GLOBAL_CACHE_REGISTRY_KEY | typeof GLOBAL_HEAVY_CACHE_REGISTRY_KEY): Set<RegisteredCache> {
  const globalStore = globalThis as typeof globalThis & {
    [GLOBAL_CACHE_REGISTRY_KEY]?: Set<RegisteredCache>;
    [GLOBAL_HEAVY_CACHE_REGISTRY_KEY]?: Set<RegisteredCache>;
  };
  if (!globalStore[key]) {
    globalStore[key] = new Set();
  }
  return globalStore[key]!;
}

export function clearAllPublicMemoryCaches(options?: { includeHeavy?: boolean; softExpire?: boolean }) {
  for (const cacheInstance of getCacheRegistry(GLOBAL_CACHE_REGISTRY_KEY)) {
    if (options?.softExpire && cacheInstance.hasStaleFallback) {
      cacheInstance.softExpireAll();
    } else {
      cacheInstance.clear();
    }
  }
  if (options?.includeHeavy) {
    for (const cacheInstance of getCacheRegistry(GLOBAL_HEAVY_CACHE_REGISTRY_KEY)) {
      cacheInstance.clear();
    }
  }
}

export function stableCacheKey(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCacheKey(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableCacheKey(v)}`).join(',')}}`;
}

export function createMemoryCache<T>(options: MemoryCacheOptions) {
  const store = new Map<string, CacheEntry<T>>();
  const inFlight = new Map<string, Promise<T>>();
  let epoch = 0;
  const { maxEntries, ttlMs } = options;
  const staleOnErrorMs =
    typeof options.staleOnErrorMs === 'number'
      ? Math.max(0, options.staleOnErrorMs)
      : options.preserveOnGlobalClear
        ? Math.min(ttlMs * 4, 4 * 3_600_000)
        : Math.min(ttlMs * 4, 2 * 3_600_000);

  const instance = {
    get(key: string): T | undefined {
      const entry = store.get(key);
      if (!entry) return undefined;
      const now = Date.now();
      if (now > entry.expiresAt) {
        if (now > entry.staleUntil) {
          store.delete(key);
        }
        return undefined;
      }
      // Refresh LRU order
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    },

    set(key: string, value: T, customTtlMs = ttlMs): void {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= maxEntries) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) {
          store.delete(oldestKey);
        }
      }
      const now = Date.now();
      const expiresAt = now + customTtlMs;
      store.set(key, {
        value,
        expiresAt,
        staleUntil: expiresAt + (value === null || value === undefined ? 0 : staleOnErrorMs),
      });
    },

    async getOrLoad(key: string, loader: () => Promise<T>, customTtlMs = ttlMs): Promise<T> {
      const now = Date.now();
      const existing = store.get(key);
      if (existing) {
        if (now <= existing.expiresAt) {
          // Refresh LRU order on fresh hit
          store.delete(key);
          store.set(key, existing);
          return existing.value;
        }
        if (now > existing.staleUntil) {
          store.delete(key);
        }
      }

      const staleFallback =
        existing && now <= existing.staleUntil && existing.value !== null && existing.value !== undefined
          ? existing.value
          : undefined;

      const existingPromise = inFlight.get(key);
      if (existingPromise) {
        return existingPromise;
      }

      const startEpoch = epoch;
      const promise: Promise<T> = loader()
        .then((result) => {
          const isCurrent = epoch === startEpoch && inFlight.get(key) === promise;
          if (inFlight.get(key) === promise) {
            inFlight.delete(key);
          }
          if (isCurrent) {
            // Do not cache null/undefined for long if an entity is missing, or cache briefly (30s) to prevent 404 stampedes
            if (result === null || result === undefined) {
              instance.set(key, result, Math.min(customTtlMs, 30_000));
            } else {
              instance.set(key, result, customTtlMs);
            }
          }
          return result;
        })
        .catch((err) => {
          if (inFlight.get(key) === promise) {
            inFlight.delete(key);
          }
          if (staleFallback !== undefined && epoch === startEpoch) {
            return staleFallback;
          }
          throw err;
        });

      inFlight.set(key, promise);
      return promise;
    },

    delete(key: string): void {
      store.delete(key);
      inFlight.delete(key);
    },

    softExpireAll(): void {
      const expiredAt = Date.now() - 1;
      for (const entry of store.values()) {
        if (entry.expiresAt > expiredAt) {
          entry.expiresAt = expiredAt;
        }
      }
    },

    clear(): void {
      epoch += 1;
      store.clear();
      inFlight.clear();
    },

    hasStaleFallback: staleOnErrorMs > 0,
  };

  if (options.preserveOnGlobalClear) {
    getCacheRegistry(GLOBAL_HEAVY_CACHE_REGISTRY_KEY).add(instance);
  } else {
    getCacheRegistry(GLOBAL_CACHE_REGISTRY_KEY).add(instance);
  }
  return instance;
}
