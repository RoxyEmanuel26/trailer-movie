import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { getRelatedGuidesForYear } from '@/lib/programmatic-guides';
import {
  buildCatalogSortPills,
  getCatalogSortOrderBy,
  parseCatalogSort,
} from '@/lib/catalog-sort';

interface PageProps {
  params: Promise<{ year: string }>;
  searchParams: Promise<{ page?: string | string[]; sort?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ year: rawYear }, query] = await Promise.all([params, searchParams]);
  const year = Number(rawYear);
  const years = await MovieService.listPublishedReleaseYears();
  if (!/^\d{4}$/.test(rawYear) || !Number.isInteger(year) || !years.includes(year)) notFound();
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const sort = parseCatalogSort(query.sort, 'newest');
  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: 24,
    releaseYear: year,
    orderBy: getCatalogSortOrderBy(sort),
  });
  if (isPageOutOfRange(page, total, 24)) notFound();
  return SeoService.generateMetadata('YearCatalog', rawYear, {
    title: `${year} Movies & Official Trailers`,
    description: `Browse ${total.toLocaleString('en-US')} movies released in ${year} with official trailers, cast credits, genres, ratings, and licensed streaming guides.`,
    path: pagePath(`/year/${year}`, page),
    indexable: sort === 'newest' && total >= 3,
  });
}

export default async function YearPage({ params, searchParams }: PageProps) {
  const [{ year: rawYear }, query, years] = await Promise.all([
    params,
    searchParams,
    MovieService.listPublishedReleaseYears(),
  ]);
  const year = Number(rawYear);
  if (!/^\d{4}$/.test(rawYear) || !Number.isInteger(year) || !years.includes(year)) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const sort = parseCatalogSort(query.sort, 'newest');
  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage,
      releaseYear: year,
      orderBy: getCatalogSortOrderBy(sort),
    }),
    MovieService.getCatalogStats({ releaseYear: year }),
    GenreService.listGenres(),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (isPageOutOfRange(currentPage, total, itemsPerPage)) notFound();

  const relatedLinks = facetGuides
    ? getRelatedGuidesForYear(year, facetGuides, new Map(genres.map((g) => [g.slug, g])))
    : [];
  const highlights = (stats.highlights.length > 0 ? stats.highlights : movies.slice(0, 4))
    .map((m) => m.title)
    .slice(0, 4)
    .join(', ');
  const yearFaqs = [
    {
      question: `How many ${year} movies are cataloged on MovieFlix?`,
      answer: `MovieFlix currently catalogs ${total.toLocaleString('en-US')} films released in ${year}, each with an official YouTube trailer preview, synopsis, runtime, cast list, and regional streaming information.`,
    },
    ...(highlights
      ? [
          {
            question: `What are the most notable movies released in ${year}?`,
            answer: `Standout ${year} titles in the MovieFlix archive include ${highlights}. Select any film above to watch its official trailer and check licensed streaming availability.`,
          },
        ]
      : []),
    {
      question: `Can I browse ${year} movies by genre?`,
      answer: `Yes. Use the genre guides below to jump directly into ${year} Action, Horror, Drama, Sci-Fi, Thriller, Comedy, or Animation releases.`,
    },
  ];

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Sort by',
          ariaLabel: `Sort ${year} movies`,
          items: buildCatalogSortPills(`/year/${year}`, sort, 'newest'),
        },
        ...(relatedLinks.length > 0
          ? [
              {
                label: 'By genre',
                ariaLabel: `Browse ${year} movies by genre`,
                items: relatedLinks.slice(0, 10).map((link) => ({
                  href: link.href,
                  label: link.label.replace(`${year} `, '').replace(' movies', ''),
                  count: link.count,
                })),
              },
            ]
          : []),
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow="Release year"
      title={`Movies released in ${year}`}
      description={`Explore trailers and movies released throughout ${year}, ordered by their release date.`}
      path={`/year/${year}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[{ name: 'Years', path: '/years' }]}
      facts={[
        { label: 'Release year', value: String(year) },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Movies of ${year}`}
      relatedHeading={`Browse ${year} movies by genre`}
      relatedLinks={relatedLinks}
      faqs={yearFaqs}
    />
  );
}
