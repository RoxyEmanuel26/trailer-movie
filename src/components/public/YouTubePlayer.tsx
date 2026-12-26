'use client';

import * as React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import { ExternalLink, Play } from 'lucide-react';
import { sendAnalyticsEvent } from '@/lib/analytics/client';
import { extractYouTubeId } from '@/lib/utils/youtube';

interface YouTubePlayerProps {
  videoId: string;
  movieId?: string;
  movieTitle?: string;
  backdropUrl?: string | null;
  autoplay?: boolean;
  compact?: boolean;
  className?: string;
  onReady?: () => void;
  onPlay?: () => void;
  onEnd?: () => void;
}

export function YouTubePlayer({
  videoId,
  movieId,
  movieTitle,
  backdropUrl,
  compact = false,
  className,
}: YouTubePlayerProps) {
  const [isReady, setIsReady] = React.useState(false);
  const [hasStarted, setHasStarted] = React.useState(false);
  const [fallbackToHq, setFallbackToHq] = React.useState(false);

  const safeVideoId = extractYouTubeId(videoId);
  React.useEffect(() => {
    setFallbackToHq(false);
  }, [safeVideoId, backdropUrl]);
  if (!safeVideoId) return null;

  const previewSrc =
    backdropUrl ||
    (fallbackToHq
      ? `https://i.ytimg.com/vi/${safeVideoId}/hqdefault.jpg`
      : `https://i.ytimg.com/vi/${safeVideoId}/maxresdefault.jpg`);
  const cleanTitle = movieTitle?.trim();
  const previewAlt = cleanTitle ? `${cleanTitle} official YouTube trailer preview` : 'Official movie trailer preview';
  const playLabel = cleanTitle ? `Play ${cleanTitle} official YouTube trailer preview` : 'Play official YouTube trailer preview';
  const iframeTitle = cleanTitle ? `${cleanTitle} official YouTube trailer` : 'Official YouTube movie trailer';
  const youtubeWatchUrl = `https://www.youtube.com/watch?v=${safeVideoId}`;

  const startPlayback = () => {
    setHasStarted(true);
    if (movieId) {
      void sendAnalyticsEvent({
        eventName: 'trailer_play',
        entityId: movieId,
        metadata: { trailerId: safeVideoId },
      });
    }
  };

  return (
    <div className="w-full">
      <div className={cn("relative w-full aspect-video rounded-xl overflow-hidden bg-muted", className)}>
        {!hasStarted ? (
          <button type="button" onClick={startPlayback} className="group absolute inset-0 w-full cursor-pointer overflow-hidden text-white" aria-label={playLabel}>
            <Image
              src={previewSrc}
              alt={previewAlt}
              fill
              preload={!compact}
              fetchPriority={!compact ? 'high' : undefined}
              sizes={compact ? '(max-width: 640px) 100vw, 380px' : '(max-width: 1280px) 100vw, 1280px'}
              className="object-cover"
              onError={() => {
                if (!backdropUrl && !fallbackToHq) setFallbackToHq(true);
              }}
            />
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/45 transition group-hover:via-black/15" />

            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-white backdrop-blur-md sm:left-4 sm:top-4 sm:px-3 sm:py-1 sm:text-[11px] sm:tracking-[0.14em]">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
              <span>Official Trailer Preview · YouTube</span>
            </span>

            {compact ? (
              <span className="absolute left-1/2 top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary shadow-2xl transition group-hover:scale-105">
                <Play className="ml-0.5 h-6 w-6 fill-current" />
              </span>
            ) : (
              <span className="absolute left-1/2 top-1/2 flex w-full -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 px-4 text-center sm:gap-2.5">
                <span className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-white shadow-2xl ring-4 ring-black/35 transition group-hover:scale-105 sm:gap-2.5 sm:px-6 sm:py-3.5 sm:text-base">
                  <Play className="h-4 w-4 fill-current sm:h-5 sm:w-5" aria-hidden="true" />
                  <span>Play Official Trailer</span>
                </span>
                <span className="hidden rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium text-white/85 backdrop-blur-sm sm:inline-block">
                  Embedded via YouTube · Promotional trailer only (not full movie)
                </span>
              </span>
            )}
          </button>
        ) : (
          <>
            {!isReady ? <Skeleton className="absolute inset-0 h-full w-full rounded-none" /> : null}
            <iframe
              src={`https://www.youtube.com/embed/${safeVideoId}?autoplay=1&modestbranding=1&rel=0`}
              className={cn('absolute inset-0 h-full w-full border-0 transition-opacity duration-300', isReady ? 'opacity-100' : 'opacity-0')}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              title={iframeTitle}
              onLoad={() => setIsReady(true)}
            />
          </>
        )}
      </div>

      {!compact ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-4 text-[11px] text-white/60 sm:px-1">
          <span>Source: Official YouTube Trailer Embed (promotional preview only)</span>
          <a
            href={youtubeWatchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-white/75 transition hover:text-white hover:underline"
          >
            <span>Open trailer on YouTube</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </div>
  );
}
