import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { getOriginCatalogItem } from '@/lib/public-catalog';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { getOriginAdjective, getRelatedGuidesForOrigin } from '@/lib/programmatic-guides';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getOriginCatalogItem(slug);
  if (!item) notFound();
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: 24,
    countryCodes: item.countryCodes,
    languageCodes: item.languageCodes,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  });
  if (isPageOutOfRange(page, total, 24)) notFound();
  const description = `Browse movies connected to ${item.label} by production country or spoken language with official trailers, cast credits, ratings, and streaming guides.`;
  return SeoService.generateMetadata('OriginCatalog', slug, {
    title: `${item.label} Movies`,
    description,
    path: pagePath(`/origin/${item.slug}`, page),
    indexable: total >= 3,
  });
}

export default async function OriginPage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getOriginCatalogItem(slug);
  if (!item) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage,
      countryCodes: item.countryCodes,
      languageCodes: item.languageCodes,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      countryCodes: item.countryCodes,
      languageCodes: item.languageCodes,
    }),
    GenreService.listGenres(),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (isPageOutOfRange(currentPage, total, itemsPerPage)) notFound();
  const description = `Explore MovieFlix titles connected to ${item.label} through their production country or spoken language.`;
  const relatedLinks = facetGuides
    ? getRelatedGuidesForOrigin(item, facetGuides, new Map(genres.map((g) => [g.slug, g])))
    : [];

  const adjective = getOriginAdjective(item);
  const highlights = (stats.highlights.length > 0 ? stats.highlights : movies.slice(0, 4))
    .map((m) => m.title)
    .slice(0, 4)
    .join(', ');
  const originFaqs = [
    {
      question: `How many ${adjective} movies are listed on MovieFlix?`,
      answer: `MovieFlix currently indexes ${total.toLocaleString('en-US')} films connected to ${item.label} through production country or spoken dialogue.`,
    },
    ...(highlights
      ? [
          {
            question: `What are the most popular ${adjective} movies right now?`,
            answer: `Popular ${adjective} titles in our catalog include ${highlights}. Open any movie page to preview its official YouTube trailer, read the synopsis, and compare regional licensed streaming options.`,
          },
        ]
      : []),
    {
      question: `How does MovieFlix classify ${item.label} cinema?`,
      answer: `MovieFlix includes films produced in or featuring spoken dialogue from ${item.label}, allowing international co-productions to be discovered easily across both country and language hubs.`,
    },
  ];

  return (
    <CatalogPage
      eyebrow="Country and language"
      title={`${item.label} movies`}
      description={description}
      path={`/origin/${item.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      breadcrumbs={[{ name: 'Countries', path: '/countries' }]}
      facts={[
        { label: 'Matching rule', value: 'Production country or spoken language' },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} ${item.label} Movies`}
      relatedHeading={`Explore ${adjective} movies by genre`}
      relatedLinks={relatedLinks}
      faqs={originFaqs}
    />
  );
}
