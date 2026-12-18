'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, RotateCcw } from 'lucide-react';
import { moviePath } from '@/lib/public-routes';

export interface FranchiseChecklistMovie {
  id: string;
  title: string;
  slug: string;
  year: number | null;
  mpaaRating: string | null;
  runtimeMinutes: number | null;
  voteAverage: number | null;
}

interface FranchiseMarathonChecklistProps {
  collectionSlug: string;
  franchiseName: string;
  movies: FranchiseChecklistMovie[];
  marathonLabel: string | null;
  totalRuntimeMinutes: number;
}

export function FranchiseMarathonChecklist({
  collectionSlug,
  franchiseName,
  movies,
  marathonLabel,
  totalRuntimeMinutes,
}: FranchiseMarathonChecklistProps) {
  const storageKey = `movieflix_franchise_progress_${collectionSlug}`;
  const [watchedIds, setWatchedIds] = React.useState<string[]>([]);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const validIds = new Set(movies.map((m) => m.id));
        setWatchedIds(parsed.filter((id): id is string => typeof id === 'string' && validIds.has(id)));
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey, movies]);

  const toggleWatched = (id: string) => {
    setWatchedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const resetProgress = () => {
    setWatchedIds([]);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore storage errors
    }
  };

  const watchedCount = watchedIds.length;
  const pct = movies.length > 0 ? Math.round((watchedCount / movies.length) * 100) : 0;

  return (
    <section
      aria-labelledby="watch-order-table-heading"
      className="mt-12 overflow-hidden rounded-2xl border bg-card/55"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
        <div>
          <h2 id="watch-order-table-heading" className="text-lg font-semibold tracking-[-0.02em]">
            {franchiseName} Quick Marathon Checklist
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Chronological release timeline, age rating, runtime, and audience score. Check off movies you&apos;ve seen.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex min-h-8 items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold tabular-nums text-primary">
            Watched {watchedCount} / {movies.length} ({pct}%)
          </span>
          {watchedCount > 0 ? (
            <button
              type="button"
              onClick={resetProgress}
              aria-label="Reset marathon checklist progress"
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">
            Complete chronological watch order for all {movies.length} {franchiseName} movies with marathon progress tracker, release year, age rating, runtime, and audience score
          </caption>
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th scope="col" className="w-12 px-4 py-3 font-semibold">Done</th>
              <th scope="col" className="px-4 py-3 font-semibold">#</th>
              <th scope="col" className="px-4 py-3 font-semibold">Movie</th>
              <th scope="col" className="px-4 py-3 font-semibold">Release</th>
              <th scope="col" className="px-4 py-3 font-semibold">Age Rating</th>
              <th scope="col" className="px-4 py-3 font-semibold">Runtime</th>
              <th scope="col" className="px-4 py-3 font-semibold">Rating</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {movies.map((movie, idx) => {
              const watched = watchedIds.includes(movie.id);
              return (
                <tr
                  key={movie.id}
                  className={`transition-colors hover:bg-muted/30 ${watched ? 'bg-primary/[0.04]' : ''}`}
                >
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={watched}
                      aria-label={`Mark ${movie.title} as ${watched ? 'unwatched' : 'watched'}`}
                      onClick={() => toggleWatched(movie.id)}
                      className={`grid h-8 w-8 cursor-pointer place-items-center rounded-lg border transition ${
                        watched
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-transparent hover:border-primary/50'
                      }`}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums text-muted-foreground">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <Link
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      className={`transition-colors hover:text-primary hover:underline ${
                        watched ? 'text-muted-foreground line-through' : 'text-foreground'
                      }`}
                    >
                      {movie.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{movie.year ?? 'TBA'}</td>
                  <td className="px-4 py-3 text-xs font-medium text-muted-foreground">
                    {movie.mpaaRating || '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {movie.runtimeMinutes ? `${movie.runtimeMinutes} min` : '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {movie.voteAverage && movie.voteAverage > 0 ? `${movie.voteAverage.toFixed(1)}/10` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {marathonLabel ? (
            <tfoot className="border-t bg-muted/40 text-xs font-semibold text-foreground">
              <tr>
                <td colSpan={5} className="px-4 py-3">
                  Total Marathon ({movies.length} {movies.length === 1 ? 'film' : 'films'})
                </td>
                <td colSpan={2} className="px-4 py-3 tabular-nums">
                  {marathonLabel} ({totalRuntimeMinutes.toLocaleString('en-US')} min)
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
