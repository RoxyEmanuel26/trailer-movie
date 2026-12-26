import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';

interface PageProps {
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 1800;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const page = parseStrictPage((await searchParams).page);
  if (!page) notFound();

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    latestReleasesOnly: true,
    orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
  });
  if (total === 0 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  return SeoService.generateMetadata('Page', 'trailers', {
    title: `Official Movie Trailers (${year}): New Releases`,
    description: `Preview the newest official YouTube movie trailers (${year}) for theatrical and streaming releases with instant playback, cast credits, runtimes & ratings.`,
    path: pagePath('/trailers', page),
    indexable: total > 0,
  });
}

export default async function OfficialTrailersHubPage({ searchParams }: PageProps) {
  const currentPage = parseStrictPage((await searchParams).page);
  if (!currentPage) notFound();

  const [{ data: movies, total }, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      latestReleasesOnly: true,
      orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }, { id: 'asc' }],
    }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const top3 = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `Preview official HD YouTube movie trailers (${year}) for ${total.toLocaleString('en-US')} quality-verified films${top3 ? `, including ${top3}` : ''}. Click the play icon on any poster for instant preview or open the movie guide for full cast and licensed streaming options.`;

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Trailers',
          ariaLabel: 'Switch trailer feed',
          items: [
            { href: '/trailers', label: 'Latest Official Trailers', active: true },
            { href: '/trailers/upcoming', label: 'Upcoming Trailers' },
            { href: '/in-theaters', label: 'In Theaters Now' },
            { href: '/popular/trending', label: 'Trending Today' },
          ],
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`Official YouTube Previews · ${year}`}
      title={`Official movie trailers (${year})`}
      description="Watch the newest official studio movie trailers embedded directly from YouTube. Every listing includes instant quick-preview playback, verified release dates, age ratings, runtimes, cast credits, and licensed regional streaming availability."
      quickAnswer={quickAnswer}
      path="/trailers"
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      facts={[
        { label: 'Playback source', value: '100% official YouTube embeds' },
        { label: 'Policy', value: 'Promotional trailers only (non-hosting)' },
        { label: 'Refresh cadence', value: 'Updated daily' },
      ]}
      showSummaryTable
      summaryTableTitle={`Latest Official Movie Trailers (${year})`}
      relatedHeading="Keep exploring trailers & release calendars"
      relatedLinks={[
        { href: '/trailers/upcoming', label: `Upcoming ${year} movie trailers` },
        { href: '/in-theaters', label: 'Movies playing in theaters now' },
        { href: '/popular/trending', label: 'Trending movies today' },
        { href: '/upcoming', label: 'Upcoming release calendar' },
        { href: '/streaming/netflix/new', label: 'New movies on Netflix' },
      ]}
      faqs={[
        {
          question: `Where do MovieFlix's ${year} movie trailers come from?`,
          answer:
            'Every trailer on MovieFlix is embedded directly from official YouTube video channels governed by YouTube Content ID. MovieFlix does not host or mirror full-length feature films.',
        },
        {
          question: 'How can I preview a trailer quickly without leaving the catalog?',
          answer:
            'Click the play button in the bottom-right corner of any movie poster to launch the instant trailer modal, or open the film page for full cast credits, teasers, featurettes, and licensed streaming links.',
        },
      ]}
    />
  );
}
