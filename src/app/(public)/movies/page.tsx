import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import {
  buildCatalogSortPills,
  getCatalogSortOrderBy,
  parseCatalogSort,
  type CatalogSortKey,
} from '@/lib/catalog-sort';

interface Props {
  searchParams: Promise<{ page?: string | string[]; sort?: string | string[] }>;
}
export const revalidate = 3600;
const itemsPerPage = 24;

function getMoviesPage(page: number, sort: CatalogSortKey) {
  return MovieService.getPublicCatalogPage({
    page,
    itemsPerPage,
    orderBy: getCatalogSortOrderBy(sort),
  });
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = await searchParams;
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const sort = parseCatalogSort(query.sort, 'newest');
  const { total } = await getMoviesPage(page, sort);
  if (isPageOutOfRange(page, total, itemsPerPage)) notFound();
  return SeoService.generateMetadata('Page', 'movies', {
    title: 'All Movies & Official Trailers',
    description:
      'Browse every movie on MovieFlix, ordered from newest releases to fan favorites with official trailers, cast, ratings, and licensed streaming guides.',
    path: pagePath('/movies', page),
    indexable: sort === 'newest',
  });
}

export default async function MoviesPage({ searchParams }: Props) {
  const query = await searchParams;
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const sort = parseCatalogSort(query.sort, 'newest');
  const [{ data, total }, genres, dbLastModified] = await Promise.all([
    getMoviesPage(page, sort),
    GenreService.listGenres(),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (isPageOutOfRange(page, total, itemsPerPage)) notFound();

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Sort by',
          ariaLabel: 'Sort all movies',
          items: buildCatalogSortPills('/movies', sort, 'newest'),
        },
        {
          label: 'Genres',
          ariaLabel: 'Browse movies by genre',
          items: genres.slice(0, 14).map((genre) => ({
            href: `/genre/${genre.slug}`,
            label: genre.name,
          })),
        },
        {
          label: 'Quick picks',
          ariaLabel: 'Quick movie guides',
          items: [
            { href: '/in-theaters', label: 'In Theaters' },
            { href: '/movies/under-90-minutes', label: 'Under 90 min' },
            { href: '/movies/under-2-hours', label: 'Under 2 hours' },
            { href: '/movies/over-150-minutes', label: 'Epics (2.5h+)' },
            { href: '/movies/pg-13', label: 'PG-13' },
            { href: '/movies/r-rated', label: 'Rated R' },
            { href: '/movies/family-friendly', label: 'Family (G & PG)' },
            { href: '/tonight', label: 'Movie Picker' },
          ],
        },
      ]}
    />
  );

  const topSample = data.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `MovieFlix indexes ${total.toLocaleString('en-US')} published films${topSample ? `, including ${topSample}` : ''}. Filter by newest releases, global popularity, or Bayesian top-rated scores, with official YouTube trailers and licensed regional streaming data on every movie page.`;

  return (
    <CatalogPage
      eyebrow="Movie archive"
      title="All movies"
      description="Browse the newest movie releases first, or switch to the most popular and top-rated titles in the catalog. Open any film for its official trailer, story, cast, audience score, and licensed streaming providers."
      quickAnswer={quickAnswer}
      path="/movies"
      movies={data}
      totalMovies={total}
      currentPage={page}
      paginationQuery={sort !== 'newest' ? { sort } : undefined}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, data.length)} Movies on Page ${page}`}
      relatedHeading="Quick movie guides"
      relatedLinks={[
        { href: '/in-theaters', label: 'Movies in theaters now' },
        { href: '/movies/under-90-minutes', label: 'Movies under 90 minutes' },
        { href: '/movies/under-2-hours', label: 'Movies under 2 hours' },
        { href: '/movies/over-150-minutes', label: 'Epic movies (2.5h+)' },
        { href: '/movies/pg-13', label: 'PG-13 movies' },
        { href: '/movies/r-rated', label: 'R-rated movies' },
        { href: '/movies/family-friendly', label: 'Family-friendly movies' },
        { href: '/collections', label: 'Franchise watch orders' },
        { href: '/popular/highest-grossing', label: 'Highest-grossing box office hits' },
        { href: '/streaming', label: 'Browse by streaming platform' },
      ]}
    />
  );
}
