'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, SlidersHorizontal, X } from 'lucide-react';

interface GenreOption {
  id: string;
  slug: string;
  name: string;
}

interface SearchFiltersFormProps {
  initialQuery?: string;
  initialGenre?: string;
  initialCollection?: string;
  initialSort: string;
  defaultSort: string;
  genres: GenreOption[];
}

export function SearchFiltersForm({
  initialQuery = '',
  initialGenre = '',
  initialCollection = '',
  initialSort,
  defaultSort,
  genres,
}: SearchFiltersFormProps) {
  const router = useRouter();
  const [queryValue, setQueryValue] = React.useState(initialQuery);
  const [genreValue, setGenreValue] = React.useState(initialGenre);
  const [sortValue, setSortValue] = React.useState(initialSort);

  React.useEffect(() => {
    setQueryValue(initialQuery);
    setGenreValue(initialGenre);
    setSortValue(initialSort);
  }, [initialQuery, initialGenre, initialSort]);

  const navigateWith = React.useCallback(
    (next: { q: string; genre: string; sort: string; collection: string }) => {
      const params = new URLSearchParams();
      const trimmed = next.q.trim();
      if (trimmed) params.set('q', trimmed);
      if (next.genre) params.set('genre', next.genre);
      if (next.collection) params.set('collection', next.collection);
      if (next.sort && next.sort !== (trimmed ? 'popularity_desc' : 'createdAt_desc')) {
        params.set('sort', next.sort);
      }
      const qs = params.toString();
      router.push(qs ? `/search?${qs}` : '/search');
    },
    [router],
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWith({
      q: queryValue,
      genre: genreValue,
      sort: sortValue,
      collection: initialCollection,
    });
  };

  const activeGenreName = genres.find((g) => g.slug === initialGenre)?.name || initialGenre;
  const hasActiveFilters = Boolean(
    initialQuery || initialGenre || initialCollection || initialSort !== defaultSort,
  );

  const buildFilterRemovalHref = (remove: 'q' | 'genre' | 'collection' | 'sort') => {
    const params = new URLSearchParams();
    if (remove !== 'q' && initialQuery) params.set('q', initialQuery);
    if (remove !== 'genre' && initialGenre) params.set('genre', initialGenre);
    if (remove !== 'collection' && initialCollection) params.set('collection', initialCollection);
    if (remove !== 'sort' && initialSort && initialSort !== defaultSort) params.set('sort', initialSort);
    const qs = params.toString();
    return qs ? `/search?${qs}` : '/search';
  };

  return (
    <div className="mb-8 space-y-3 lg:mb-10">
      <form
        action="/search"
        method="get"
        onSubmit={handleSubmit}
        className="cinema-panel grid gap-3 rounded-2xl p-4 sm:grid-cols-2 sm:items-end sm:p-5 lg:grid-cols-[minmax(15rem,1fr)_minmax(10rem,.35fr)_minmax(10rem,.35fr)_auto]"
      >
        {initialCollection ? (
          <input type="hidden" name="collection" value={initialCollection} />
        ) : null}

        <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
          <span>Search movie title</span>
          <span className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <input
              name="q"
              value={queryValue}
              onChange={(event) => setQueryValue(event.target.value)}
              placeholder="Try: Dune, Inception, space, thriller..."
              className="h-11 w-full rounded-xl border bg-background/70 pl-10 pr-10 text-base text-foreground outline-none transition focus:border-primary sm:text-sm"
            />
            {queryValue ? (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => {
                  setQueryValue('');
                  if (initialQuery) {
                    navigateWith({
                      q: '',
                      genre: genreValue,
                      sort: sortValue,
                      collection: initialCollection,
                    });
                  }
                }}
                className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </span>
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
          <span>Genre</span>
          <select
            name="genre"
            value={genreValue}
            onChange={(event) => {
              const nextGenre = event.target.value;
              setGenreValue(nextGenre);
              navigateWith({
                q: queryValue,
                genre: nextGenre,
                sort: sortValue,
                collection: initialCollection,
              });
            }}
            className="h-11 rounded-xl border bg-background/70 px-3 text-base text-foreground outline-none transition focus:border-primary sm:text-sm"
          >
            <option value="">All genres</option>
            {genres.map((genre) => (
              <option key={genre.id} value={genre.slug}>
                {genre.name}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">
          <span>Sort by</span>
          <select
            name="sort"
            value={sortValue}
            onChange={(event) => {
              const nextSort = event.target.value;
              setSortValue(nextSort);
              navigateWith({
                q: queryValue,
                genre: genreValue,
                sort: nextSort,
                collection: initialCollection,
              });
            }}
            className="h-11 rounded-xl border bg-background/70 px-3 text-base text-foreground outline-none transition focus:border-primary sm:text-sm"
          >
            <option value="popularity_desc">Most popular</option>
            <option value="voteAverage_desc">Top rated</option>
            <option value="createdAt_desc">Recently added</option>
            <option value="releaseDate_desc">Newest release</option>
            <option value="releaseDate_asc">Oldest release</option>
            <option value="title_asc">Title A–Z</option>
          </select>
        </label>

        <button
          type="submit"
          className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:brightness-110 active:scale-[.98] lg:w-auto"
        >
          <SlidersHorizontal className="mr-2 h-4 w-4" aria-hidden="true" />
          Apply
        </button>
      </form>

      {hasActiveFilters ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Active filters:
          </span>
          {initialQuery ? (
            <Link
              href={buildFilterRemovalHref('q')}
              prefetch={false}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1 font-medium text-primary hover:bg-primary/15"
            >
              <span>Query: “{initialQuery}”</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
          {initialGenre ? (
            <Link
              href={buildFilterRemovalHref('genre')}
              prefetch={false}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1 font-medium text-primary hover:bg-primary/15"
            >
              <span>Genre: {activeGenreName}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
          {initialCollection ? (
            <Link
              href={buildFilterRemovalHref('collection')}
              prefetch={false}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1 font-medium text-primary hover:bg-primary/15"
            >
              <span>Franchise: {initialCollection}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
          <Link
            href="/search"
            prefetch={false}
            className="inline-flex min-h-9 items-center rounded-full border px-3 py-1 font-semibold text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
          >
            Clear all
          </Link>
        </div>
      ) : null}
    </div>
  );
}
