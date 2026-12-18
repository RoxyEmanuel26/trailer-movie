'use client';

import * as React from 'react';
import { Play } from 'lucide-react';
import { extractYouTubeId } from '@/lib/utils/youtube';
import { cn } from '@/lib/utils';
import {
  useQuickTrailerModal,
  type QuickTrailerMovieItem,
} from './QuickTrailerModalProvider';

interface QuickTrailerButtonProps {
  movie: QuickTrailerMovieItem;
  youtubeTrailerId: string;
  className?: string;
}

export function QuickTrailerButton({
  movie,
  youtubeTrailerId,
  className,
}: QuickTrailerButtonProps) {
  const safeVideoId = extractYouTubeId(youtubeTrailerId);
  const { openQuickTrailer } = useQuickTrailerModal();

  if (!safeVideoId) return null;

  const handleOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    openQuickTrailer({
      movie,
      videoId: safeVideoId,
      triggerEl: event.currentTarget,
    });
  };

  return (
    <button
      type="button"
      onClick={handleOpen}
      aria-label={`Quick preview official trailer for ${movie.title}`}
      title="Quick preview official trailer"
      className={cn(
        'absolute bottom-2.5 right-2.5 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white shadow-lg ring-1 ring-white/25 backdrop-blur-md transition duration-200 hover:scale-110 hover:bg-primary hover:ring-primary [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100',
        className,
      )}
    >
      <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
    </button>
  );
}
