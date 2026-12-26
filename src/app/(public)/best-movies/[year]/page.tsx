import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { listAnnualHubYears, parseAnnualHubYear } from '@/lib/tier1-hubs';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';

interface PageProps {
  params: Promise<{ year: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ year: rawYear }, query] = await Promise.all([params, searchParams]);
  const year = parseAnnualHubYear(rawYear);
  if (!year) notFound();

  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    releaseYear: year,
    minimumVotes: 50,
    orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }],
  });
  if (total < 3 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  return SeoService.generateMetadata('BestMoviesYear', String(year), {
    title: `Best Movies of ${year}: Top Rated & Trailers`,
    description: `Compare ${total.toLocaleString('en-US')} highest-rated movies of ${year} (50+ verified votes) with official YouTube trailers, runtimes, age ratings & streaming guides.`,
    path: pagePath(`/best-movies/${year}`, page),
    indexable: total >= 5,
  });
}

export default async function BestMoviesYearPage({ params, searchParams }: PageProps) {
  const [{ year: rawYear }, query] = await Promise.all([params, searchParams]);
  const year = parseAnnualHubYear(rawYear);
  if (!year) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const [{ data: movies, total }, stats, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      releaseYear: year,
      minimumVotes: 50,
      orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({ releaseYear: year, minimumVotes: 50 }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total < 3 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const decadeSlug = `${Math.floor(year / 10) * 10}s`;
  const top3 = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `${total.toLocaleString('en-US')} movies released in ${year} meet MovieFlix's 50+ audience vote quality bar, led by ${top3}. Compare audience scores, age ratings, runtimes, official trailers, and licensed streaming guides below.`;

  const allYears = listAnnualHubYears().slice(0, 12);
  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Year',
          ariaLabel: 'Switch top-rated year',
          items: allYears.map((y) => ({
            href: `/best-movies/${y}`,
            label: String(y),
            active: y === year,
          })),
        },
        {
          label: 'Views',
          ariaLabel: `${year} film charts`,
          items: [
            { href: `/best-movies/${year}`, label: `Top Rated ${year}`, active: true },
            { href: `/box-office/${year}`, label: `${year} Box Office` },
            { href: `/year/${year}`, label: `All ${year} Releases` },
            { href: `/decade/${decadeSlug}`, label: `${decadeSlug} Archive` },
          ],
        },
      ]}
    />
  );

  return (
    <CatalogPage
      eyebrow={`Top Rated Annual Leaderboard · ${year}`}
      title={`Best movies of ${year}`}
      description={`Highest-rated feature films released in ${year} with at least 50 verified audience votes, paired with official YouTube trailers, cast credits, and regional streaming availability.`}
      quickAnswer={quickAnswer}
      path={`/best-movies/${year}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      breadcrumbs={[
        { name: 'Years', path: '/years' },
        { name: String(year), path: `/year/${year}` },
      ]}
      facts={[
        { label: 'Release year', value: String(year) },
        { label: 'Eligibility', value: '50+ verified audience votes' },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} Highest-Rated Movies of ${year}`}
      relatedHeading={`Explore more ${year} charts & decades`}
      relatedLinks={[
        { href: `/box-office/${year}`, label: `${year} worldwide box office` },
        { href: `/year/${year}`, label: `All ${year} movies` },
        { href: `/decade/${decadeSlug}`, label: `Best ${decadeSlug} movies` },
        { href: '/popular/top-rated', label: 'Top rated movies of all time' },
        ...(year > 2000 ? [{ href: `/best-movies/${year - 1}`, label: `Best movies of ${year - 1}` }] : []),
      ]}
      faqs={[
        {
          question: `What are the highest-rated movies of ${year}?`,
          answer: top3
            ? `Top-rated ${year} releases on MovieFlix include ${top3}, chosen from ${total.toLocaleString('en-US')} qualifying films with at least 50 recorded audience votes.`
            : `Every film in this ${year} leaderboard carries at least 50 verified audience votes so ratings remain statistically credible.`,
        },
        {
          question: `Where can I compare ${year} box office earnings alongside audience ratings?`,
          answer: `Open our ${year} Worldwide Box Office chart (/box-office/${year}) to compare reported theatrical revenue, production budgets, and return-on-budget multiples for ${year} releases.`,
        },
      ]}
    />
  );
}
