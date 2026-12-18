import { isUpcomingReleaseDate } from './upcoming-guides';

function parseNonNegativeEnvNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

export interface SitemapMovieThresholds {
  minVotes: number;
  minPopularity: number;
  shortFilmMaxRuntimeMinutes: number;
  shortFilmMinVotes: number;
}

/**
 * Demand-first Tier-A sitemap curation thresholds for movies.
 * Keeps XML sitemaps focused on search-demand titles & upcoming releases
 * so Googlebot allocates crawl budget efficiently on high-value URLs.
 * All knobs are ENV-tunable for progressive unlocking as GSC indexation scales.
 */
export function getSitemapMovieThresholds(): SitemapMovieThresholds {
  return {
    minVotes: Math.floor(parseNonNegativeEnvNumber('SITEMAP_MOVIE_MIN_VOTES', 25)),
    minPopularity: parseNonNegativeEnvNumber('SITEMAP_MOVIE_MIN_POPULARITY', 12),
    shortFilmMaxRuntimeMinutes: Math.floor(
      parseNonNegativeEnvNumber('SITEMAP_SHORT_FILM_MAX_RUNTIME', 40),
    ),
    shortFilmMinVotes: Math.floor(
      parseNonNegativeEnvNumber('SITEMAP_SHORT_FILM_MIN_VOTES', 50),
    ),
  };
}

/**
 * Notable-star popularity threshold for people XML sitemaps.
 * Default 2.5 trims ~70K obscure extras down to ~3.6K searchable stars.
 */
export function getSitemapPersonMinPopularity(): number {
  return parseNonNegativeEnvNumber('SITEMAP_PERSON_MIN_POPULARITY', 2.5);
}

/**
 * Minimum voteCount for `/movies-like/[slug]` entries in XML sitemaps.
 * Default 200 prioritizes ~4.1K high-search-volume comparison guides.
 */
export function getSitemapMoviesLikeMinVotes(): number {
  return Math.floor(parseNonNegativeEnvNumber('SITEMAP_MOVIES_LIKE_MIN_VOTES', 200));
}

/**
 * Optional progressive unlocking caps for XML sitemaps (0 = uncapped).
 * Set in production ENV during early GSC recovery (e.g. SITEMAP_MAX_MOVIES=2500)
 * to keep Googlebot focused on highest-demand titles until indexation exceeds 50%.
 */
export function getSitemapMaxMovies(): number {
  return Math.floor(parseNonNegativeEnvNumber('SITEMAP_MAX_MOVIES', 0));
}

export function getSitemapMaxPeople(): number {
  return Math.floor(parseNonNegativeEnvNumber('SITEMAP_MAX_PEOPLE', 0));
}

export function getSitemapMaxMoviesLike(): number {
  return Math.floor(parseNonNegativeEnvNumber('SITEMAP_MAX_MOVIES_LIKE', 0));
}

export interface PublicMovieIndexabilityInput {
  importQualityStatus?: string | null;
  voteCount?: number | null;
  popularity?: number | null;
  runtimeMinutes?: number | null;
  releaseDate?: Date | string | null;
}

/**
 * Determines whether a `/movie/[slug]` page should emit `index, follow`
 * vs `noindex, follow`.
 *
 * Policy:
 * - Non-READY drafts/stubs are always `noindex, follow`.
 * - Upcoming releases are always `index, follow` (high trailer search demand).
 * - Ultra-thin past stubs with 0 votes and negligible popularity (< 2) — or
 *   obscure 0-vote short films (< 40 min) — receive `noindex, follow` to protect
 *   site-wide quality signals while remaining fully accessible to users (HTTP 200).
 */
export function isMovieIndexableForPublicSeo(movie: PublicMovieIndexabilityInput): boolean {
  if (movie.importQualityStatus !== 'READY') return false;
  if (isUpcomingReleaseDate(movie.releaseDate)) return true;

  const votes = movie.voteCount ?? 0;
  const popularity = movie.popularity ?? 0;
  const runtime = movie.runtimeMinutes ?? null;

  if (votes === 0 && popularity < 2) {
    return false;
  }
  if (runtime !== null && runtime > 0 && runtime < 40 && votes === 0 && popularity < 8) {
    return false;
  }
  return true;
}

/**
 * Checks whether a movie qualifies for the Tier-A demand-first XML sitemap.
 */
export function isMovieEligibleForSitemap(
  movie: PublicMovieIndexabilityInput,
  thresholds: SitemapMovieThresholds = getSitemapMovieThresholds(),
): boolean {
  if (movie.importQualityStatus !== 'READY') return false;

  const votes = movie.voteCount ?? 0;
  const popularity = movie.popularity ?? 0;
  const runtime = movie.runtimeMinutes ?? 999;
  const upcoming = isUpcomingReleaseDate(movie.releaseDate);

  const isObscureShort =
    runtime < thresholds.shortFilmMaxRuntimeMinutes && votes < thresholds.shortFilmMinVotes;
  if (isObscureShort) return false;

  return upcoming || votes >= thresholds.minVotes || popularity >= thresholds.minPopularity;
}

export interface PublicPersonIndexabilityInput {
  headshotUrl: string | null;
  biography: string | null;
  popularity?: number | null;
  movies: Array<{ movieId?: string; movie: { id: string } }>;
}

/**
 * Determines whether a `/person/[slug]` page should be indexed.
 * Aligned with notable-star curation so obscure single-credit extras do not
 * dilute crawl budget or domain-level quality signals.
 */
export function isPersonIndexableForPublicSeo(
  person: PublicPersonIndexabilityInput,
  minPopularity: number = getSitemapPersonMinPopularity(),
): boolean {
  if (!person.headshotUrl?.trim()) return false;
  const creditCount = new Set(person.movies.map((credit) => credit.movie.id)).size;
  if (creditCount <= 0) return false;

  const hasRichBio = (person.biography?.trim().length || 0) >= 160;
  const popularity = person.popularity ?? 0;

  if (hasRichBio && popularity >= minPopularity) return true;
  if (creditCount >= 5 && popularity >= 1.5) return true;
  return false;
}
