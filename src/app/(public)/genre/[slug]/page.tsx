import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GenreService } from '@/lib/services/GenreService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { MovieService } from '@/lib/services/MovieService';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { NotFoundError } from '@/lib/errors';
import { ORIGIN_CATALOG } from '@/lib/public-catalog';
import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { getRelatedGuidesForGenre } from '@/lib/programmatic-guides';
import {
  buildCatalogSortPills,
  getCatalogSortOrderBy,
  parseCatalogSort,
} from '@/lib/catalog-sort';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  try {
    const genre = await GenreService.getBySlug(slug);
    const page = parseStrictPage(query.page);
    if (!page) notFound();
    const sort = parseCatalogSort(query.sort, 'newest');
    const { total } = await MovieService.getPublicCatalogPage({
      page,
      itemsPerPage: 24,
      genreSlug: genre.slug,
      orderBy: getCatalogSortOrderBy(sort),
    });
    if (total === 0 || isPageOutOfRange(page, total, 24)) notFound();
    const year = new Date().getUTCFullYear();
    const withTrailers = `Best ${genre.name} Movies (${year}) & Trailers`;
    const metaTitle =
      withTrailers.length <= 48 ? withTrailers : `Best ${genre.name} Movies (${year})`;
    const metaDesc = `Browse ${total.toLocaleString('en-US')} ${genre.name.toLowerCase()} movies (${year}) with official YouTube trailers, cast credits, audience ratings & licensed streaming guides.`;
    return SeoService.generateMetadata('Genre', genre.id, {
      title: metaTitle,
      description: metaDesc,
      path: pagePath(`/genre/${genre.slug}`, page),
      indexable: sort === 'newest' && total >= 3 && Boolean(genre.description?.trim()),
    });
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export const revalidate = 3600;

export default async function GenrePage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const query = await searchParams;

  let genre;
  try {
    genre = await GenreService.getBySlug(slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const sort = parseCatalogSort(query.sort, 'newest');
  const itemsPerPage = 24;

  const [{ data: movies, total: totalMovies }, stats, facetGuides, dbLastModified] =
    await Promise.all([
      MovieService.getPublicCatalogPage({
        page: currentPage,
        itemsPerPage,
        genreSlug: genre.slug,
        orderBy: getCatalogSortOrderBy(sort),
      }),
      MovieService.getCatalogStats({ genreSlug: genre.slug }),
      MovieService.getCachedIndexableFacetGuides().catch(() => null),
      SeoRepository.getHomepageLastModified().catch(() => null),
    ]);
  if (totalMovies === 0 || isPageOutOfRange(currentPage, totalMovies, itemsPerPage)) notFound();

  const description =
    genre.description ||
    `Browse ${genre.name.toLowerCase()} movies, trailers, and related discoveries on MovieFlix.`;
  const relatedLinks = facetGuides
    ? getRelatedGuidesForGenre(
        genre,
        facetGuides,
        new Map(STREAMING_CATALOG.map((item) => [item.slug, item])),
        new Map(ORIGIN_CATALOG.map((item) => [item.slug, item])),
      )
    : [];

  const highlights = (stats.highlights.length > 0 ? stats.highlights : movies.slice(0, 4))
    .map((m) => m.title)
    .slice(0, 4)
    .join(', ');
  const quickAnswer = `MovieFlix catalogs ${totalMovies.toLocaleString('en-US')} verified ${genre.name.toLowerCase()} movies${highlights ? `, led by ${highlights}` : ''}. Open any film for its official YouTube trailer, runtime, age rating, cast credits, and licensed regional streaming options.`;
  const genreFaqs = [
    {
      question: `How many ${genre.name.toLowerCase()} movies are on MovieFlix?`,
      answer: `MovieFlix currently lists ${totalMovies.toLocaleString('en-US')} ${genre.name.toLowerCase()} films with official YouTube trailers, cast credits, audience scores, and licensed streaming guides.`,
    },
    ...(highlights
      ? [
          {
            question: `What are the top ${genre.name.toLowerCase()} movies to explore right now?`,
            answer: `Notable ${genre.name.toLowerCase()} releases on MovieFlix include ${highlights}. Select any film to preview its official trailer and inspect country-specific streaming or rental options.`,
          },
        ]
      : []),
    {
      question: `Can I browse ${genre.name.toLowerCase()} movies by release year or streaming platform?`,
      answer: `Yes. Use the related guides below to explore ${genre.name.toLowerCase()} films by release year, licensed streaming service (Netflix, Prime Video, Disney+, Apple TV, Max), or international cinema origin.`,
    },
  ];

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Sort by',
          ariaLabel: `Sort ${genre.name} movies`,
          items: buildCatalogSortPills(`/genre/${genre.slug}`, sort, 'newest'),
        },
        ...(relatedLinks.length > 0
          ? [
              {
                label: 'Explore',
                ariaLabel: `Explore ${genre.name} sub-guides`,
                items: relatedLinks.slice(0, 10).map((link) => ({
                  href: link.href,
                  label: link.label,
                  count: link.count,
                })),
              },
            ]
          : []),
      ]}
    />
  );

  const effectiveModified =
    dbLastModified?.toISOString() || (genre.updatedAt ? genre.updatedAt.toISOString() : null);

  return (
    <CatalogPage
      eyebrow="Genre collection"
      title={`${genre.name} movies`}
      description={description}
      quickAnswer={quickAnswer}
      path={`/genre/${genre.slug}`}
      movies={movies}
      totalMovies={totalMovies}
      currentPage={currentPage}
      itemsPerPage={itemsPerPage}
      paginationQuery={sort !== 'newest' ? { sort } : undefined}
      dateModified={effectiveModified}
      headerControls={headerControls}
      emptyMessage="No movies are listed in this genre yet."
      breadcrumbs={[{ name: 'Genres', path: '/genres' }]}
      facts={catalogInsightFacts(stats)}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} ${genre.name} Movies`}
      relatedHeading={`Explore ${genre.name.toLowerCase()} movies by year, platform & origin`}
      relatedLinks={relatedLinks}
      faqs={genreFaqs}
    />
  );
}
