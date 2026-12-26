import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import {
  AD_SUPPORTED_TERRITORIES,
  buildAdSupportedHreflangAlternates,
  getAdSupportedPlatforms,
  getAdSupportedProviderTmdbIds,
} from '@/lib/tier1-hubs';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { siteConfig } from '@/lib/site-config';
import { catalogInsightFacts } from '@/lib/catalog-insights';

interface PageProps {
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const query = await searchParams;
  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const providerTmdbIds = getAdSupportedProviderTmdbIds();
  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    providerTmdbIds,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  });
  if (total === 0 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const baseMeta = await SeoService.generateMetadata('Page', 'streaming-ad-supported', {
    title: `Ad-Supported Legal Streaming Movies (${year})`,
    description: `Browse ${total.toLocaleString('en-US')} movies on licensed ad-supported & public library platforms (Tubi, Pluto TV, Roku, Plex, Kanopy, BBC iPlayer, ITVX) with trailers.`,
    path: pagePath('/streaming/ad-supported', page),
    indexable: total >= 10,
  });

  return page === 1
    ? {
        ...baseMeta,
        alternates: {
          ...baseMeta.alternates,
          languages: buildAdSupportedHreflangAlternates(siteConfig.url),
        },
      }
    : baseMeta;
}

export default async function AdSupportedStreamingPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const providerTmdbIds = getAdSupportedProviderTmdbIds();
  const platforms = getAdSupportedPlatforms();
  const [{ data: movies, total }, stats, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      providerTmdbIds,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({ providerTmdbIds }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const topNames = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `MovieFlix tracks ${total.toLocaleString('en-US')} licensed films across ad-supported streaming services and public library or broadcaster catalogs (${year}), including Tubi, Pluto TV, The Roku Channel, Plex, Kanopy, Hoopla, BBC iPlayer, ITVX, Channel 4, and SBS On Demand${topNames ? ` — led by ${topNames}` : ''}.`;

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Country',
          ariaLabel: 'Filter ad-supported legal streaming by country',
          items: [
            { href: '/streaming/ad-supported', label: 'Global', active: true },
            ...AD_SUPPORTED_TERRITORIES.map((t) => ({
              href: `/streaming/ad-supported/in/${t.slug}`,
              label: t.shortName,
            })),
          ],
        },
        {
          label: 'Services',
          ariaLabel: 'Browse individual ad-supported and library platforms',
          items: platforms.map((p) => ({
            href: `/streaming/${p.slug}`,
            label: p.label,
          })),
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`Licensed Ad-Supported & Library Streaming · ${year}`}
      title="Ad-supported legal streaming movies"
      description="Discover movies available through 100% licensed ad-supported streaming platforms (Tubi, Pluto TV, The Roku Channel, Plex), public library services (Kanopy, Hoopla), and national public broadcasters (BBC iPlayer, ITVX, Channel 4, SBS On Demand)."
      quickAnswer={quickAnswer}
      path="/streaming/ad-supported"
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[{ name: 'Streaming', path: '/streaming' }]}
      facts={[
        { label: 'Access model', value: 'Licensed ad-supported & library' },
        { label: 'Platforms tracked', value: `${platforms.length} verified services` },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Ad-Supported & Library Streaming Movies (${year})`}
      relatedHeading="Explore ad-supported streaming by country & platform"
      relatedLinks={[
        ...AD_SUPPORTED_TERRITORIES.map((t) => ({
          href: `/streaming/ad-supported/in/${t.slug}`,
          label: `Ad-supported legal movies in ${t.shortName}`,
        })),
        ...platforms.slice(0, 6).map((p) => ({
          href: `/streaming/${p.slug}`,
          label: `${p.label} movies`,
        })),
        { href: '/streaming', label: 'All streaming platforms' },
      ]}
      faqs={[
        {
          question: 'Which licensed ad-supported and public library movie services are included here?',
          answer:
            'This guide combines official JustWatch-attributed availability from Tubi, Pluto TV, The Roku Channel, Plex, Kanopy, Hoopla, BBC iPlayer, ITVX, Channel 4, and SBS On Demand. MovieFlix does not host full movies.',
        },
        {
          question: 'Do ad-supported and library catalogs vary between the US, UK, Canada, and Australia?',
          answer:
            'Yes. Select your country above to view region-verified catalogs — for example BBC iPlayer, ITVX, and Channel 4 in the UK, SBS On Demand in Australia, or Tubi, Kanopy, and The Roku Channel in North America.',
        },
      ]}
    />
  );
}
