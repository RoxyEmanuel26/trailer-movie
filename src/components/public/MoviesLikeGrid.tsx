'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Clock, Film, Star } from 'lucide-react';
import { moviePath, moviesLikePath } from '@/lib/public-routes';
import { QuickTrailerButton } from './QuickTrailerButton';
import { WatchlistButton } from './WatchlistButton';

export interface MoviesLikeGridItem {
  id: string;
  tmdbId: number | null;
  title: string;
  slug: string;
  posterUrl: string | null;
  year: number | null;
  voteAverage: number | null;
  runtimeMinutes: number | null;
  runtimeComparison: string | null;
  isShorter: boolean;
  synopsis: string | null;
  reasonText: string;
  providerNames: string[];
  youtubeTrailerId: string | null;
  hasSiblingGuide: boolean;
  rank: number;
}

type SimilarFilter = 'all' | 'top-rated' | 'shorter' | 'streamable';

export function MoviesLikeGrid({
  sourceTitle,
  items,
}: {
  sourceTitle: string;
  items: MoviesLikeGridItem[];
}) {
  const [filter, setFilter] = React.useState<SimilarFilter>('all');

  const shorterCount = items.filter((item) => item.isShorter).length;
  const streamableCount = items.filter((item) => item.providerNames.length > 0).length;

  const visibleItems = React.useMemo(() => {
    let list = items;
    if (filter === 'shorter') {
      list = items.filter((item) => item.isShorter);
    } else if (filter === 'streamable') {
      list = items.filter((item) => item.providerNames.length > 0);
    } else if (filter === 'top-rated') {
      list = [...items].sort((a, b) => (b.voteAverage ?? 0) - (a.voteAverage ?? 0));
    }
    return list;
  }, [items, filter]);

  const filterOptions: Array<{ id: SimilarFilter; label: string; count?: number }> = [
    { id: 'all', label: 'Best Match', count: items.length },
    { id: 'top-rated', label: 'Highest Rated' },
    ...(shorterCount > 0 ? [{ id: 'shorter' as const, label: 'Shorter Runtime', count: shorterCount }] : []),
    ...(streamableCount > 0
      ? [{ id: 'streamable' as const, label: 'Streamable Now', count: streamableCount }]
      : []),
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label={`Filter movies like ${sourceTitle}`}>
        {filterOptions.map((opt) => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(opt.id)}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                active
                  ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                  : 'bg-card/80 text-foreground hover:border-primary/45 hover:text-primary'
              }`}
            >
              <span>{opt.label}</span>
              {typeof opt.count === 'number' ? (
                <span className="tabular-nums opacity-75">{opt.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {visibleItems.map((item, idx) => {
          const watchHref = moviePath(item.slug);
          return (
            <article
              key={item.id}
              className="group flex gap-4 rounded-2xl border bg-card/70 p-4 transition hover:border-primary/45 hover:bg-card"
            >
              <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border bg-muted sm:w-28">
                <Link href={watchHref} prefetch={false} className="block h-full w-full">
                  <span className="absolute left-1.5 top-1.5 z-10 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-white">
                    #{item.rank}
                  </span>
                  {item.posterUrl ? (
                    <Image
                      src={item.posterUrl}
                      alt={`${item.title}${item.year ? ` (${item.year})` : ''} official movie poster`}
                      fill
                      priority={idx < 2}
                      sizes="112px"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Film className="h-6 w-6 text-muted-foreground/40" />
                    </div>
                  )}
                </Link>
                {item.youtubeTrailerId ? (
                  <QuickTrailerButton
                    youtubeTrailerId={item.youtubeTrailerId}
                    movie={{
                      id: item.id,
                      slug: item.slug,
                      title: item.title,
                      posterUrl: item.posterUrl,
                      releaseYear: item.year,
                      runtimeMinutes: item.runtimeMinutes,
                      voteAverage: item.voteAverage,
                    }}
                  />
                ) : null}
              </div>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold leading-snug tracking-[-0.02em] sm:text-lg">
                    <Link href={watchHref} prefetch={false} className="hover:text-primary hover:underline">
                      {item.title}
                    </Link>
                    {item.year ? (
                      <span className="ml-1.5 text-sm font-normal text-muted-foreground">({item.year})</span>
                    ) : null}
                  </h3>
                  {item.voteAverage && item.voteAverage > 0 ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-muted/60 px-2 py-0.5 text-xs font-semibold tabular-nums">
                      <Star className="h-3 w-3 fill-yellow-500 text-yellow-500" aria-hidden="true" />
                      {item.voteAverage.toFixed(1)}
                    </span>
                  ) : null}
                </div>

                <p className="mt-1.5 text-xs font-medium text-primary">{item.reasonText}</p>

                {item.synopsis ? (
                  <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground sm:text-sm sm:leading-6">
                    {item.synopsis}
                  </p>
                ) : null}

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-[11px] text-muted-foreground">
                  {item.runtimeMinutes ? (
                    <span className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {item.runtimeMinutes}m
                      {item.runtimeComparison ? ` (${item.runtimeComparison})` : ''}
                    </span>
                  ) : null}
                  {item.providerNames.slice(0, 2).map((provider) => (
                    <span
                      key={provider}
                      className="rounded-md border bg-background px-2 py-0.5 font-medium text-foreground"
                    >
                      {provider}
                    </span>
                  ))}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t pt-2.5">
                  <WatchlistButton
                    variant="compact"
                    movie={{
                      id: item.id,
                      tmdbId: item.tmdbId,
                      slug: item.slug,
                      title: item.title,
                      posterUrl: item.posterUrl,
                      releaseYear: item.year,
                      runtimeMinutes: item.runtimeMinutes,
                      voteAverage: item.voteAverage,
                    }}
                  />
                  <Link
                    href={watchHref}
                    prefetch={false}
                    className="inline-flex min-h-10 items-center rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition hover:border-primary/45 hover:bg-primary/5"
                  >
                    Trailer &amp; Streaming →
                  </Link>
                  {item.hasSiblingGuide ? (
                    <Link
                      href={moviesLikePath(item.slug)}
                      prefetch={false}
                      className="ml-auto inline-flex min-h-9 items-center text-xs font-medium text-muted-foreground transition hover:text-primary hover:underline"
                    >
                      More like {item.title}
                    </Link>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
