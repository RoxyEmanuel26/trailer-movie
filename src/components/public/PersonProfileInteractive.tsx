'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronDown, ChevronUp, Film, Star } from 'lucide-react';
import { moviePath } from '@/lib/public-routes';
import { QuickTrailerButton } from './QuickTrailerButton';

export function ExpandableBio({ biography }: { biography: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const isLong = biography.trim().length > 320;

  return (
    <div>
      <div className="prose prose-sm max-w-none dark:prose-invert md:prose-base">
        <p
          className={`whitespace-pre-wrap break-words leading-7 sm:leading-8 ${
            !expanded && isLong ? 'line-clamp-5 md:line-clamp-none' : ''
          }`}
        >
          {biography}
        </p>
      </div>
      {isLong ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="mt-2 inline-flex min-h-10 cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline md:hidden"
        >
          {expanded ? (
            <>
              <span>Show less</span>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          ) : (
            <>
              <span>Read full bio</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          )}
        </button>
      ) : null}
    </div>
  );
}

export interface PersonCreditItem {
  id: string;
  title: string;
  slug: string;
  posterUrl: string | null;
  releaseYear: number | null;
  releaseTimestamp: number;
  voteAverage: number | null;
  popularity: number;
  youtubeTrailerId: string | null;
  roles: string[];
  roleCategories: Array<'acting' | 'directing' | 'crew'>;
}

type RoleFilter = 'all' | 'acting' | 'directing' | 'crew';
type SortMode = 'newest' | 'popular' | 'rating';

export function PersonFilmographyGrid({ items }: { items: PersonCreditItem[] }) {
  const [roleFilter, setRoleFilter] = React.useState<RoleFilter>('all');
  const [sortMode, setSortMode] = React.useState<SortMode>(items.length > 8 ? 'popular' : 'newest');

  const categoryCounts = React.useMemo(() => {
    const counts = { acting: 0, directing: 0, crew: 0 };
    for (const item of items) {
      if (item.roleCategories.includes('acting')) counts.acting += 1;
      if (item.roleCategories.includes('directing')) counts.directing += 1;
      if (item.roleCategories.includes('crew')) counts.crew += 1;
    }
    return counts;
  }, [items]);

  const activeCategoryCount =
    (categoryCounts.acting > 0 ? 1 : 0) +
    (categoryCounts.directing > 0 ? 1 : 0) +
    (categoryCounts.crew > 0 ? 1 : 0);

  const visibleItems = React.useMemo(() => {
    const filtered =
      roleFilter === 'all'
        ? items
        : items.filter((item) => item.roleCategories.includes(roleFilter));
    const sorted = [...filtered];
    if (sortMode === 'popular') {
      sorted.sort((a, b) => b.popularity - a.popularity);
    } else if (sortMode === 'rating') {
      sorted.sort((a, b) => (b.voteAverage ?? 0) - (a.voteAverage ?? 0));
    } else {
      sorted.sort((a, b) => b.releaseTimestamp - a.releaseTimestamp);
    }
    return sorted;
  }, [items, roleFilter, sortMode]);

  return (
    <div>
      {items.length > 3 ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          {activeCategoryCount > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter filmography by role">
              {(
                [
                  { id: 'all', label: 'All', count: items.length },
                  ...(categoryCounts.acting > 0
                    ? [{ id: 'acting', label: 'Acting', count: categoryCounts.acting }]
                    : []),
                  ...(categoryCounts.directing > 0
                    ? [{ id: 'directing', label: 'Directing', count: categoryCounts.directing }]
                    : []),
                  ...(categoryCounts.crew > 0
                    ? [{ id: 'crew', label: 'Crew', count: categoryCounts.crew }]
                    : []),
                ] as Array<{ id: RoleFilter; label: string; count: number }>
              ).map((tab) => {
                const active = roleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRoleFilter(tab.id)}
                    className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'bg-card text-foreground hover:border-primary/45 hover:text-primary'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums opacity-75">{tab.count}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <span />
          )}

          <label className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Sort</span>
            <select
              value={sortMode}
              onChange={(event) => setSortMode(event.target.value as SortMode)}
              className="h-10 rounded-xl border bg-background px-3 text-base font-medium text-foreground focus:border-primary focus:outline-none sm:text-xs"
            >
              <option value="newest">Newest First</option>
              <option value="popular">Most Popular</option>
              <option value="rating">Highest Rated</option>
            </select>
          </label>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {visibleItems.map((movie) => (
          <div
            key={movie.id}
            className="group relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-xl border bg-card p-2 transition-all duration-300 hover:border-primary/35 hover:shadow-md"
          >
            <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-muted">
              <Link href={moviePath(movie.slug)} prefetch={false} className="block h-full w-full">
                {movie.posterUrl ? (
                  <Image
                    src={movie.posterUrl}
                    alt={`${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ''} official movie poster`}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                    sizes="(max-width: 639px) 46vw, (max-width: 1023px) 22vw, 180px"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-muted-foreground">
                    <Film className="h-8 w-8 opacity-40" />
                  </div>
                )}
              </Link>

              {movie.voteAverage ? (
                <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-yellow-400 backdrop-blur-sm">
                  <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" aria-hidden="true" />
                  <span>{movie.voteAverage.toFixed(1)}</span>
                </div>
              ) : null}

              {movie.youtubeTrailerId ? (
                <QuickTrailerButton
                  youtubeTrailerId={movie.youtubeTrailerId}
                  movie={{
                    id: movie.id,
                    slug: movie.slug,
                    title: movie.title,
                    posterUrl: movie.posterUrl,
                    releaseYear: movie.releaseYear,
                    voteAverage: movie.voteAverage,
                  }}
                />
              ) : null}
            </div>

            <div className="flex min-w-0 flex-col">
              <Link
                href={moviePath(movie.slug)}
                prefetch={false}
                className="line-clamp-1 text-sm font-semibold leading-tight transition-colors hover:text-primary"
              >
                {movie.title}
              </Link>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="line-clamp-1 capitalize">{movie.roles.join(', ')}</span>
                {movie.releaseYear ? <span className="shrink-0 tabular-nums">{movie.releaseYear}</span> : null}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
