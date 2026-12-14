'use client';

import * as React from 'react';
import { Play } from 'lucide-react';
import { YouTubePlayer } from '@/components/public/YouTubePlayer';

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
  const active = trailers.find((t) => t.sourceId === selectedId) || trailers[0];

  if (!active) return null;

  const panelId = `trailer-player-panel-${movieId}`;
  const activeTabId = `trailer-tab-${active.id || active.sourceId}`;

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
        <div
          className="mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:px-0"
          role="tablist"
          aria-label="Official trailers and clips"
        >
          {trailers.map((item, idx) => {
            const isSelected = item.sourceId === active.sourceId;
            const tabId = `trailer-tab-${item.id || item.sourceId}`;
            const typeLabel = VIDEO_TYPE_LABEL[item.videoType] || 'Video';
            const cleanTitle = item.title?.trim() || `${typeLabel} ${idx + 1}`;
            return (
              <button
                key={item.id || item.sourceId}
                id={tabId}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={panelId}
                onClick={() => setSelectedId(item.sourceId)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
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
                <span className="max-w-[14rem] truncate">
                  <span className="mr-1.5 font-semibold uppercase tracking-[0.08em] text-[#f48a6f]">
                    {typeLabel}
                  </span>
                  <span className="font-medium">{cleanTitle}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
