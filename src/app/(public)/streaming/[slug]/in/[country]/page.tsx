import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { getStreamingCatalogItem } from '@/lib/streaming-catalog';
import {
  ENGLISH_TIER1_HREFLANG_BY_COUNTRY,
  getTier1StreamingTerritoryByCode,
  getTier1StreamingTerritoryBySlug,
  isTier1MultiCountryPlatform,
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  streamingTerritoryPath,
  TIER1_MULTI_COUNTRY_PLATFORM_SLUGS,
  TIER1_STREAMING_TERRITORIES,
} from '@/lib/tier1-geo';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import {
  buildStreamingTerritoryGuide,
  getRelatedGuidesForStreaming,
  MIN_VISIBLE_GUIDE_MOVIES,
} from '@/lib/programmatic-guides';
import {
  buildCatalogSortPills,
  getCatalogSortOrderBy,
  parseCatalogSort,
} from '@/lib/catalog-sort';
import { absoluteUrl } from '@/lib/site-config';

interface PageProps {
  params: Promise<{ slug: string; country: string }>;
  searchParams: Promise<{ page?: string | string[]; sort?: string | string[] }>;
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
  const sort = parseCatalogSort(query.sort, 'popular');

  const [{ total }, stats, territoryGuides] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page,
      itemsPerPage: 24,
      providerTmdbIds: streaming.tmdbIds,
      providerCountryCode: territory.code,
      orderBy: getCatalogSortOrderBy(sort),
    }),
    MovieService.getCatalogStats({
      providerTmdbIds: streaming.tmdbIds,
      providerCountryCode: territory.code,
    }),
    MovieService.getCachedIndexableStreamingTerritoryGuides().catch(() => []),
  ]);
  if (total < MIN_VISIBLE_GUIDE_MOVIES || isPageOutOfRange(page, total, 24)) notFound();

  const guide = buildStreamingTerritoryGuide(streaming, territory, stats, total, page);
  const canonicalBase = streamingTerritoryPath(streaming.slug, territory.slug);
  const isDefaultSort = sort === 'popular';

  const metadata = await SeoService.generateMetadata(
    'StreamingTerritoryGuide',
    `${streaming.slug}/in/${territory.slug}`,
    {
      title: guide.metaTitle,
      description: guide.metaDescription,
      path: pagePath(canonicalBase, page),
      indexable: isDefaultSort && guide.indexable,
    },
  );

  // Reciprocal Google-compliant hreflang across English Tier-1 markets (Page 1, default sort, indexable)
  if (
    page === 1 &&
    isDefaultSort &&
    guide.indexable &&
    ENGLISH_TIER1_HREFLANG_BY_COUNTRY[territory.code]
  ) {
    const languages: Record<string, string> = {};
    for (const [code, localeTag] of Object.entries(ENGLISH_TIER1_HREFLANG_BY_COUNTRY)) {
      const sibling = getTier1StreamingTerritoryByCode(code);
      if (!sibling) continue;
      const isSelf = code === territory.code;
      const isActiveSibling =
        isSelf ||
        territoryGuides.some(
          (entry) =>
            entry.streamingSlug === streaming.slug &&
            entry.countryCode === code &&
            entry.count >= MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
        );
      if (isActiveSibling) {
        languages[localeTag] = absoluteUrl(streamingTerritoryPath(streaming.slug, sibling.slug));
      }
    }
    if (Object.keys(languages).length >= 2) {
      languages['x-default'] = absoluteUrl(`/streaming/${streaming.slug}`);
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

export default async function StreamingTerritoryPage({ params, searchParams }: PageProps) {
  const [{ slug, country }, query] = await Promise.all([params, searchParams]);
  const streaming = getStreamingCatalogItem(slug);
  const territory = getTier1StreamingTerritoryBySlug(country);
  if (!streaming || !territory || !isTier1MultiCountryPlatform(streaming.slug)) {
    notFound();
  }

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const sort = parseCatalogSort(query.sort, 'popular');

  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, territoryGuides, dbLastModified] =
    await Promise.all([
      MovieService.getPublicCatalogPage({
        page: currentPage,
        itemsPerPage,
        providerTmdbIds: streaming.tmdbIds,
        providerCountryCode: territory.code,
        orderBy: getCatalogSortOrderBy(sort),
      }),
      MovieService.getCatalogStats({
        providerTmdbIds: streaming.tmdbIds,
        providerCountryCode: territory.code,
      }),
      GenreService.listGenres(),
      MovieService.getCachedIndexableFacetGuides().catch(() => null),
      MovieService.getCachedIndexableStreamingTerritoryGuides().catch(() => []),
      SeoRepository.getHomepageLastModified().catch(() => null),
    ]);
  if (total < MIN_VISIBLE_GUIDE_MOVIES || isPageOutOfRange(currentPage, total, itemsPerPage)) {
    notFound();
  }

  const guide = buildStreamingTerritoryGuide(streaming, territory, stats, total, currentPage);
  const canonicalBase = streamingTerritoryPath(streaming.slug, territory.slug);

  const territoryOrder = new Map(TIER1_STREAMING_TERRITORIES.map((t, idx) => [t.code, idx]));
  const platformOrder = new Map<string, number>(
    TIER1_MULTI_COUNTRY_PLATFORM_SLUGS.map((p, idx) => [p, idx]),
  );

  // Row 1: Switch streaming platform within the same country
  const sameCountryPlatformPills = territoryGuides
    .filter(
      (entry) =>
        entry.countryCode === territory.code &&
        (entry.streamingSlug === streaming.slug ||
          entry.count >= MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES),
    )
    .sort(
      (a, b) =>
        (platformOrder.get(a.streamingSlug) ?? 999) - (platformOrder.get(b.streamingSlug) ?? 999),
    )
    .flatMap((entry) => {
      const platform = getStreamingCatalogItem(entry.streamingSlug);
      if (!platform) return [];
      return [
        {
          href: streamingTerritoryPath(platform.slug, territory.slug),
          label: platform.label,
          active: platform.slug === streaming.slug,
          count: entry.count,
        },
      ];
    });

  // Row 2: Switch country for the same streaming platform
  const countryPills = [
    {
      href: `/streaming/${streaming.slug}`,
      label: 'Global',
      active: false,
    },
    ...territoryGuides
      .filter(
        (entry) =>
          entry.streamingSlug === streaming.slug &&
          (entry.countryCode === territory.code ||
            entry.count >= MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES),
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
            label: sibling.shortName,
            active: sibling.code === territory.code,
          },
        ];
      }),
  ];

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

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: `In ${territory.shortName}`,
          ariaLabel: `Switch streaming service in ${territory.name}`,
          items: sameCountryPlatformPills,
        },
        {
          label: 'Country',
          ariaLabel: `Switch country for ${streaming.label}`,
          items: countryPills,
        },
        {
          label: 'Sort by',
          ariaLabel: 'Sort movies',
          items: buildCatalogSortPills(canonicalBase, sort, 'popular'),
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`${streaming.label} · ${territory.name} (${territory.code})`}
      title={guide.heading}
      description={guide.intro}
      quickAnswer={guide.quickAnswer}
      path={canonicalBase}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={itemsPerPage}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[
        { name: 'Streaming', path: '/streaming' },
        { name: streaming.label, path: `/streaming/${streaming.slug}` },
      ]}
      facts={[
        { label: 'Territory', value: `${territory.name} (${territory.code})` },
        { label: 'Access model', value: streaming.accessLabel },
        ...catalogInsightFacts(stats),
      ]}
      relatedHeading={`${streaming.label} in other countries & genres`}
      relatedLinks={relatedLinks}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Movies on ${streaming.label} ${territory.shortName}`}
      faqs={guide.faqs}
    />
  );
}
