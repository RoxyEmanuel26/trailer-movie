export type TrendingScoreInput = {
  id: string;
  popularity: number | null;
  voteCount: number | null;
  releaseDate: Date | null;
  runtimeMinutes?: number | null;
  tmdbTrendingRank?: number | null;
  views: number;
  trailerPlays: number;
};

const MIN_SITE_TOTAL_INTERACTIONS = 25;
const MIN_LEADER_INTERACTIONS = 10;

function normalize(value: number, maximum: number) {
  return maximum > 0 ? Math.max(0, value) / maximum : 0;
}

function freshnessScore(releaseDate: Date | null, now: Date) {
  if (!releaseDate) return 0;
  const ageInDays = Math.max(0, (now.getTime() - releaseDate.getTime()) / 86_400_000);
  return Math.max(0, 1 - ageInDays / 365);
}

export function rankTrendingCandidates<T extends TrendingScoreInput>(candidates: T[], now = new Date()) {
  const maximums = candidates.reduce(
    (result, movie) => ({
      views: Math.max(result.views, movie.views),
      trailerPlays: Math.max(result.trailerPlays, movie.trailerPlays),
      popularity: Math.max(result.popularity, movie.popularity || 0),
      voteCount: Math.max(result.voteCount, movie.voteCount || 0),
      siteActivity: Math.max(result.siteActivity, movie.views + movie.trailerPlays),
    }),
    { views: 0, trailerPlays: 0, popularity: 0, voteCount: 0, siteActivity: 0 },
  );
  const interactions = candidates.reduce((total, movie) => total + movie.views + movie.trailerPlays, 0);
  // Require both site-wide volume (>=25) AND a real per-movie leader (>=10)
  // so 1-2 stray clicks on obscure short films can never hijack "Trending now".
  const coldStart =
    interactions < MIN_SITE_TOTAL_INTERACTIONS || maximums.siteActivity < MIN_LEADER_INTERACTIONS;

  return candidates
    .map((movie) => {
      const freshness = freshnessScore(movie.releaseDate, now);
      let baseScore = coldStart
        ? normalize(movie.popularity || 0, maximums.popularity) * 0.45
          + normalize(movie.voteCount || 0, maximums.voteCount) * 0.25
          + freshness * 0.2
          + normalize(movie.views + movie.trailerPlays, maximums.siteActivity) * 0.1
        : normalize(movie.views, maximums.views) * 0.45
          + normalize(movie.trailerPlays, maximums.trailerPlays) * 0.25
          + normalize(movie.popularity || 0, maximums.popularity) * 0.15
          + normalize(movie.voteCount || 0, maximums.voteCount) * 0.1
          + freshness * 0.05;

      const isTmdbTrending =
        typeof movie.tmdbTrendingRank === 'number' &&
        Number.isFinite(movie.tmdbTrendingRank) &&
        movie.tmdbTrendingRank >= 1;

      if (!isTmdbTrending) {
        const isObscureShort =
          typeof movie.runtimeMinutes === 'number' &&
          movie.runtimeMinutes > 0 &&
          movie.runtimeMinutes < 40 &&
          (movie.voteCount || 0) < 100;
        if (isObscureShort) {
          baseScore *= 0.25;
        }
      }

      // Official live TMDB Trending items take top priority in authentic TMDB rank order
      // (with subtle tie-breaking from local popularity/engagement), falling back smoothly
      // to local catalog popularity & qualified engagement when TMDB trending is unavailable.
      const score = isTmdbTrending
        ? 100 - Math.min(99, movie.tmdbTrendingRank!) + baseScore * 0.5
        : baseScore;

      return { ...movie, trendingScore: score, coldStart };
    })
    .sort((left, right) => right.trendingScore - left.trendingScore || left.id.localeCompare(right.id));
}

export function chooseDailyHero<T extends TrendingScoreInput>(ranked: T[], now = new Date()) {
  const top = ranked.slice(0, 12);
  const cutoff90 = new Date(now.getTime() - 90 * 86_400_000);
  const cutoff365 = new Date(now.getTime() - 365 * 86_400_000);
  const preferred = top.filter((movie) => movie.releaseDate && movie.releaseDate >= cutoff90);
  const secondary = top.filter((movie) => movie.releaseDate && movie.releaseDate >= cutoff365);
  const pool = preferred.length ? preferred : secondary.length ? secondary : top;
  if (!pool.length) return null;
  const utcDay = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86_400_000);
  return pool[utcDay % pool.length];
}
