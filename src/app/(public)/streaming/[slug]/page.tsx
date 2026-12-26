import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { getStreamingCatalogItem } from '@/lib/streaming-catalog';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { getRelatedGuidesForStreaming } from '@/lib/programmatic-guides';
import {
  buildCatalogSortPills,
  getCatalogSortOrderBy,
  parseCatalogSort,
} from '@/lib/catalog-sort';
import { isTopTier1StreamingPlatform } from '@/lib/tier1-hubs';
import {
  getTier1StreamingTerritoryByCode,
  isTier1MultiCountryPlatform,
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  streamingTerritoryPath,
  TIER1_STREAMING_TERRITORIES,
} from '@/lib/tier1-geo';
import { buildStreamingHreflangAlternates } from '@/lib/streaming-hreflang';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[]; sort?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getStreamingCatalogItem(slug);
  if (!item) notFound();
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const sort = parseCatalogSort(query.sort, 'popular');

  const [{ total }, territoryGuides] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page,
      itemsPerPage: 24,
      providerTmdbIds: item.tmdbIds,
      orderBy: getCatalogSortOrderBy(sort),
    }),
    page === 1 && sort === 'popular' && isTier1MultiCountryPlatform(item.slug)
      ? MovieService.getIndexableStreamingTerritoryGuides().catch(() => [])
      : Promise.resolve([]),
  ]);
  if (total === 0 || isPageOutOfRange(page, total, 24)) notFound();

  const currentYear = new Date().getUTCFullYear();
  const fullTitle = `Best Movies on ${item.label} (${currentYear})`;
  const compactTitle = `Best Movies on ${item.label}`;
  const metaTitle =
    fullTitle.length <= 48
      ? fullTitle
      : compactTitle.length <= 48
        ? compactTitle
        : `${item.label} Movies`;

  const metadata = await SeoService.generateMetadata('StreamingCatalog', slug, {
    title: metaTitle,
    description: item.description,
    path: pagePath(`/streaming/${item.slug}`, page),
    indexable: sort === 'popular' && total >= 3,
  });

  if (page === 1 && sort === 'popular' && total >= 3) {
    const languages = buildStreamingHreflangAlternates(item.slug, territoryGuides);
    if (languages) {
      return {
        ...metadata,
        alternates: {
          ...metadata.alternates,
          languages,
        },
      };
    }
  }

  return metadata;
}

export default async function StreamingPlatformPage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getStreamingCatalogItem(slug);
  if (!item) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const sort = parseCatalogSort(query.sort, 'popular');

  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, territoryGuides, dbLastModified] =
    await Promise.all([
      MovieService.getPublicCatalogPage({
        page: currentPage,
        itemsPerPage,
        providerTmdbIds: item.tmdbIds,
        orderBy: getCatalogSortOrderBy(sort),
      }),
      MovieService.getCatalogStats({
        providerTmdbIds: item.tmdbIds,
      }),
      GenreService.listGenres(),
      MovieService.getCachedIndexableFacetGuides().catch(() => null),
      isTier1MultiCountryPlatform(item.slug)
        ? MovieService.getIndexableStreamingTerritoryGuides().catch(() => [])
        : Promise.resolve([]),
      SeoRepository.getHomepageLastModified().catch(() => null),
    ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, itemsPerPage)) notFound();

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
          shortLabel: territory.shortName,
          count: entry.count,
        },
      ];
    });

  const genreMap = new Map(genres.map((genre) => [genre.slug, genre]));
  const genreLinks = facetGuides
    ? getRelatedGuidesForStreaming(item, facetGuides, genreMap)
    : [];
  const platformSubGuides = isTopTier1StreamingPlatform(item.slug)
    ? [
        { href: `/streaming/${item.slug}/new`, label: `New movies on ${item.label}` },
        { href: `/streaming/${item.slug}/top-rated`, label: `Top rated on ${item.label}` },
      ]
    : [];
  const relatedLinks = [...platformSubGuides, ...territoryLinks, ...genreLinks];
  const highlights = (stats.highlights.length > 0 ? stats.highlights : movies.slice(0, 4))
    .map((m) => m.title)
    .slice(0, 4)
    .join(', ');
  const streamingFaqs = [
    {
      question: `How many movies are listed on ${item.label} on MovieFlix?`,
      answer: `MovieFlix currently catalogs ${total.toLocaleString('en-US')} movies with licensed regional availability on ${item.label} (${item.accessLabel.toLowerCase()}).`,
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

  const headerControls = (
    <CatalogFilterBar
      rows={[
        ...(isTopTier1StreamingPlatform(item.slug)
          ? [
              {
                label: 'Chart',
                ariaLabel: `${item.label} curated views`,
                items: [
                  { href: `/streaming/${item.slug}`, label: `All ${item.label}`, active: true },
                  { href: `/streaming/${item.slug}/new`, label: 'Newest Releases' },
                  { href: `/streaming/${item.slug}/top-rated`, label: 'Top Rated' },
                ],
              },
            ]
          : []),
        ...(territoryLinks.length > 0
          ? [
              {
                label: 'Country',
                ariaLabel: `Browse ${item.label} by country`,
                items: [
                  { href: `/streaming/${item.slug}`, label: 'Global', active: true },
                  ...territoryLinks.map((t) => ({
                    href: t.href,
                    label: t.shortLabel,
                  })),
                ],
              },
            ]
          : []),
        ...(genreLinks.length > 0
          ? [
              {
                label: 'Genre',
                ariaLabel: `Browse ${item.label} by genre`,
                items: genreLinks.slice(0, 10).map((g) => ({
                  href: g.href,
                  label: g.label.replace(` on ${item.label}`, ''),
                  count: g.count,
                })),
              },
            ]
          : []),
        {
          label: 'Sort by',
          ariaLabel: `Sort ${item.label} movies`,
          items: buildCatalogSortPills(`/streaming/${item.slug}`, sort, 'popular'),
        },
      ]}
    />
  );

  const quickAnswer = `MovieFlix tracks ${total.toLocaleString('en-US')} movies with licensed availability on ${item.label} (${item.accessLabel.toLowerCase()})${highlights ? `, including ${highlights}` : ''}. Open any film for its official YouTube trailer and country-specific viewing options.`;

  return (
    <CatalogPage
      eyebrow="Streaming & digital catalog"
      title={`Movies on ${item.label}`}
      description={item.description}
      quickAnswer={quickAnswer}
      path={`/streaming/${item.slug}`}
      paginationQuery={sort !== 'popular' ? { sort } : undefined}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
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
