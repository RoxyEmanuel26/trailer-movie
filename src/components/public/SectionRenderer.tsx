import React from 'react';
import Link from 'next/link';
import { ChevronRight, Flame } from 'lucide-react';
import { MovieCard } from './MovieCard';

interface SectionRendererProps {
  section: {
    id: string;
    title: string;
    type:
      | 'AUTO_RECENT'
      | 'AUTO_UPCOMING'
      | 'AUTO_TRENDING'
      | 'MANUAL_COLLECTION'
      | 'GENRE_BASED'
      | 'AD_SLOT';
    collectionId?: string | null;
    genreId?: string | null;
    collection?: { id: string; title: string; slug: string } | null;
    genre?: { id: string; name: string; slug: string } | null;
    movies: any[];
    viewAllLink?: string | null;
  };
}

export function SectionRenderer({ section }: SectionRendererProps) {
  if (section.type === 'AD_SLOT') {
    return (
      <section className="mx-auto w-full max-w-[90rem] px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex h-28 w-full items-center justify-center rounded-2xl border border-dashed bg-muted/40">
          <span className="text-xs uppercase tracking-widest text-muted-foreground">
            {section.title}
          </span>
        </div>
      </section>
    );
  }

  const { movies, viewAllLink } = section;

  if (movies.length === 0) return null;

  const subtitleByType: Record<SectionRendererProps['section']['type'], string> = {
    AUTO_TRENDING: 'Live daily chart with official trailers & streaming availability',
    AUTO_RECENT: 'Recent theatrical & licensed streaming releases',
    AUTO_UPCOMING: 'Most anticipated upcoming theatrical previews',
    GENRE_BASED: 'Curated picks from this genre',
    MANUAL_COLLECTION: 'Handpicked franchise & editorial slate',
    AD_SLOT: 'Featured',
  };

  return (
    <section className="mx-auto w-full max-w-[90rem] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
      <div className="mb-4 flex items-center justify-between gap-2.5 sm:mb-6 sm:items-end sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {section.type === 'AUTO_TRENDING' ? (
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            ) : null}
            <h2 className="text-[1.15rem] font-semibold leading-tight tracking-[-0.03em] sm:text-2xl lg:text-[1.75rem]">
              {section.title}
            </h2>
          </div>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            {subtitleByType[section.type] || 'Curated from the MovieFlix catalog'}
          </p>
        </div>

        {viewAllLink ? (
          <Link
            href={viewAllLink}
            prefetch={false}
            className="inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-full border border-border/80 bg-card/70 px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:gap-1 sm:px-3.5 sm:py-1.5 sm:text-sm"
          >
            <span>View all</span>
            <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {/* Horizontal snap-scroll rail on Phone (< 640px), balanced symmetric grid on Tablet (3x2 for 6 items, 4xN for 8+) & 6-col on PC */}
      <div
        className={`-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 ${
          movies.length > 6 ? 'md:grid-cols-4 ' : ''
        }lg:grid-cols-6`}
      >
        {movies.map((movie, index) => (
          <MovieCard
            key={movie.id}
            movie={movie}
            className="w-[43vw] max-w-[10.75rem] shrink-0 snap-start sm:w-auto sm:max-w-none"
            badge={
              section.type === 'AUTO_TRENDING'
                ? `#${typeof movie.tmdbTrendingRank === 'number' && movie.tmdbTrendingRank > 0 ? movie.tmdbTrendingRank : index + 1}`
                : null
            }
          />
        ))}
      </div>
    </section>
  );
}
