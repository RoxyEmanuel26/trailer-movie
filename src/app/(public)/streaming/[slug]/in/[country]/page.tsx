import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { getStreamingCatalogItem } from '@/lib/streaming-catalog';
import {
  getTier1StreamingTerritoryByCode,
  getTier1StreamingTerritoryBySlug,
  isTier1MultiCountryPlatform,
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  streamingTerritoryPath,
  TIER1_STREAMING_TERRITORIES,
} from '@/lib/tier1-geo';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import {
  buildStreamingTerritoryGuide,
  getRelatedGuidesForStreaming,
  MIN_VISIBLE_GUIDE_MOVIES,
} from '@/lib/programmatic-guides';

interface PageProps {
  params: Promise<{ slug: string; country: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug, country }, query] = await Promise.all([params, searchParams]);
  const streaming = getStreamingCatalogItem(slug);
  const territory = getTier1StreamingTerritoryBySlug(country);
  if (!streaming || !territory || !isTier1MultiCountryPlatform(streaming.slug)) {
    notFound();
  }

  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const [{ total }, stats] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page,
      itemsPerPage: 24,
      providerTmdbIds: streaming.tmdbIds,
      providerCountryCode: territory.code,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      providerTmdbIds: streaming.tmdbIds,
      providerCountryCode: territory.code,
    }),
  ]);
  if (total < MIN_VISIBLE_GUIDE_MOVIES || isPageOutOfRange(page, total, 24)) notFound();

  const guide = buildStreamingTerritoryGuide(streaming, territory, stats, total, page);
  const canonicalBase = streamingTerritoryPath(streaming.slug, territory.slug);

  return SeoService.generateMetadata(
    'StreamingTerritoryGuide',
    `${streaming.slug}/in/${territory.slug}`,
    {
      title: guide.metaTitle,
      description: guide.metaDescription,
      path: pagePath(canonicalBase, page),
      indexable: guide.indexable,
    },
  );
}

export default async function StreamingTerritoryPage({ params, searchParams }: PageProps) {
  const [{ slug, country }, query] = await Promise.all([params, searchParams]);
  const streaming = getStreamingCatalogItem(slug);
  const territory = getTier1StreamingTerritoryBySlug(country);
  if (!streaming || !territory || !isTier1MultiCountryPlatform(streaming.slug)) {
    notFound();
  }

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, territoryGuides] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage,
      providerTmdbIds: streaming.tmdbIds,
      providerCountryCode: territory.code,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      providerTmdbIds: streaming.tmdbIds,
      providerCountryCode: territory.code,
    }),
    GenreService.listGenres(),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    MovieService.getCachedIndexableStreamingTerritoryGuides().catch(() => []),
  ]);
  if (total < MIN_VISIBLE_GUIDE_MOVIES || isPageOutOfRange(currentPage, total, itemsPerPage)) {
    notFound();
  }

  const guide = buildStreamingTerritoryGuide(streaming, territory, stats, total, currentPage);
  const canonicalBase = streamingTerritoryPath(streaming.slug, territory.slug);

  const territoryOrder = new Map(TIER1_STREAMING_TERRITORIES.map((t, idx) => [t.code, idx]));
  const siblingTerritories = territoryGuides
    .filter(
      (entry) =>
        entry.streamingSlug === streaming.slug &&
        entry.countryCode !== territory.code &&
        entry.count >= MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
    )
    .sort(
      (a, b) =>
        (territoryOrder.get(a.countryCode) ?? 999) - (territoryOrder.get(b.countryCode) ?? 999),
    )
    .flatMap((entry) => {
      const sibling = getTier1StreamingTerritoryByCode(entry.countryCode);
      if (!sibling) return [];
      return [
        {
          href: streamingTerritoryPath(streaming.slug, sibling.slug),
          label: `${streaming.label} ${sibling.shortName}`,
          count: entry.count,
        },
      ];
    })
    .slice(0, 12);

  const genreMap = new Map(genres.map((item) => [item.slug, item]));
  const genreLinks = facetGuides
    ? getRelatedGuidesForStreaming(streaming, facetGuides, genreMap, 6)
    : [];

  const relatedLinks = [
    { href: `/streaming/${streaming.slug}`, label: `All ${streaming.label} movies` },
    ...siblingTerritories,
    ...genreLinks,
  ];

  return (
    <CatalogPage
      eyebrow={`${streaming.label} · ${territory.name} (${territory.code})`}
      title={guide.heading}
      description={guide.intro}
      path={canonicalBase}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={itemsPerPage}
      breadcrumbs={[
        { name: 'Streaming', path: '/streaming' },
        { name: streaming.label, path: `/streaming/${streaming.slug}` },
      ]}
      facts={[
        { label: 'Territory', value: `${territory.name} (${territory.code})` },
        { label: 'Access model', value: streaming.accessLabel },
        ...catalogInsightFacts(stats),
      ]}
      relatedHeading={`Explore ${streaming.label} in other Tier-1 countries & genres`}
      relatedLinks={relatedLinks}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Movies on ${streaming.label} ${territory.shortName}`}
      faqs={guide.faqs}
    />
  );
}
