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
    minimumVotes: 50,
    orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }],
  });
  if (total < 3 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const fullTitle = `Top Rated Movies on ${platform.label} (${year})`;
  const title = fullTitle.length <= 48 ? fullTitle : `Best Rated ${platform.label} Movies`;
  const description = `Compare ${total.toLocaleString('en-US')} highest-rated movies on ${platform.label} (${year}, 50+ audience votes) with official YouTube trailers, runtimes & cast guides.`;

  return SeoService.generateMetadata('StreamingTopRatedCatalog', platform.slug, {
    title,
    description,
    path: pagePath(`/streaming/${platform.slug}/top-rated`, page),
    indexable: total >= 5,
  });
}

export default async function StreamingTopRatedPage({ params, searchParams }: PageProps) {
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
      minimumVotes: 50,
      orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      providerTmdbIds: platform.tmdbIds,
      minimumVotes: 50,
    }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total < 3 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const topNames = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `${total.toLocaleString('en-US')} movies on ${platform.label} meet MovieFlix's 50+ audience vote quality bar (${year})${topNames ? `, led by ${topNames}` : ''}. Compare audience scores, age ratings, runtimes, and official YouTube trailers below.`;

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'View',
          ariaLabel: `${platform.label} views`,
          items: [
            { href: `/streaming/${platform.slug}`, label: `All ${platform.label}` },
            { href: `/streaming/${platform.slug}/new`, label: 'Newest Releases' },
            { href: `/streaming/${platform.slug}/top-rated`, label: 'Top Rated', active: true },
          ],
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`Top Rated · ${platform.label} (${year})`}
      title={`Top rated movies on ${platform.label}`}
      description={`Critically acclaimed and highest-scoring movies listed on ${platform.label} with at least 50 verified audience votes, paired with official YouTube trailers and cast guides.`}
      quickAnswer={quickAnswer}
      path={`/streaming/${platform.slug}/top-rated`}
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
        { label: 'Eligibility', value: '50+ audience votes' },
        { label: 'Access model', value: platform.accessLabel },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Highest-Rated Movies on ${platform.label} (${year})`}
      relatedHeading={`More ${platform.label} guides`}
      relatedLinks={[
        { href: `/streaming/${platform.slug}`, label: `All ${platform.label} movies` },
        { href: `/streaming/${platform.slug}/new`, label: `New releases on ${platform.label}` },
        { href: '/popular/top-rated', label: 'Top rated movies of all time' },
        { href: '/streaming', label: 'All streaming platforms' },
      ]}
      faqs={[
        {
          question: `What are the highest-rated movies on ${platform.label} (${year})?`,
          answer: topNames
            ? `Leading top-rated films tracked on ${platform.label} include ${topNames}, selected from ${total.toLocaleString('en-US')} titles with at least 50 verified audience votes.`
            : `Every title in this chart carries at least 50 audience votes so small-sample outliers do not distort the ${platform.label} leaderboard.`,
        },
        {
          question: `How does MovieFlix rank top-rated movies on ${platform.label}?`,
          answer: `We require at least 50 recorded audience votes before ranking films by audience score and vote volume, ensuring established classics and acclaimed modern releases surface cleanly.`,
        },
      ]}
    />
  );
}
