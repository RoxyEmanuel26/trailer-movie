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
  getAdSupportedProviderTmdbIds,
  getAdSupportedTerritoryBySlug,
} from '@/lib/tier1-hubs';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { siteConfig } from '@/lib/site-config';
import { catalogInsightFacts } from '@/lib/catalog-insights';

interface PageProps {
  params: Promise<{ country: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ country }, query] = await Promise.all([params, searchParams]);
  const territory = getAdSupportedTerritoryBySlug(country);
  if (!territory) notFound();

  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const providerTmdbIds = getAdSupportedProviderTmdbIds();
  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    providerTmdbIds,
    providerCountryCode: territory.code,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  });
  if (total === 0 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const fullTitle = `Ad-Supported Legal Movies in ${territory.shortName} (${year})`;
  const title =
    fullTitle.length <= 48 ? fullTitle : `Ad-Supported Movies in ${territory.shortName} (${year})`;
  const serviceSample = territory.featuredServices.slice(0, 4).join(', ');
  const description = `Browse ${total.toLocaleString('en-US')} licensed ad-supported & library movies in ${territory.name} (${serviceSample}) with official trailers & ratings.`;

  const baseMeta = await SeoService.generateMetadata(
    'StreamingAdSupportedTerritory',
    territory.slug,
    {
      title,
      description,
      path: pagePath(`/streaming/ad-supported/in/${territory.slug}`, page),
      indexable: total >= 10,
    },
  );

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

export default async function AdSupportedTerritoryPage({ params, searchParams }: PageProps) {
  const [{ country }, query] = await Promise.all([params, searchParams]);
  const territory = getAdSupportedTerritoryBySlug(country);
  if (!territory) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const providerTmdbIds = getAdSupportedProviderTmdbIds();
  const [{ data: movies, total }, stats, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      providerTmdbIds,
      providerCountryCode: territory.code,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      providerTmdbIds,
      providerCountryCode: territory.code,
    }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const topNames = movies.slice(0, 3).map((m) => m.title).join(', ');
  const serviceList = territory.featuredServices.join(', ');
  const quickAnswer = `MovieFlix tracks ${total.toLocaleString('en-US')} licensed ad-supported and public library films in ${territory.name} (${year}) across ${serviceList}${topNames ? `, led by ${topNames}` : ''}. Open any film page to preview its official YouTube trailer and verify local availability.`;

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Country',
          ariaLabel: 'Switch ad-supported streaming country',
          items: [
            { href: '/streaming/ad-supported', label: 'Global' },
            ...AD_SUPPORTED_TERRITORIES.map((t) => ({
              href: `/streaming/ad-supported/in/${t.slug}`,
              label: t.shortName,
              active: t.slug === territory.slug,
            })),
          ],
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`Ad-Supported & Library Streaming · ${territory.shortName} (${year})`}
      title={`Ad-supported legal movies in ${territory.name}`}
      description={`Licensed movies available across ad-supported streaming platforms and public library or broadcaster services in ${territory.name} (${serviceList}), complete with official YouTube trailers, cast credits, and ratings.`}
      quickAnswer={quickAnswer}
      path={`/streaming/ad-supported/in/${territory.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[
        { name: 'Streaming', path: '/streaming' },
        { name: 'Ad-Supported', path: '/streaming/ad-supported' },
      ]}
      facts={[
        { label: 'Region', value: territory.shortName },
        { label: 'Services', value: territory.featuredServices.slice(0, 4).join(', ') },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Ad-Supported Legal Movies in ${territory.shortName}`}
      relatedHeading="Compare other countries & streaming hubs"
      relatedLinks={[
        { href: '/streaming/ad-supported', label: 'Global ad-supported streaming' },
        ...AD_SUPPORTED_TERRITORIES.filter((t) => t.slug !== territory.slug).map((t) => ({
          href: `/streaming/ad-supported/in/${t.slug}`,
          label: `Ad-supported movies in ${t.shortName}`,
        })),
        { href: `/streaming/netflix/in/${territory.slug}`, label: `Netflix ${territory.shortName}` },
        { href: `/streaming/prime-video/in/${territory.slug}`, label: `Prime Video ${territory.shortName}` },
      ]}
      faqs={[
        {
          question: `Which licensed ad-supported movie services operate in ${territory.name}?`,
          answer: `Major licensed ad-supported and public library or broadcaster services tracked in ${territory.name} include ${serviceList}. Every film page links directly to official provider storefronts and embeds official YouTube trailers.`,
        },
      ]}
    />
  );
}
