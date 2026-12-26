import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { getStreamingCatalogItem } from '@/lib/streaming-catalog';
import { isTopTier1StreamingPlatform } from '@/lib/tier1-hubs';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const platform = getStreamingCatalogItem(slug);
  if (!platform || !isTopTier1StreamingPlatform(platform.slug)) notFound();

  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    providerTmdbIds: platform.tmdbIds,
    latestReleasesOnly: true,
    orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
  });
  if (total < 3 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const fullTitle = `New Movies on ${platform.label} (${year}) & Trailers`;
  const title = fullTitle.length <= 48 ? fullTitle : `New Movies on ${platform.label} (${year})`;
  const description = `Discover ${total.toLocaleString('en-US')} newest movie releases on ${platform.label} (${year}), ordered latest-first with official YouTube trailers, casts & ratings.`;

  return SeoService.generateMetadata('StreamingNewCatalog', platform.slug, {
    title,
    description,
    path: pagePath(`/streaming/${platform.slug}/new`, page),
    indexable: total >= 5,
  });
}

export default async function StreamingNewReleasesPage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const platform = getStreamingCatalogItem(slug);
  if (!platform || !isTopTier1StreamingPlatform(platform.slug)) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const [{ data: movies, total }, stats, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      providerTmdbIds: platform.tmdbIds,
      latestReleasesOnly: true,
      orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      providerTmdbIds: platform.tmdbIds,
      latestReleasesOnly: true,
    }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total < 3 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const topNames = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `Browse ${total.toLocaleString('en-US')} newest movies listed on ${platform.label} (${year}), ordered latest release date first${topNames ? `, starting with ${topNames}` : ''}. Preview official YouTube trailers and verify regional availability below.`;

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'View',
          ariaLabel: `${platform.label} views`,
          items: [
            { href: `/streaming/${platform.slug}`, label: `All ${platform.label}` },
            { href: `/streaming/${platform.slug}/new`, label: 'Newest Releases', active: true },
            { href: `/streaming/${platform.slug}/top-rated`, label: 'Top Rated' },
          ],
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`New Releases · ${platform.label} (${year})`}
      title={`New movies on ${platform.label}`}
      description={`Latest movie releases listed across licensed ${platform.label} catalogs, ordered newest-first with official YouTube trailers, runtimes, age ratings, and cast credits.`}
      quickAnswer={quickAnswer}
      path={`/streaming/${platform.slug}/new`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[
        { name: 'Streaming', path: '/streaming' },
        { name: platform.label, path: `/streaming/${platform.slug}` },
      ]}
      facts={[
        { label: 'Order', value: 'Newest releases first' },
        { label: 'Access model', value: platform.accessLabel },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Newest Movies on ${platform.label} (${year})`}
      relatedHeading={`More ${platform.label} guides`}
      relatedLinks={[
        { href: `/streaming/${platform.slug}`, label: `All ${platform.label} movies` },
        { href: `/streaming/${platform.slug}/top-rated`, label: `Top rated on ${platform.label}` },
        { href: '/popular/latest-releases', label: 'All latest movie releases' },
        { href: '/in-theaters', label: 'Now playing in theaters' },
        { href: '/streaming/ad-supported', label: 'Ad-supported legal streaming' },
      ]}
      faqs={[
        {
          question: `What are the newest movies on ${platform.label} right now (${year})?`,
          answer: topNames
            ? `Recent additions and new releases tracked on ${platform.label} include ${topNames}, among ${total.toLocaleString('en-US')} released titles listed on MovieFlix.`
            : `MovieFlix sorts ${platform.label} releases newest-first and refreshes catalog availability daily from verified JustWatch regional feeds.`,
        },
        {
          question: `Does ${platform.label} release the same new movies in every country?`,
          answer: `No. Regional licensing windows differ across the US, UK, Canada, Australia, Europe, Japan, and South Korea. Open any film page to confirm licensed subscription, rental, or purchase availability in your country.`,
        },
      ]}
    />
  );
}
