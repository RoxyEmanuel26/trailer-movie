'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ArrowRight, Clock, ExternalLink, Play, ShieldCheck, Star, X } from 'lucide-react';
import { extractYouTubeId } from '@/lib/utils/youtube';
import { moviePath } from '@/lib/public-routes';
import { sendAnalyticsEvent } from '@/lib/analytics/client';
import { WatchlistButton } from './WatchlistButton';

interface QuickTrailerButtonProps {
  movie: {
    id: string;
    tmdbId?: number | null;
    title: string;
    slug: string;
    posterUrl: string | null;
    releaseYear: number | null;
    runtimeMinutes?: number | null;
    voteAverage?: number | null;
  };
  youtubeTrailerId: string;
}

export function QuickTrailerButton({ movie, youtubeTrailerId }: QuickTrailerButtonProps) {
  const safeVideoId = extractYouTubeId(youtubeTrailerId);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!safeVideoId) return null;

  const handleOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen(true);
    void sendAnalyticsEvent({
      eventName: 'trailer_play',
      entityId: movie.id,
      metadata: { trailerId: safeVideoId, surface: 'quick_preview_modal' },
    });
  };

  const youtubeWatchUrl = `https://www.youtube.com/watch?v=${safeVideoId}`;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label={`Quick preview official trailer for ${movie.title}`}
        title="Quick preview official trailer"
        className="absolute bottom-2.5 right-2.5 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/80 text-white shadow-lg ring-1 ring-white/25 backdrop-blur-md transition duration-200 hover:scale-110 hover:bg-primary hover:ring-primary sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
      >
        <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label={`${movie.title} official trailer preview`}
              onClick={() => setOpen(false)}
            >
              <div
                className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#0f100e] text-white shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f48a6f]">
                      <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
                      <span>Official Trailer Preview · YouTube</span>
                    </div>
                    <h2 className="mt-0.5 truncate text-base font-semibold text-white sm:text-lg">
                      {movie.title}
                      {movie.releaseYear ? (
                        <span className="ml-1.5 font-normal text-white/60">({movie.releaseYear})</span>
                      ) : null}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close trailer preview"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/80 transition hover:bg-white/15 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* YouTube Embed */}
                <div className="relative aspect-video w-full bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${safeVideoId}?autoplay=1&rel=0&modestbranding=1`}
                    title={`${movie.title} official YouTube trailer`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>

                {/* Footer meta & Anti-DMCA notice + CTA */}
                <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-white/70">
                    {movie.voteAverage ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-white">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {movie.voteAverage.toFixed(1)}
                      </span>
                    ) : null}
                    {movie.runtimeMinutes ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {movie.runtimeMinutes}m
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 text-white/60">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                      Promotional trailer only (not full movie)
                    </span>
                    <a
                      href={youtubeWatchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-white/80 hover:text-white hover:underline"
                    >
                      YouTube
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <WatchlistButton
                      variant="compact"
                      movie={{
                        id: movie.id,
                        tmdbId: movie.tmdbId ?? null,
                        slug: movie.slug,
                        title: movie.title,
                        posterUrl: movie.posterUrl,
                        releaseYear: movie.releaseYear,
                        runtimeMinutes: movie.runtimeMinutes ?? null,
                        voteAverage: movie.voteAverage ?? null,
                      }}
                    />
                    <Link
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      onClick={() => setOpen(false)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 sm:text-sm"
                    >
                      <span>Full Cast &amp; Streaming Guide</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
