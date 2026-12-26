import { Metadata } from 'next';
import { SeoService } from '@/lib/services/SeoService';
import { MovieService } from '@/lib/services/MovieService';
import { MovieCard } from '@/components/public/MovieCard';
import { Pagination } from '@/components/public/Pagination';
import { GenreService } from '@/lib/services/GenreService';
import { SearchFiltersForm } from '@/components/public/SearchFiltersForm';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import Link from 'next/link';
import { X } from 'lucide-react';
import { isPageOutOfRange, parseStrictPage } from '@/lib/pagination';
import { notFound } from 'next/navigation';
import { SearchResultsTracker } from '@/components/public/SearchResultsTracker';

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const resolved = await searchParams;
  const page = parseStrictPage(resolved.page);
  if (!page) notFound();
  return SeoService.generateMetadata('Page', 'search', {
    title: 'Search Movies',
    description: 'Search and filter through our extensive collection of movie trailers.',
    path: '/search',
    indexable: false,
  });
}

export default async function SearchPage({ searchParams }: PageProps) {
  const resolvedParams = await searchParams;

  const trimmedQ = typeof resolvedParams.q === 'string' ? resolvedParams.q.trim() : '';
  const q = trimmedQ || undefined;
  const genreSlug = typeof resolvedParams.genre === 'string' ? resolvedParams.genre.trim() || undefined : undefined;
  const collectionSlug =
    typeof resolvedParams.collection === 'string' ? resolvedParams.collection.trim() || undefined : undefined;
  const defaultSort = q ? 'popularity_desc' : 'createdAt_desc';
  const sort = typeof resolvedParams.sort === 'string' ? resolvedParams.sort : defaultSort;
  const page = parseStrictPage(resolvedParams.page);
  if (!page) notFound();

  const itemsPerPage = 24;
  const skip = (page - 1) * itemsPerPage;

  let orderBy: any = [{ createdAt: 'desc' }, { id: 'asc' }];
  // Keep sort keys aligned with partial public B-tree indexes so /search never falls back to a 9s heap sort
  if (sort === 'popularity_desc') orderBy = [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }];
  if (sort === 'voteAverage_desc') orderBy = [{ voteAverage: { sort: 'desc', nulls: 'last' } }, { voteCount: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }];
  if (sort === 'releaseDate_desc') orderBy = [{ releaseDate: { sort: 'desc', nulls: 'last' } }, { popularity: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
  if (sort === 'releaseDate_asc') orderBy = [{ releaseDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }];
  if (sort === 'title_asc') orderBy = [{ title: 'asc' }, { id: 'asc' }];
  if (sort === 'title_desc') orderBy = [{ title: 'desc' }, { id: 'asc' }];

  const [{ data: movies, total: totalMovies, totalCapped }, genres] = await Promise.all([
    MovieService.searchMovies({
      skip,
      take: itemsPerPage,
      search: q,
      genreSlug,
      collectionSlug,
      orderBy,
    }),
    GenreService.listGenres(),
  ]);
  if (isPageOutOfRange(page, totalMovies, itemsPerPage)) notFound();

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <SearchResultsTracker query={q || ''} resultsCount={totalMovies} />
      <div className="mb-8 max-w-3xl sm:mb-10">
        <p className="eyebrow mb-3">Explore the catalog</p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          {q ? `Search results for "${q}"` : 'Browse Movies'}
        </h1>
        <p className="mt-4 text-sm text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">
            {`${totalMovies.toLocaleString('en-US')}${totalCapped ? '+' : ''}`}
          </span>{' '}
          {totalMovies === 1 && !totalCapped ? 'result' : 'results'} on MovieFlix
        </p>
      </div>

      <SearchFiltersForm
        initialQuery={q || ''}
        initialGenre={genreSlug || ''}
        initialCollection={collectionSlug || ''}
        initialSort={sort}
        defaultSort={defaultSort}
        genres={genres.map((g) => ({ id: g.id, slug: g.slug, name: g.name }))}
      />

      {!q && !genreSlug && !collectionSlug ? (
        <div className="mb-7">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Popular discovery shortcuts
          </p>
          <HorizontalScrollRail
            ariaLabel="Popular discovery shortcuts"
            wheelToHorizontal
            trackClassName="gap-2 pb-1"
          >
            {[
              { href: '/in-theaters', label: 'In Theaters Now' },
              { href: '/popular/trending', label: 'Trending Today' },
              { href: '/tonight', label: '30-Sec Movie Picker' },
              { href: '/streaming/netflix/in/us', label: 'Netflix US' },
              { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
              { href: '/movies/under-90-minutes', label: 'Under 90 min' },
              { href: '/movies/pg-13', label: 'PG-13' },
              { href: '/popular/highest-grossing', label: 'Highest-Grossing' },
              { href: '/stats', label: `${new Date().getUTCFullYear()} Cinema Stats` },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className="inline-flex min-h-10 shrink-0 items-center rounded-xl border bg-card/70 px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
              >
                {item.label}
              </Link>
            ))}
          </HorizontalScrollRail>
        </div>
      ) : null}

      <div>
        {movies.length > 0 ? (
          <>
            <div className="mb-10 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:mb-12 lg:grid-cols-6 lg:gap-y-8">
              {movies.map((movie, index) => (
                <MovieCard key={movie.id} movie={movie} priority={index === 0} headingLevel="h2" />
              ))}
            </div>

            <Pagination
              basePath="/search"
              query={{
                q,
                genre: genreSlug,
                collection: collectionSlug,
                sort: sort !== defaultSort ? sort : undefined,
              }}
              currentPage={page}
              itemsPerPage={itemsPerPage}
              totalItems={totalMovies}
            />
          </>
        ) : (
          <div className="cinema-panel flex flex-col items-center justify-center rounded-2xl px-5 py-16 text-center sm:px-6 sm:py-24">
            <span className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-muted">
              <X className="h-6 w-6 text-muted-foreground" />
            </span>
            <p className="text-xl font-semibold">No matching movies</p>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Try a shorter title, a different genre, or reset the filters.
            </p>
            <Link
              href="/search"
              className="mt-6 text-sm font-semibold text-primary hover:underline"
            >
              Clear all filters
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
