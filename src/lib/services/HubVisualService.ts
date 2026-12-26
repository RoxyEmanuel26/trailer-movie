import fs from 'node:fs';
import path from 'node:path';
import { cache } from 'react';
import { createMemoryCache } from '../memory-cache';
import { readPublicSnapshotWithAge, writePublicSnapshot } from '../public-catalog-snapshot';
import { MovieRepository } from '../repositories/MovieRepository';
import { STREAMING_CATALOG } from '../streaming-catalog';
import { STUDIO_CATALOG } from '../studio-catalog';
import { THEME_CATALOG } from '../theme-catalog';
import { ORIGIN_CATALOG } from '../public-catalog';

export interface HubVisualEntry {
  backdropUrl: string | null;
  featuredTitle: string | null;
  posterStrip: string[];
  logoUrl?: string | null;
}

export type HubCategoryFolder =
  | 'popular'
  | 'genres'
  | 'streaming'
  | 'studios'
  | 'countries'
  | 'years'
  | 'themes'
  | 'home';

export interface HomepageBottomVisuals {
  streamingSpotlights: Record<string, HubVisualEntry>;
  providerLogosBySlug: Record<string, string | null>;
  studioSpotlights: Record<string, HubVisualEntry>;
  studioLogosBySlug: Record<string, string | null>;
  themeSpotlights: Record<string, HubVisualEntry>;
  directoryCards: Record<string, HubVisualEntry>;
  streamingMiniLogos: string[];
}

export interface VisualPoolMovie {
  id: string;
  title: string;
  backdropUrl: string;
  posterUrl: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  popularity: number;
  voteAverage: number;
  voteCount: number;
  revenueNum: number;
  released: boolean;
  genreIds: Set<string>;
  countryCodes: Set<string>;
  languageCodes: Set<string>;
  companyTmdbIds: Set<number>;
  keywordTmdbIds: Set<number>;
  providerTmdbIds: Set<number>;
}

export interface HubVisualPool {
  movies: VisualPoolMovie[];
  providerLogos: Map<number, string>;
  companyLogos: Map<number, string>;
}

const EMPTY_POOL: HubVisualPool = {
  movies: [],
  providerLogos: new Map(),
  companyLogos: new Map(),
};

const hubVisualPoolCache = createMemoryCache<HubVisualPool>({
  maxEntries: 2,
  ttlMs: 60 * 60_000,
  preserveOnGlobalClear: true,
});

const customOverrideCache = createMemoryCache<string | null>({
  maxEntries: 256,
  ttlMs: 10 * 60_000,
});

/**
 * Checks if an optional user-supplied custom cover image exists at
 * `public/hubs/<category>/<slug>.{webp,jpg,png}` and returns its public URL.
 */
export function resolveOptionalCustomHubCover(
  category: HubCategoryFolder,
  slug: string,
): string | null {
  if (!/^[a-z0-9-]+$/i.test(slug)) return null;
  const cacheKey = `${category}/${slug}`;
  const cached = customOverrideCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const baseDir = path.join(process.cwd(), 'public', 'hubs', category);
  let resolved: string | null = null;
  for (const ext of ['webp', 'jpg', 'jpeg', 'png']) {
    const filePath = path.join(baseDir, `${slug}.${ext}`);
    if (fs.existsSync(filePath)) {
      resolved = `/hubs/${category}/${slug}.${ext}`;
      break;
    }
  }
  customOverrideCache.set(cacheKey, resolved);
  return resolved;
}

/**
 * Picks a distinct, non-duplicated HD backdrop for each card in a hub page so adjacent
 * cards showcase varied cinema stills rather than repeating the same blockbuster.
 * Falls back to the top match if every candidate was already claimed by an earlier card.
 */
export function pickDeduplicatedVisual<T extends { id: string; title: string; backdropUrl: string; posterUrl: string | null }>(
  candidates: T[],
  usedMovieIds: Set<string>,
  options?: {
    customOverrideUrl?: string | null;
    logoUrl?: string | null;
    posterCount?: number;
  },
): HubVisualEntry {
  const posterCount = options?.posterCount ?? 0;
  const preferred = candidates.find((m) => !usedMovieIds.has(m.id)) || candidates[0] || null;
  if (preferred) {
    usedMovieIds.add(preferred.id);
  }

  const posterStrip: string[] = [];
  if (posterCount > 0) {
    for (const movie of candidates) {
      if (posterStrip.length >= posterCount) break;
      if (movie.posterUrl && !posterStrip.includes(movie.posterUrl)) {
        posterStrip.push(movie.posterUrl);
      }
    }
  }

  return {
    backdropUrl: options?.customOverrideUrl || preferred?.backdropUrl || null,
    featuredTitle: preferred?.title || null,
    posterStrip,
    logoUrl: options?.logoUrl ?? null,
  };
}

const HUB_VISUAL_POOL_SNAPSHOT_KEY = 'hub-visual-pool-v2';
const HUB_VISUAL_POOL_FRESH_TTL_MS = 6 * 60 * 60_000;
const HUB_VISUAL_POOL_DISK_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const HUB_VISUAL_POOL_FAILURE_BACKOFF_MS = 10 * 60_000;

interface SerializedVisualPoolMovie {
  id: string;
  title: string;
  backdropUrl: string;
  posterUrl: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  popularity: number;
  voteAverage: number;
  voteCount: number;
  revenueNum: number;
  released: boolean;
  genreIds: string[];
  countryCodes: string[];
  languageCodes: string[];
  companyTmdbIds: number[];
  keywordTmdbIds: number[];
  providerTmdbIds: number[];
}

interface SerializedHubVisualPool {
  movies: SerializedVisualPoolMovie[];
  providerLogos: Array<[number, string]>;
  companyLogos: Array<[number, string]>;
}

function serializeVisualPool(pool: HubVisualPool): SerializedHubVisualPool {
  return {
    movies: pool.movies.map((m) => ({
      ...m,
      genreIds: Array.from(m.genreIds),
      countryCodes: Array.from(m.countryCodes),
      languageCodes: Array.from(m.languageCodes),
      companyTmdbIds: Array.from(m.companyTmdbIds),
      keywordTmdbIds: Array.from(m.keywordTmdbIds),
      providerTmdbIds: Array.from(m.providerTmdbIds),
    })),
    providerLogos: Array.from(pool.providerLogos.entries()),
    companyLogos: Array.from(pool.companyLogos.entries()),
  };
}

function deserializeVisualPool(raw: SerializedHubVisualPool): HubVisualPool {
  return {
    movies: raw.movies.map((m) => ({
      ...m,
      genreIds: new Set(m.genreIds),
      countryCodes: new Set(m.countryCodes),
      languageCodes: new Set(m.languageCodes),
      companyTmdbIds: new Set(m.companyTmdbIds),
      keywordTmdbIds: new Set(m.keywordTmdbIds),
      providerTmdbIds: new Set(m.providerTmdbIds),
    })),
    providerLogos: new Map(raw.providerLogos),
    companyLogos: new Map(raw.companyLogos),
  };
}

function isValidSerializedVisualPool(value: unknown): value is SerializedHubVisualPool {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  return (
    Array.isArray(c.movies) &&
    c.movies.length > 0 &&
    Array.isArray(c.providerLogos) &&
    Array.isArray(c.companyLogos)
  );
}

const HUB_VISUAL_SWR_KEY = '__movieflixHubVisualPoolSwr';
interface HubVisualSwrState {
  inFlight: Promise<HubVisualPool | null> | null;
  lastFailureAt: number;
}
function getHubVisualSwrState(): HubVisualSwrState {
  const g = globalThis as typeof globalThis & { [HUB_VISUAL_SWR_KEY]?: HubVisualSwrState };
  if (!g[HUB_VISUAL_SWR_KEY]) {
    g[HUB_VISUAL_SWR_KEY] = { inFlight: null, lastFailureAt: 0 };
  }
  return g[HUB_VISUAL_SWR_KEY]!;
}

function triggerHubVisualPoolRefresh(): Promise<HubVisualPool | null> {
  const swr = getHubVisualSwrState();
  if (swr.inFlight) return swr.inFlight;
  if (swr.lastFailureAt > 0 && Date.now() - swr.lastFailureAt < HUB_VISUAL_POOL_FAILURE_BACKOFF_MS) {
    return Promise.resolve(null);
  }
  const allProviderIds = STREAMING_CATALOG.flatMap((s) => s.tmdbIds);
  const allCompanyIds = STUDIO_CATALOG.flatMap((s) => s.tmdbIds);
  const allKeywordIds = THEME_CATALOG.flatMap((t) => t.keywordTmdbIds);
  const allCountryCodes = ORIGIN_CATALOG.flatMap((o) => o.countryCodes);

  const task = MovieRepository.getHubVisualDataPool({
    providerTmdbIds: allProviderIds,
    companyTmdbIds: allCompanyIds,
    keywordTmdbIds: allKeywordIds,
    countryCodes: allCountryCodes,
  })
    .then(async (fresh) => {
      swr.lastFailureAt = 0;
      hubVisualPoolCache.set(HUB_VISUAL_POOL_SNAPSHOT_KEY, fresh, HUB_VISUAL_POOL_FRESH_TTL_MS);
      if (fresh.movies.length > 0) {
        await writePublicSnapshot(HUB_VISUAL_POOL_SNAPSHOT_KEY, serializeVisualPool(fresh)).catch(() => undefined);
      }
      return fresh;
    })
    .catch(() => {
      swr.lastFailureAt = Date.now();
      return null;
    })
    .finally(() => {
      if (swr.inFlight === task) {
        swr.inFlight = null;
      }
    });
  swr.inFlight = task;
  return task;
}

export class HubVisualService {
  static getPool = cache(async (): Promise<HubVisualPool> => {
    try {
      const memCached = hubVisualPoolCache.get(HUB_VISUAL_POOL_SNAPSHOT_KEY);
      if (memCached) return memCached;

      const diskSnapshot = await readPublicSnapshotWithAge(
        HUB_VISUAL_POOL_SNAPSHOT_KEY,
        isValidSerializedVisualPool,
        HUB_VISUAL_POOL_DISK_MAX_AGE_MS,
      );
      if (diskSnapshot) {
        const pool = deserializeVisualPool(diskSnapshot.data);
        const remainingMs = Math.max(60_000, HUB_VISUAL_POOL_FRESH_TTL_MS - diskSnapshot.ageMs);
        hubVisualPoolCache.set(HUB_VISUAL_POOL_SNAPSHOT_KEY, pool, remainingMs);
        if (diskSnapshot.ageMs > HUB_VISUAL_POOL_FRESH_TTL_MS) {
          void triggerHubVisualPoolRefresh();
        }
        return pool;
      }

      const fresh = await triggerHubVisualPoolRefresh();
      return fresh ?? EMPTY_POOL;
    } catch {
      return EMPTY_POOL;
    }
  });

  static async getGenreVisuals(
    genres: Array<{ id: string; slug: string }>,
  ): Promise<Map<string, HubVisualEntry>> {
    const pool = await this.getPool();
    const used = new Set<string>();
    const map = new Map<string, HubVisualEntry>();
    for (const genre of genres) {
      const matches = pool.movies.filter((m) => m.genreIds.has(genre.id));
      map.set(
        genre.slug,
        pickDeduplicatedVisual(matches, used, {
          customOverrideUrl: resolveOptionalCustomHubCover('genres', genre.slug),
        }),
      );
    }
    return map;
  }

  static async getPopularVisuals(
    liveTrendingMovies: Array<{ id: string; title: string; backdropUrl?: string | null; posterUrl?: string | null }> = [],
  ): Promise<Map<string, HubVisualEntry>> {
    const pool = await this.getPool();
    const used = new Set<string>();
    const map = new Map<string, HubVisualEntry>();

    // Match live trending movies against pool (for backdrops) or keep their own backdropUrl
    const poolById = new Map(pool.movies.map((m) => [m.id, m]));
    const trendingCandidates = liveTrendingMovies
      .map((m) => {
        const fromPool = poolById.get(m.id);
        const backdropUrl = m.backdropUrl || fromPool?.backdropUrl || '';
        const posterUrl = m.posterUrl || fromPool?.posterUrl || null;
        return backdropUrl ? { id: m.id, title: m.title, backdropUrl, posterUrl } : null;
      })
      .filter((x): x is { id: string; title: string; backdropUrl: string; posterUrl: string | null } => Boolean(x));

    const popularSorted = pool.movies;
    const topRatedSorted = [...pool.movies]
      .filter((m) => m.voteCount >= 50 && m.voteAverage > 0)
      .sort((a, b) => b.voteAverage - a.voteAverage || b.voteCount - a.voteCount);
    const latestSorted = [...pool.movies]
      .filter((m) => m.released && m.releaseYear !== null)
      .sort((a, b) => (b.releaseYear || 0) - (a.releaseYear || 0) || b.popularity - a.popularity);
    const boxOfficeSorted = [...pool.movies]
      .filter((m) => m.revenueNum >= 1)
      .sort((a, b) => b.revenueNum - a.revenueNum || b.popularity - a.popularity);

    const chartMap: Array<[string, Array<{ id: string; title: string; backdropUrl: string; posterUrl: string | null }>]> = [
      ['trending', trendingCandidates.length > 0 ? trendingCandidates : popularSorted],
      ['most-popular', popularSorted],
      ['top-rated', topRatedSorted],
      ['latest-releases', latestSorted],
      ['highest-grossing', boxOfficeSorted],
    ];

    for (const [slug, candidates] of chartMap) {
      map.set(
        slug,
        pickDeduplicatedVisual(candidates, used, {
          customOverrideUrl: resolveOptionalCustomHubCover('popular', slug),
          posterCount: 3,
        }),
      );
    }
    return map;
  }

  static async getStreamingVisuals(
    platforms: Array<{ slug: string; tmdbIds: number[] }>,
  ): Promise<Map<string, HubVisualEntry>> {
    const pool = await this.getPool();
    const used = new Set<string>();
    const map = new Map<string, HubVisualEntry>();
    for (const platform of platforms) {
      const idSet = new Set(platform.tmdbIds);
      const matches = pool.movies.filter((m) => {
        for (const pid of idSet) {
          if (m.providerTmdbIds.has(pid)) return true;
        }
        return false;
      });
      let logoUrl: string | null = null;
      for (const pid of platform.tmdbIds) {
        const found = pool.providerLogos.get(pid);
        if (found) {
          logoUrl = found;
          break;
        }
      }
      map.set(
        platform.slug,
        pickDeduplicatedVisual(matches, used, {
          customOverrideUrl: resolveOptionalCustomHubCover('streaming', platform.slug),
          logoUrl,
        }),
      );
    }
    return map;
  }

  static async getStudioVisuals(
    studios: Array<{ slug: string; tmdbIds: number[] }>,
  ): Promise<Map<string, HubVisualEntry>> {
    const pool = await this.getPool();
    const used = new Set<string>();
    const map = new Map<string, HubVisualEntry>();
    for (const studio of studios) {
      const idSet = new Set(studio.tmdbIds);
      const matches = pool.movies.filter((m) => {
        for (const cid of idSet) {
          if (m.companyTmdbIds.has(cid)) return true;
        }
        return false;
      });
      let logoUrl: string | null = null;
      for (const cid of studio.tmdbIds) {
        const found = pool.companyLogos.get(cid);
        if (found) {
          logoUrl = found;
          break;
        }
      }
      map.set(
        studio.slug,
        pickDeduplicatedVisual(matches, used, {
          customOverrideUrl: resolveOptionalCustomHubCover('studios', studio.slug),
          logoUrl,
        }),
      );
    }
    return map;
  }

  static async getOriginVisuals(
    origins: Array<{ slug: string; countryCodes: string[]; languageCodes: string[] }>,
  ): Promise<Map<string, HubVisualEntry>> {
    const pool = await this.getPool();
    const used = new Set<string>();
    const map = new Map<string, HubVisualEntry>();
    for (const origin of origins) {
      const countries = new Set(origin.countryCodes.map((c) => c.toUpperCase()));
      const langs = new Set(origin.languageCodes.map((l) => l.toLowerCase()));
      const matches = pool.movies.filter((m) => {
        for (const c of countries) {
          if (m.countryCodes.has(c)) return true;
        }
        for (const l of langs) {
          if (m.languageCodes.has(l)) return true;
        }
        return false;
      });
      map.set(
        origin.slug,
        pickDeduplicatedVisual(matches, used, {
          customOverrideUrl: resolveOptionalCustomHubCover('countries', origin.slug),
        }),
      );
    }
    return map;
  }

  static async getYearAndDecadeVisuals(
    years: number[],
    decades: Array<{ slug: string; startYear: number; endYear: number }>,
  ): Promise<{
    byYear: Map<number, HubVisualEntry>;
    byDecade: Map<string, HubVisualEntry>;
  }> {
    const pool = await this.getPool();
    const usedYears = new Set<string>();
    const byYear = new Map<number, HubVisualEntry>();
    for (const year of years) {
      const matches = pool.movies.filter((m) => m.releaseYear === year);
      byYear.set(
        year,
        pickDeduplicatedVisual(matches, usedYears, {
          customOverrideUrl: resolveOptionalCustomHubCover('years', String(year)),
        }),
      );
    }

    const usedDecades = new Set<string>();
    const byDecade = new Map<string, HubVisualEntry>();
    for (const decade of decades) {
      const matches = pool.movies.filter(
        (m) => m.releaseYear !== null && m.releaseYear >= decade.startYear && m.releaseYear <= decade.endYear,
      );
      byDecade.set(
        decade.slug,
        pickDeduplicatedVisual(matches, usedDecades, {
          customOverrideUrl: resolveOptionalCustomHubCover('years', decade.slug),
          posterCount: 3,
        }),
      );
    }

    return { byYear, byDecade };
  }

  static async getThemeVisuals(
    themes: Array<{ slug: string; keywordTmdbIds: number[] }>,
  ): Promise<Map<string, HubVisualEntry>> {
    const pool = await this.getPool();
    const used = new Set<string>();
    const map = new Map<string, HubVisualEntry>();
    for (const theme of themes) {
      const kwSet = new Set(theme.keywordTmdbIds);
      const matches = pool.movies.filter((m) => {
        for (const kw of kwSet) {
          if (m.keywordTmdbIds.has(kw)) return true;
        }
        return false;
      });
      map.set(
        theme.slug,
        pickDeduplicatedVisual(matches, used, {
          customOverrideUrl: resolveOptionalCustomHubCover('themes', theme.slug),
        }),
      );
    }
    return map;
  }

  static async getHomepageBottomVisuals(): Promise<HomepageBottomVisuals> {
    const pool = await this.getPool();
    const providerBySlug = new Map(STREAMING_CATALOG.map((p) => [p.slug, p]));
    const studioBySlug = new Map(STUDIO_CATALOG.map((s) => [s.slug, s]));
    const themeBySlug = new Map(THEME_CATALOG.map((t) => [t.slug, t]));

    const findProviderLogo = (slug: string): string | null => {
      const item = providerBySlug.get(slug);
      if (!item) return null;
      for (const pid of item.tmdbIds) {
        const found = pool.providerLogos.get(pid);
        if (found) return found;
      }
      return null;
    };

    const findStudioLogo = (slug: string): string | null => {
      const item = studioBySlug.get(slug);
      if (!item) return null;
      for (const cid of item.tmdbIds) {
        const found = pool.companyLogos.get(cid);
        if (found) return found;
      }
      return null;
    };

    const matchProviderMovies = (slug: string) => {
      const item = providerBySlug.get(slug);
      if (!item) return pool.movies;
      const ids = new Set(item.tmdbIds);
      const matched = pool.movies.filter((m) => {
        for (const id of ids) {
          if (m.providerTmdbIds.has(id)) return true;
        }
        return false;
      });
      return matched.length > 0 ? matched : pool.movies;
    };

    const matchStudioMovies = (slug: string) => {
      const item = studioBySlug.get(slug);
      if (!item) return pool.movies;
      const ids = new Set(item.tmdbIds);
      const matched = pool.movies.filter((m) => {
        for (const id of ids) {
          if (m.companyTmdbIds.has(id)) return true;
        }
        return false;
      });
      return matched.length > 0 ? matched : pool.movies;
    };

    const matchThemeMovies = (slug: string) => {
      const item = themeBySlug.get(slug);
      if (!item) return pool.movies;
      const ids = new Set(item.keywordTmdbIds);
      const matched = pool.movies.filter((m) => {
        for (const id of ids) {
          if (m.keywordTmdbIds.has(id)) return true;
        }
        return false;
      });
      return matched.length > 0 ? matched : pool.movies;
    };

    // Shared deduplication set across ALL 3 bottom sections so every cinema still is 100% unique
    const usedOnHomepage = new Set<string>();

    // 1. Streaming Spotlights (4 unique stills) + Provider Logo Map (for all 20 links)
    const streamingSpotlightDefs: Array<{ key: string; platformSlug: string }> = [
      { key: 'netflix-us', platformSlug: 'netflix' },
      { key: 'netflix-uk', platformSlug: 'netflix' },
      { key: 'prime-video-us', platformSlug: 'prime-video' },
      { key: 'disney-plus-us', platformSlug: 'disney-plus' },
    ];
    const streamingSpotlights: Record<string, HubVisualEntry> = {};
    for (const def of streamingSpotlightDefs) {
      streamingSpotlights[def.key] = pickDeduplicatedVisual(
        matchProviderMovies(def.platformSlug),
        usedOnHomepage,
        {
          customOverrideUrl: resolveOptionalCustomHubCover('home', def.key),
          logoUrl: findProviderLogo(def.platformSlug),
        },
      );
    }

    const providerLogosBySlug: Record<string, string | null> = {};
    for (const slug of [
      'netflix',
      'prime-video',
      'disney-plus',
      'max',
      'sky',
      'bbc-iplayer',
      'shudder',
      'u-next',
      'watcha',
      'viaplay',
    ]) {
      providerLogosBySlug[slug] = findProviderLogo(slug);
    }

    // 2. Studio Spotlights (4 unique stills) + Studio Logo Map (for all 16 featured studios)
    const studioSpotlights: Record<string, HubVisualEntry> = {};
    for (const slug of ['a24', 'studio-ghibli', 'blumhouse', 'marvel-studios']) {
      studioSpotlights[slug] = pickDeduplicatedVisual(matchStudioMovies(slug), usedOnHomepage, {
        customOverrideUrl: resolveOptionalCustomHubCover('studios', slug),
        logoUrl: findStudioLogo(slug),
      });
    }

    const studioLogosBySlug: Record<string, string | null> = {};
    for (const slug of [
      'a24',
      'studio-ghibli',
      'blumhouse',
      'marvel-studios',
      'pixar',
      'syncopy',
      'warner-bros',
      'universal-pictures',
      'bbc-film',
      'studiocanal',
      'film4',
      'working-title-films',
      'toho',
      'cj-enm',
      'mappa',
      'neon',
    ]) {
      studioLogosBySlug[slug] = findStudioLogo(slug);
    }

    // 3. Theme Spotlights (4 unique stills)
    const themeSpotlights: Record<string, HubVisualEntry> = {};
    for (const slug of ['halloween', 'christmas', 'plot-twist', 'anime']) {
      themeSpotlights[slug] = pickDeduplicatedVisual(matchThemeMovies(slug), usedOnHomepage, {
        customOverrideUrl: resolveOptionalCustomHubCover('themes', slug),
      });
    }

    // 4. Bottom 10-Card Discovery Directory (strictly deduplicated against all spotlights above)
    const currentYear = new Date().getUTCFullYear();
    const recentReleased = pool.movies.filter(
      (m) => m.released && m.releaseYear !== null && m.releaseYear >= currentYear - 1,
    );
    const upcomingMovies = pool.movies.filter(
      (m) => !m.released || (m.releaseYear !== null && m.releaseYear >= currentYear),
    );
    const boxOfficeMovies = [...pool.movies]
      .filter((m) => m.revenueNum >= 1)
      .sort((a, b) => b.revenueNum - a.revenueNum || b.popularity - a.popularity);
    const shortRuntimeMovies = pool.movies.filter(
      (m) => m.runtimeMinutes !== null && m.runtimeMinutes >= 60 && m.runtimeMinutes <= 90,
    );
    const auteurStudioMovies = pool.movies.filter(
      (m) =>
        m.companyTmdbIds.has(41077) ||
        m.companyTmdbIds.has(3) ||
        m.companyTmdbIds.has(10342) ||
        m.companyTmdbIds.has(174),
    );
    const streamingMovies = pool.movies.filter((m) => m.providerTmdbIds.size > 0);

    const directoryCards: Record<string, HubVisualEntry> = {
      'in-theaters': pickDeduplicatedVisual(
        recentReleased.length > 0 ? recentReleased : pool.movies,
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'in-theaters') },
      ),
      trending: pickDeduplicatedVisual(pool.movies, usedOnHomepage, {
        customOverrideUrl: resolveOptionalCustomHubCover('home', 'trending'),
      }),
      upcoming: pickDeduplicatedVisual(
        upcomingMovies.length > 0 ? upcomingMovies : pool.movies,
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'upcoming') },
      ),
      tonight: pickDeduplicatedVisual(pool.movies, usedOnHomepage, {
        customOverrideUrl: resolveOptionalCustomHubCover('home', 'tonight'),
        posterCount: 3,
      }),
      collections: pickDeduplicatedVisual(
        boxOfficeMovies.length > 0 ? boxOfficeMovies : pool.movies,
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'collections') },
      ),
      studios: pickDeduplicatedVisual(
        auteurStudioMovies.length > 0 ? auteurStudioMovies : pool.movies,
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'studios') },
      ),
      themes: pickDeduplicatedVisual(
        [
          ...matchThemeMovies('time-travel'),
          ...matchThemeMovies('cyberpunk'),
          ...matchThemeMovies('heist'),
          ...matchThemeMovies('psychological-thriller'),
          ...matchThemeMovies('cult-classics'),
          ...pool.movies,
        ],
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'themes') },
      ),
      'under-90-minutes': pickDeduplicatedVisual(
        shortRuntimeMovies.length > 0 ? shortRuntimeMovies : pool.movies,
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'under-90-minutes') },
      ),
      streaming: pickDeduplicatedVisual(
        streamingMovies.length > 0 ? streamingMovies : pool.movies,
        usedOnHomepage,
        { customOverrideUrl: resolveOptionalCustomHubCover('home', 'streaming') },
      ),
      stats: {
        backdropUrl: resolveOptionalCustomHubCover('home', 'stats'),
        featuredTitle: null,
        posterStrip: [],
      },
    };

    const streamingMiniLogos = ['netflix', 'prime-video', 'disney-plus']
      .map((s) => providerLogosBySlug[s])
      .filter((url): url is string => Boolean(url));

    return {
      streamingSpotlights,
      providerLogosBySlug,
      studioSpotlights,
      studioLogosBySlug,
      themeSpotlights,
      directoryCards,
      streamingMiniLogos,
    };
  }
}
