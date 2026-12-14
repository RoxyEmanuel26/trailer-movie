import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { getStreamingCatalogItem, STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { getRelatedGuidesForStreaming } from '@/lib/programmatic-guides';
import {
  getTier1StreamingTerritoryByCode,
  isTier1MultiCountryPlatform,
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  streamingTerritoryPath,
  TIER1_STREAMING_TERRITORIES,
} from '@/lib/tier1-geo';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getStreamingCatalogItem(slug);
  if (!item) notFound();
  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: 24,
    providerTmdbIds: item.tmdbIds,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  });
  if (isPageOutOfRange(page, total, 24)) notFound();

  const metaTitle = `Best Movies on ${item.label}`;
  return SeoService.generateMetadata('StreamingCatalog', slug, {
    title: metaTitle.length <= 48 ? metaTitle : `${item.label} Movies`,
    description: item.description,
    path: pagePath(`/streaming/${item.slug}`, page),
    indexable: total >= 3,
  });
}

export default async function StreamingPlatformPage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getStreamingCatalogItem(slug);
  if (!item) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, territoryGuides] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage,
      providerTmdbIds: item.tmdbIds,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      providerTmdbIds: item.tmdbIds,
    }),
    GenreService.listGenres(),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    isTier1MultiCountryPlatform(item.slug)
      ? MovieService.getCachedIndexableStreamingTerritoryGuides().catch(() => [])
      : Promise.resolve([]),
  ]);
  if (isPageOutOfRange(currentPage, total, itemsPerPage)) notFound();

  const territoryOrder = new Map(TIER1_STREAMING_TERRITORIES.map((t, idx) => [t.code, idx]));
  const territoryLinks = territoryGuides
    .filter(
      (entry) =>
        entry.streamingSlug === item.slug &&
        entry.count >= MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
    )
    .sort(
      (a, b) =>
        (territoryOrder.get(a.countryCode) ?? 999) - (territoryOrder.get(b.countryCode) ?? 999),
    )
    .flatMap((entry) => {
      const territory = getTier1StreamingTerritoryByCode(entry.countryCode);
      if (!territory) return [];
      return [
        {
          href: streamingTerritoryPath(item.slug, territory.slug),
          label: `${item.label} ${territory.shortName}`,
          count: entry.count,
        },
      ];
    });

  const genreMap = new Map(genres.map((genre) => [genre.slug, genre]));
  const genreLinks = facetGuides
    ? getRelatedGuidesForStreaming(item, facetGuides, genreMap)
    : [];
  const relatedLinks = [...territoryLinks, ...genreLinks];
  const highlights = (stats.highlights.length > 0 ? stats.highlights : movies.slice(0, 4))
    .map((m) => m.title)
    .slice(0, 4)
    .join(', ');
  const streamingFaqs = [
    {
      question: `How many movies are listed on ${item.label} on MovieFlix?`,
      answer: `MovieFlix currently catalogs ${total.toLocaleString('en-US')} published movies with licensed regional availability on ${item.label} (${item.accessLabel.toLowerCase()}).`,
    },
    ...(highlights
      ? [
          {
            question: `What are the most popular movies on ${item.label}?`,
            answer: `Popular movies listed on ${item.label} include ${highlights}. Open any movie page to preview its official YouTube trailer and check licensed availability in your country.`,
          },
        ]
      : []),
    {
      question: `Does the ${item.label} movie lineup vary by country?`,
      answer: `Yes. Licensing agreements differ across the US, UK, Canada, Europe, Australia, Japan, and South Korea. MovieFlix uses JustWatch-attributed regional records so you can verify local subscription, rental, and purchase access per title.`,
    },
  ];

  return (
    <CatalogPage
      eyebrow="Streaming & digital catalog"
      title={`Movies on ${item.label}`}
      description={item.description}
      path={`/streaming/${item.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      breadcrumbs={[{ name: 'Streaming', path: '/streaming' }]}
      facts={[
        { label: 'Access model', value: item.accessLabel },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Movies on ${item.label}`}
      relatedHeading={
        territoryLinks.length > 0
          ? `Browse ${item.label} by country & genre`
          : `Browse ${item.label} by genre`
      }
      relatedLinks={relatedLinks}
      faqs={streamingFaqs}
    />
  );
}
