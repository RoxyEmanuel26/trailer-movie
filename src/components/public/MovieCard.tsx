import Link from 'next/link';
import Image from 'next/image';
import { Clock, Play, Star } from 'lucide-react';
import { moviePath } from '@/lib/public-routes';
import { extractYouTubeId } from '@/lib/utils/youtube';

interface MovieCardProps {
  movie: {
    id: string;
    tmdbId?: number | null;
    title: string;
    slug: string;
    posterUrl: string | null;
    releaseDate: Date | null;
    runtimeMinutes?: number | null;
    mpaaRating?: string | null;
    rating?: number | null;
    voteAverage?: number | null;
    youtubeTrailerId?: string | null;
    trailers?: Array<{ sourceId: string }>;
  };
  className?: string;
  priority?: boolean;
  badge?: string | null;
  headingLevel?: 'h2' | 'h3';
}

export function MovieCard({
  movie,
  className = '',
  priority = false,
  badge = null,
  headingLevel = 'h3',
}: MovieCardProps) {
  const HeadingTag = headingLevel;
  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
  const displayRating = movie.voteAverage
    ? movie.voteAverage.toFixed(1)
    : movie.rating
      ? (movie.rating / 10).toFixed(1)
      : null;
  const posterAlt = `${movie.title}${year ? ` (${year})` : ''} official movie poster`;
  const trailerSourceId = extractYouTubeId(
    movie.youtubeTrailerId || movie.trailers?.[0]?.sourceId || '',
  );
  const quickTrailerPayload = trailerSourceId
    ? JSON.stringify({
        videoId: trailerSourceId,
        movie: {
          id: movie.id,
          tmdbId: movie.tmdbId ?? null,
          title: movie.title,
          slug: movie.slug,
          posterUrl: movie.posterUrl,
          releaseYear: year,
          runtimeMinutes: movie.runtimeMinutes ?? null,
          voteAverage: movie.voteAverage ?? null,
        },
      })
    : null;

  return (
    <div className={`group relative flex min-w-0 flex-col gap-2 sm:gap-2.5 ${className}`}>
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl bg-muted shadow-[0_1rem_2.25rem_-1.35rem_rgba(0,0,0,.7)] ring-1 ring-black/8 transition duration-300 group-active:scale-[0.98] [@media(hover:hover)]:group-hover:-translate-y-1 [@media(hover:hover)]:group-hover:shadow-[0_1.5rem_3rem_-1.2rem_rgba(0,0,0,.82)] dark:ring-white/10">
        <Link
          href={moviePath(movie.slug)}
          prefetch={false}
          aria-label={`${movie.title}${year ? ` (${year})` : ''} — official trailer, cast and streaming guide`}
          className="absolute inset-0 z-0 block"
        >
          {movie.posterUrl ? (
            <Image
              src={movie.posterUrl}
              alt={posterAlt}
              fill
              sizes="(max-width: 640px) 44vw, (max-width: 768px) 31vw, (max-width: 1024px) 23vw, (max-width: 1280px) 15vw, 220px"
              className="object-cover transition duration-500 [@media(hover:hover)]:group-hover:scale-[1.045] [@media(hover:hover)]:group-hover:brightness-[.75]"
              preload={priority}
              fetchPriority={priority ? 'high' : undefined}
            />
          ) : (
            <div className="flex h-full items-center justify-center bg-muted px-3 text-center text-xs font-medium text-muted-foreground">
              Artwork unavailable
            </div>
          )}

          {/* Subtle top & bottom gradient scrim so badges and trailer button remain legible on bright posters */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.34)_0%,transparent_28%,transparent_64%,rgba(0,0,0,0.58)_100%)]" />

          {/* Hover Play Affordance */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center opacity-0 transition-opacity duration-300 [@media(hover:hover)]:group-hover:opacity-100">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-xl transition-transform duration-300">
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            </div>
          </div>
        </Link>

        {/* Optional Left Badge (e.g. #1 rank or upcoming countdown) */}
        {badge ? (
          <div className="pointer-events-none absolute left-2 top-2 z-10 max-w-[calc(100%-4.75rem)] truncate rounded-lg bg-primary/95 px-2 py-0.5 text-[11px] font-bold tracking-tight text-primary-foreground shadow-sm backdrop-blur-md sm:left-2.5 sm:top-2.5 sm:py-1">
            {badge}
          </div>
        ) : null}

        {/* Rating Badge */}
        {displayRating ? (
          <div className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1 rounded-lg bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-md sm:right-2.5 sm:top-2.5 sm:px-2 sm:py-1 sm:text-xs">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            {displayRating}
          </div>
        ) : null}

        {/* Instant Quick Trailer Preview Button (zero-JS HTML button handled by 1 delegated listener in QuickTrailerModalProvider) */}
        {quickTrailerPayload ? (
          <button
            type="button"
            data-quick-trailer={quickTrailerPayload}
            aria-label={`Quick preview official trailer for ${movie.title}`}
            title="Quick preview official trailer"
            className="absolute bottom-2.5 right-2.5 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white shadow-lg ring-1 ring-white/25 backdrop-blur-md transition duration-200 hover:scale-110 hover:bg-primary hover:ring-primary [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100"
          >
            <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <Link
        href={moviePath(movie.slug)}
        prefetch={false}
        className="flex min-w-0 flex-col gap-0.5 px-0.5"
      >
        <HeadingTag className="line-clamp-2 text-[0.86rem] font-semibold leading-snug tracking-[-0.02em] transition-colors sm:text-[0.94rem] sm:leading-tight [@media(hover:hover)]:group-hover:text-primary">
          {movie.title}
        </HeadingTag>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground sm:text-xs">
          {year ? <span className="tabular-nums">{year}</span> : null}
          {year && movie.runtimeMinutes ? <span aria-hidden="true">·</span> : null}
          {movie.runtimeMinutes ? (
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span className="tabular-nums">{movie.runtimeMinutes}m</span>
            </div>
          ) : null}
        </div>
      </Link>
    </div>
  );
}

export function MovieCardSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <div className="aspect-[2/3] w-full animate-pulse rounded-2xl bg-muted" />
      <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
      <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
    </div>
  );
}
