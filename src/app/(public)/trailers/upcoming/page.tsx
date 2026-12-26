import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { formatReleaseCountdown, formatUpcomingDateShort } from '@/lib/upcoming-guides';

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
    upcomingOnly: true,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }, { id: 'asc' }],
  });
  if (total === 0 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  return SeoService.generateMetadata('Page', 'trailers-upcoming', {
    title: `Upcoming Movie Trailers (${year}–${year + 1})`,
    description: `Watch ${total.toLocaleString('en-US')} most anticipated upcoming movie trailers (${year}–${year + 1}) ranked by audience buzz, with official YouTube previews & countdowns.`,
    path: pagePath('/trailers/upcoming', page),
    indexable: total > 0,
  });
}

export default async function UpcomingTrailersHubPage({ searchParams }: PageProps) {
  const currentPage = parseStrictPage((await searchParams).page);
  if (!currentPage) notFound();

  const [{ data: movies, total }, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      upcomingOnly: true,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }, { id: 'asc' }],
    }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const top3 = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `Track ${total.toLocaleString('en-US')} upcoming theatrical and streaming movies with confirmed official YouTube trailers (${year}–${year + 1})${top3 ? `, led by ${top3}` : ''}. Ranked by global audience anticipation with theatrical countdown badges.`;

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Trailers',
          ariaLabel: 'Switch trailer feed',
          items: [
            { href: '/trailers', label: 'Latest Official Trailers' },
            { href: '/trailers/upcoming', label: 'Upcoming Trailers', active: true },
            { href: '/upcoming', label: 'Release Calendar' },
            { href: '/in-theaters', label: 'In Theaters Now' },
          ],
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`Most Anticipated Previews · ${year}–${year + 1}`}
      title="Upcoming movie trailers"
      description="Preview the highest-buzz upcoming theatrical trailers ranked by worldwide audience anticipation, with confirmed release dates, countdowns, and official YouTube embeds."
      quickAnswer={quickAnswer}
      path="/trailers/upcoming"
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[{ name: 'Trailers', path: '/trailers' }]}
      getCardBadge={(movie) =>
        formatReleaseCountdown(movie.releaseDate) || formatUpcomingDateShort(movie.releaseDate)
      }
      facts={[
        { label: 'Ranking', value: 'Most anticipated first' },
        { label: 'Trailers', value: 'Verified YouTube embeds' },
        { label: 'Scope', value: 'US, Europe & Asia releases' },
      ]}
      showSummaryTable
      summaryTableTitle={`Most Anticipated Upcoming Trailers (${year}–${year + 1})`}
      relatedHeading="Explore release calendars & charts"
      relatedLinks={[
        { href: '/trailers', label: 'Latest official movie trailers' },
        { href: '/upcoming', label: 'Chronological upcoming release calendar' },
        { href: '/in-theaters', label: 'Now playing in theaters' },
        { href: '/popular/trending', label: 'Trending movies today' },
      ]}
      faqs={[
        {
          question: `How are upcoming movie trailers ranked on this page?`,
          answer:
            'Upcoming releases with verified official YouTube trailers are ordered by global audience anticipation and popularity, pairing each film with a live theatrical release countdown.',
        },
      ]}
    />
  );
}
