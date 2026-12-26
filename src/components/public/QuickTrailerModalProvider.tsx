'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ArrowRight, Clock, ExternalLink, ShieldCheck, Star, X } from 'lucide-react';
import { moviePath } from '@/lib/public-routes';
import { sendAnalyticsEvent } from '@/lib/analytics/client';
import { WatchlistButton } from './WatchlistButton';

export interface QuickTrailerMovieItem {
  id: string;
  tmdbId?: number | null;
  title: string;
  slug: string;
  posterUrl: string | null;
  releaseYear: number | null;
  runtimeMinutes?: number | null;
  voteAverage?: number | null;
}

interface QuickTrailerModalPayload {
  movie: QuickTrailerMovieItem;
  videoId: string;
  triggerEl?: HTMLElement | null;
}

interface QuickTrailerModalContextValue {
  openQuickTrailer: (payload: QuickTrailerModalPayload) => void;
  closeQuickTrailer: () => void;
}

const QuickTrailerModalContext = React.createContext<QuickTrailerModalContextValue>({
  openQuickTrailer: () => {},
  closeQuickTrailer: () => {},
});

export function useQuickTrailerModal() {
  return React.useContext(QuickTrailerModalContext);
}

export function QuickTrailerModalProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = React.useState<QuickTrailerModalPayload | null>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = React.useRef<HTMLElement | null>(null);

  const openQuickTrailer = React.useCallback((payload: QuickTrailerModalPayload) => {
    lastTriggerRef.current = payload.triggerEl ?? (document.activeElement as HTMLElement | null);
    setActive(payload);
    void sendAnalyticsEvent({
      eventName: 'trailer_play',
      entityId: payload.movie.id,
      metadata: { trailerId: payload.videoId, surface: 'quick_preview_modal' },
    });
  }, []);

  const closeQuickTrailer = React.useCallback(() => {
    setActive(null);
    const trigger = lastTriggerRef.current;
    lastTriggerRef.current = null;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => {
        try {
          trigger.focus();
        } catch {}
      });
    }
  }, []);

  // Single delegated click listener for pure-SSR MovieCard quick-trailer buttons
  // (avoids hydrating 24-48 client islands per catalog page, cutting INP & RSC payload).
  React.useEffect(() => {
    const onDelegatedClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest?.('button[data-quick-trailer]') as HTMLButtonElement | null;
      if (!button) return;
      const raw = button.getAttribute('data-quick-trailer');
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as { movie?: QuickTrailerMovieItem; videoId?: string };
        if (!parsed?.movie?.id || !parsed?.videoId) return;
        event.preventDefault();
        event.stopPropagation();
        openQuickTrailer({
          movie: parsed.movie,
          videoId: parsed.videoId,
          triggerEl: button,
        });
      } catch {
        // Ignore malformed payloads
      }
    };
    document.addEventListener('click', onDelegatedClick);
    return () => document.removeEventListener('click', onDelegatedClick);
  }, [openQuickTrailer]);

  React.useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeQuickTrailer();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [active, closeQuickTrailer]);

  const contextValue = React.useMemo(
    () => ({ openQuickTrailer, closeQuickTrailer }),
    [openQuickTrailer, closeQuickTrailer],
  );

  return (
    <QuickTrailerModalContext.Provider value={contextValue}>
      {children}
      {active && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/82 p-3 backdrop-blur-sm sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={`${active.movie.title} official trailer preview`}
              onClick={closeQuickTrailer}
            >
              <div
                className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#0f100e] text-white shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f48a6f]">
                      <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
                      <span>Official Trailer Preview · YouTube</span>
                    </div>
                    <h2 className="mt-0.5 truncate text-base font-semibold text-white sm:text-lg">
                      {active.movie.title}
                      {active.movie.releaseYear ? (
                        <span className="ml-1.5 font-normal text-white/60">({active.movie.releaseYear})</span>
                      ) : null}
                    </h2>
                  </div>
                  <button
                    ref={closeButtonRef}
                    type="button"
                    onClick={closeQuickTrailer}
                    aria-label="Close trailer preview"
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white/80 transition hover:bg-white/15 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="relative aspect-video w-full bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${active.videoId}?autoplay=1&rel=0&modestbranding=1`}
                    title={`${active.movie.title} official YouTube trailer`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>

                <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-white/70">
                    {active.movie.voteAverage ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-white">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                        {active.movie.voteAverage.toFixed(1)}
                      </span>
                    ) : null}
                    {active.movie.runtimeMinutes ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {active.movie.runtimeMinutes}m
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 text-white/65">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Promotional trailer only (not full movie)
                    </span>
                    <a
                      href={`https://www.youtube.com/watch?v=${active.videoId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-white/80 hover:text-white hover:underline"
                    >
                      YouTube
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <WatchlistButton
                      variant="compact"
                      movie={{
                        id: active.movie.id,
                        tmdbId: active.movie.tmdbId ?? null,
                        slug: active.movie.slug,
                        title: active.movie.title,
                        posterUrl: active.movie.posterUrl,
                        releaseYear: active.movie.releaseYear,
                        runtimeMinutes: active.movie.runtimeMinutes ?? null,
                        voteAverage: active.movie.voteAverage ?? null,
                      }}
                    />
                    <Link
                      href={moviePath(active.movie.slug)}
                      prefetch={false}
                      onClick={closeQuickTrailer}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 sm:min-h-10 sm:text-sm"
                    >
                      <span>Full Cast &amp; Streaming Guide</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </QuickTrailerModalContext.Provider>
  );
}
