'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, Film, Play } from 'lucide-react';
import { YouTubePlayer } from '@/components/public/YouTubePlayer';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';

export interface TrailerGalleryItem {
  id: string;
  sourceId: string;
  title: string;
  videoType: string;
  isPrimary: boolean;
}

interface TrailerGalleryPlayerProps {
  movieId: string;
  movieTitle: string;
  backdropUrl?: string | null;
  trailers: TrailerGalleryItem[];
  className?: string;
}

const VIDEO_TYPE_LABEL: Record<string, string> = {
  TRAILER: 'Trailer',
  TEASER: 'Teaser',
  FEATURETTE: 'Featurette',
  CLIP: 'Clip',
  BEHIND_THE_SCENES: 'Behind the Scenes',
  BLOOPERS: 'Bloopers',
};

export function TrailerGalleryPlayer({
  movieId,
  movieTitle,
  backdropUrl,
  trailers,
  className,
}: TrailerGalleryPlayerProps) {
  const [selectedId, setSelectedId] = React.useState(trailers[0]?.sourceId || '');
  const railRef = React.useRef<HTMLDivElement | null>(null);
  const tabRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const activeIndex = Math.max(
    0,
    trailers.findIndex((t) => t.sourceId === selectedId)
  );
  const active = trailers[activeIndex] || trailers[0];

  const selectTrailer = React.useCallback((sourceId: string) => {
    setSelectedId(sourceId);
    const btn = tabRefs.current.get(sourceId);
    const rail = railRef.current;
    if (btn && rail) {
      const targetLeft = btn.offsetLeft - Math.max(48, Math.round((rail.clientWidth - btn.offsetWidth) / 2));
      rail.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    } else if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, []);

  if (!active) return null;

  const panelId = `trailer-player-panel-${movieId}`;
  const activeTabId = `trailer-tab-${active.id || active.sourceId}`;

  const goPrev = () => {
    const prevIdx = (activeIndex - 1 + trailers.length) % trailers.length;
    const prev = trailers[prevIdx];
    if (prev) selectTrailer(prev.sourceId);
  };

  const goNext = () => {
    const nextIdx = (activeIndex + 1) % trailers.length;
    const next = trailers[nextIdx];
    if (next) selectTrailer(next.sourceId);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goPrev();
    }
  };

  return (
    <div className="w-full">
      <div
        id={panelId}
        role={trailers.length > 1 ? 'tabpanel' : undefined}
        aria-labelledby={trailers.length > 1 ? activeTabId : undefined}
      >
        <YouTubePlayer
          key={active.sourceId}
          videoId={active.sourceId}
          movieId={movieId}
          movieTitle={`${movieTitle}${active.title && !active.title.toLowerCase().includes(movieTitle.toLowerCase()) ? ` — ${active.title}` : ''}`}
          backdropUrl={active.isPrimary ? backdropUrl : null}
          className={className}
        />
      </div>

      {trailers.length > 1 ? (
        <div className="mt-3">
          {/* Compact Video Selector Bar: count + Prev/Next controls across Phone, Tablet & PC */}
          <div className="mb-2 flex items-center justify-between gap-2 px-4 sm:px-0">
            <div className="flex items-center gap-2 text-xs text-white/75">
              <Film className="h-3.5 w-3.5 text-[#f48a6f]" aria-hidden="true" />
              <span className="font-semibold text-white/90">Official Trailers &amp; Clips</span>
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white/80">
                {activeIndex + 1} / {trailers.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous trailer"
                title="Previous trailer"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white/85 transition hover:border-[#f48a6f]/60 hover:bg-white/12 hover:text-white active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next trailer"
                title="Next trailer"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white/85 transition hover:border-[#f48a6f]/60 hover:bg-white/12 hover:text-white active:scale-95"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Trailer Tabs with PC arrow buttons, mouse wheel & drag-to-scroll */}
          <HorizontalScrollRail
            scrollRef={railRef}
            tone="dark"
            role="tablist"
            ariaLabel="Official trailers and clips"
            wheelToHorizontal
            trackClassName="gap-2 snap-x px-4 pb-1 sm:px-0"
          >
            {trailers.map((item, idx) => {
              const isSelected = item.sourceId === active.sourceId;
              const tabId = `trailer-tab-${item.id || item.sourceId}`;
              const typeLabel = VIDEO_TYPE_LABEL[item.videoType] || 'Video';
              const cleanTitle = item.title?.trim() || `${typeLabel} ${idx + 1}`;
              return (
                <button
                  key={item.id || item.sourceId}
                  ref={(el) => {
                    if (el) tabRefs.current.set(item.sourceId, el);
                    else tabRefs.current.delete(item.sourceId);
                  }}
                  id={tabId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={panelId}
                  onClick={() => selectTrailer(item.sourceId)}
                  onKeyDown={handleTabKeyDown}
                  className={`inline-flex min-h-11 shrink-0 snap-start cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                    isSelected
                      ? 'border-[#f48a6f] bg-primary/20 text-white shadow-sm'
                      : 'border-white/12 bg-white/[0.04] text-white/75 hover:border-white/25 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                      isSelected ? 'bg-primary text-white' : 'bg-white/10 text-white/80'
                    }`}
                  >
                    <Play className="ml-0.5 h-3 w-3 fill-current" aria-hidden="true" />
                  </span>
                  <span className="max-w-[13.5rem] truncate sm:max-w-[16rem]">
                    <span className="mr-1.5 font-semibold uppercase tracking-[0.08em] text-[#f48a6f]">
                      {typeLabel}
                    </span>
                    <span className="font-medium">{cleanTitle}</span>
                  </span>
                </button>
              );
            })}
          </HorizontalScrollRail>
        </div>
      ) : null}
    </div>
  );
}
