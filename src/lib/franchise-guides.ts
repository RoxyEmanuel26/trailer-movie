import type { MovieFaqItem } from './movie-aeo';
import { truncateTitleWordBoundary } from './seo-metadata';

export interface FranchiseMovieSummary {
  id: string;
  title: string;
  slug: string;
  posterUrl: string | null;
  releaseDate: Date | string | null;
  runtimeMinutes: number | null;
  voteAverage: number | null;
  mpaaRating: string | null;
}

export function cleanFranchiseName(rawTitle: string): string {
  const trimmed = rawTitle.replace(/\s+/g, ' ').trim();
  const stripped = trimmed.replace(/\s+(?:movie\s+)?collection$/i, '').trim();
  return stripped || trimmed;
}

export function formatMarathonRuntime(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

export interface FranchiseWatchGuide {
  franchiseName: string;
  metaTitle: string;
  heading: string;
  metaDescription: string;
  intro: string;
  quickAnswer: string;
  chronologicalMovies: FranchiseMovieSummary[];
  totalRuntimeMinutes: number;
  marathonLabel: string | null;
  yearRange: string | null;
  firstMovie: FranchiseMovieSummary | null;
  latestMovie: FranchiseMovieSummary | null;
  upcomingMovie: FranchiseMovieSummary | null;
  highestRatedMovie: FranchiseMovieSummary | null;
  faqs: MovieFaqItem[];
  indexable: boolean;
}

export function buildFranchiseWatchGuide(input: {
  title: string;
  description?: string | null;
  movies: FranchiseMovieSummary[];
  totalMovies: number;
  page?: number;
}): FranchiseWatchGuide {
  const franchiseName = cleanFranchiseName(input.title);
  const count = Math.max(input.totalMovies, input.movies.length);
  const nowMs = Date.now();

  const chronologicallySorted = [...input.movies].sort((a, b) => {
    const aTime = a.releaseDate ? new Date(a.releaseDate).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.releaseDate ? new Date(b.releaseDate).getTime() : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;
    return a.title.localeCompare(b.title);
  });

  const dated = chronologicallySorted.filter((m) => m.releaseDate && Number.isFinite(new Date(m.releaseDate).getTime()));
  const releasedDated = dated.filter((m) => new Date(m.releaseDate!).getTime() <= nowMs);
  const upcomingDated = dated.filter((m) => new Date(m.releaseDate!).getTime() > nowMs);
  const firstMovie = dated[0] ?? chronologicallySorted[0] ?? null;
  const latestMovie =
    releasedDated.length > 0
      ? releasedDated[releasedDated.length - 1]
      : dated.length > 0
        ? dated[dated.length - 1]
        : chronologicallySorted[chronologicallySorted.length - 1] ?? null;
  const upcomingMovie = upcomingDated[0] ?? null;
  const firstYear = firstMovie?.releaseDate ? new Date(firstMovie.releaseDate).getUTCFullYear() : null;
  const latestYear = (dated.length > 0 ? dated[dated.length - 1] : latestMovie)?.releaseDate
    ? new Date((dated.length > 0 ? dated[dated.length - 1] : latestMovie)!.releaseDate!).getUTCFullYear()
    : null;
  const yearRange =
    firstYear && latestYear
      ? firstYear === latestYear
        ? String(firstYear)
        : `${firstYear}–${latestYear}`
      : null;

  const totalRuntimeMinutes = chronologicallySorted.reduce(
    (sum, movie) => sum + (typeof movie.runtimeMinutes === 'number' && movie.runtimeMinutes > 0 ? movie.runtimeMinutes : 0),
    0,
  );
  const marathonLabel = totalRuntimeMinutes > 0 ? formatMarathonRuntime(totalRuntimeMinutes) : null;

  const ratedMovies = chronologicallySorted.filter((m) => typeof m.voteAverage === 'number' && m.voteAverage > 0);
  const highestRatedMovie = ratedMovies.length > 0
    ? [...ratedMovies].sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0))[0]
    : null;
  const avgScore =
    ratedMovies.length > 0
      ? (
          ratedMovies.reduce((sum, movie) => sum + (movie.voteAverage || 0), 0) /
          ratedMovies.length
        ).toFixed(1)
      : null;

  const currentYear = new Date().getUTCFullYear();
  const titleCountDated = `All ${count} ${franchiseName} Movies in Order (${currentYear})`;
  const titleCount = `All ${count} ${franchiseName} Movies in Order`;
  const titleBase = `${franchiseName} Movies in Order`;
  const metaTitle =
    titleCountDated.length <= 48
      ? titleCountDated
      : titleCount.length <= 48
        ? titleCount
        : titleBase.length <= 48
          ? titleBase
          : `${truncateTitleWordBoundary(franchiseName, 34)} Watch Order`;
  const heading = `${franchiseName} Movies in Order`;

  const runtimeBit = marathonLabel ? ` Total marathon: ${marathonLabel}.` : '';
  const firstBit = firstMovie && firstYear ? ` Start with ${firstMovie.title} (${firstYear})` : '';
  const latestBit =
    latestMovie && latestYear && latestMovie.id !== firstMovie?.id
      ? ` and finish with ${latestMovie.title} (${new Date(latestMovie.releaseDate!).getUTCFullYear()}).`
      : firstBit
        ? '.'
        : '';

  const startEndCompact =
    firstMovie && latestMovie && firstMovie.id !== latestMovie.id && (firstMovie.title.length + latestMovie.title.length) <= 44
      ? `: ${firstMovie.title} to ${latestMovie.title}`
      : '';

  const metaDescription =
    `Complete order for all ${count} ${franchiseName} movies${yearRange ? ` (${yearRange})` : ''}${startEndCompact}.${runtimeBit} Official trailers, ratings & streaming guides.`;

  const intro = input.description?.trim()
    ? input.description.trim()
    : `Follow the complete chronological release order for all ${count} ${franchiseName} films${yearRange ? ` spanning ${yearRange}` : ''}.${runtimeBit} Open any entry below to preview its official trailer, check cast credits, and compare licensed regional streaming platforms.`;

  const quickAnswer =
    `The ${franchiseName} series spans ${count} movies${yearRange ? ` (${yearRange})` : ''}${marathonLabel ? `, running ${marathonLabel} total` : ''}${avgScore ? ` with a ${avgScore}/10 series average` : ''}.` +
    `${firstBit}${latestBit}` +
    `${highestRatedMovie && highestRatedMovie.voteAverage ? ` Highest-rated entry: ${highestRatedMovie.title} (${highestRatedMovie.voteAverage.toFixed(1)}/10).` : ''}`;

  const faqs: MovieFaqItem[] = [];
  if (chronologicallySorted.length > 0) {
    const orderList = chronologicallySorted
      .slice(0, 12)
      .map((m, idx) => {
        const y = m.releaseDate ? new Date(m.releaseDate).getUTCFullYear() : null;
        return `${idx + 1}. ${m.title}${y ? ` (${y})` : ''}`;
      })
      .join(', ');
    faqs.push({
      question: `What is the chronological release order for ${franchiseName} movies?`,
      answer: `The ${count} ${franchiseName} movies follow this release order starting from the first installment: ${orderList}${chronologicallySorted.length > 12 ? `, plus ${chronologicallySorted.length - 12} more entries listed above` : ''}.`,
    });
  }

  if (marathonLabel) {
    faqs.push({
      question: `What is the total runtime of the ${franchiseName} film series?`,
      answer: `The combined runtime across all ${count} listed ${franchiseName} films is approximately ${marathonLabel} (${totalRuntimeMinutes.toLocaleString('en-US')} minutes total) based on verified runtimes.`,
    });
  }

  if (highestRatedMovie && highestRatedMovie.voteAverage) {
    const y = highestRatedMovie.releaseDate ? new Date(highestRatedMovie.releaseDate).getUTCFullYear() : null;
    faqs.push({
      question: `Which ${franchiseName} movie is the highest rated?`,
      answer: `Based on audience ratings, ${highestRatedMovie.title}${y ? ` (${y})` : ''} leads the series with a ${highestRatedMovie.voteAverage.toFixed(1)}/10 score${avgScore ? ` against a ${avgScore}/10 franchise average` : ''}.`,
    });
  }

  if (upcomingMovie && upcomingMovie.releaseDate) {
    const dateStr = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(upcomingMovie.releaseDate));
    faqs.push({
      question: `Is there a new upcoming ${franchiseName} movie?`,
      answer: `Yes. ${upcomingMovie.title} is currently scheduled for release on ${dateStr}. Open its movie page to preview the official trailer and track regional release updates.`,
    });
  } else if (latestMovie) {
    const y = latestMovie.releaseDate ? new Date(latestMovie.releaseDate).getUTCFullYear() : null;
    faqs.push({
      question: `What is the latest ${franchiseName} movie?`,
      answer: `The most recent entry in this series is ${latestMovie.title}${y ? ` (${y})` : ''}. Open its page to preview the official trailer and check licensed regional streaming availability.`,
    });
  }

  return {
    franchiseName,
    metaTitle,
    heading,
    metaDescription,
    intro,
    quickAnswer,
    chronologicalMovies: chronologicallySorted,
    totalRuntimeMinutes,
    marathonLabel,
    yearRange,
    firstMovie,
    latestMovie,
    upcomingMovie,
    highestRatedMovie,
    faqs,
    indexable: count >= 2,
  };
}
