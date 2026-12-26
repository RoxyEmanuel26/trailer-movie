import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { CatalogFilterBar } from '@/components/public/CatalogFilterBar';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import {
  buildUpcomingHubFaqs,
  formatReleaseCountdown,
  formatUpcomingDateShort,
  formatUpcomingMonthName,
  upcomingMonthPath,
} from '@/lib/upcoming-guides';

interface PageProps {
  params: Promise<{ year: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 1800;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ year: rawYear }, query, upcomingYears] = await Promise.all([
    params,
    searchParams,
    MovieService.listUpcomingReleaseYears(),
  ]);
  const year = Number(rawYear);
  if (
    !/^\d{4}$/.test(rawYear) ||
    !Number.isInteger(year) ||
    !upcomingYears.some((entry) => entry.year === year)
  ) {
    notFound();
  }

  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    releaseYear: year,
    upcomingOnly: true,
    orderBy: [{ releaseDate: 'asc' }, { popularity: 'desc' }, { id: 'asc' }],
  });
  if (isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  return SeoService.generateMetadata('UpcomingCatalog', rawYear, {
    title: `Upcoming ${year} Movies: Dates & Trailers`,
    description: `Track ${total.toLocaleString('en-US')} upcoming ${year} theatrical releases with official YouTube trailers, confirmed dates, countdowns & cast across US, EU & Asia.`,
    path: pagePath(`/upcoming/${year}`, page),
    indexable: total >= 3,
  });
}

export default async function UpcomingYearPage({ params, searchParams }: PageProps) {
  const [{ year: rawYear }, query, upcomingYears, upcomingMonths] = await Promise.all([
    params,
    searchParams,
    MovieService.listUpcomingReleaseYears(),
    MovieService.listUpcomingReleaseMonths().catch(() => []),
  ]);
  const year = Number(rawYear);
  if (
    !/^\d{4}$/.test(rawYear) ||
    !Number.isInteger(year) ||
    !upcomingYears.some((entry) => entry.year === year)
  ) {
    notFound();
  }

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const [{ data: movies, total }, stats] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      releaseYear: year,
      upcomingOnly: true,
      orderBy: [{ releaseDate: 'asc' }, { popularity: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({ releaseYear: year, upcomingOnly: true }),
  ]);

  if (isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const highlights = stats.highlights.length
    ? stats.highlights.map((h) => h.title)
    : movies.slice(0, 4).map((m) => m.title);

  const monthsInYear = upcomingMonths.filter((entry) => entry.year === year);

  const headerControls = (
    <CatalogFilterBar
      rows={[
        {
          label: 'Year',
          ariaLabel: 'Switch upcoming release year',
          items: [
            { href: '/upcoming', label: 'All Upcoming' },
            ...upcomingYears.map((entry) => ({
              href: `/upcoming/${entry.year}`,
              label: `${entry.year}`,
              active: entry.year === year,
              count: entry.count,
            })),
          ],
        },
        ...(monthsInYear.length > 0
          ? [
              {
                label: 'Month',
                ariaLabel: `Browse ${year} upcoming releases by month`,
                items: monthsInYear.map((entry) => ({
                  href: upcomingMonthPath(entry.year, entry.month),
                  label: formatUpcomingMonthName(entry.month),
                  count: entry.count,
                })),
              },
            ]
          : []),
      ]}
    />
  );

  const relatedLinks = [
    { href: '/upcoming', label: 'All Upcoming Movies' },
    { href: '/in-theaters', label: 'Movies in Theaters Now' },
    ...monthsInYear.slice(0, 6).map((entry) => ({
      href: upcomingMonthPath(entry.year, entry.month),
      label: `${formatUpcomingMonthName(entry.month)} ${entry.year} Releases`,
      count: entry.count,
    })),
    ...upcomingYears
      .filter((entry) => entry.year !== year)
      .map((entry) => ({
        href: `/upcoming/${entry.year}`,
        label: `Upcoming ${entry.year} Movies`,
        count: entry.count,
      })),
    { href: `/year/${year}`, label: `Complete ${year} Catalog` },
    { href: '/tonight', label: 'Movie Night Picker' },
  ];

  const yearEntry = upcomingYears.find((entry) => entry.year === year);
  const quickAnswer = `${total.toLocaleString('en-US')} upcoming movies are currently scheduled for ${year}${highlights.length > 0 ? `, led by ${highlights.slice(0, 3).join(', ')}` : ''}. Ordered chronologically by theatrical release date with verified YouTube trailers and countdowns.`;

  return (
    <CatalogPage
      eyebrow="Upcoming release calendar"
      title={`Upcoming ${year} Movies & Official Trailers`}
      description={`Track ${total.toLocaleString('en-US')} upcoming ${year} theatrical releases ordered chronologically, with official YouTube trailers, release dates, countdowns, and confirmed cast.`}
      quickAnswer={quickAnswer}
      path={`/upcoming/${year}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      itemListOrder="ascending"
      getCardBadge={(movie) =>
        formatReleaseCountdown(movie.releaseDate) || formatUpcomingDateShort(movie.releaseDate)
      }
      headerControls={headerControls}
      dateModified={yearEntry?.updatedAt ? yearEntry.updatedAt.toISOString() : undefined}
      breadcrumbs={[{ name: 'Upcoming Movies', path: '/upcoming' }]}
      facts={[
        { label: 'Release year', value: String(year) },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Next ${Math.min(10, movies.length)} Upcoming ${year} Movies`}
      relatedHeading="Explore upcoming & release guides"
      relatedLinks={relatedLinks}
      faqs={buildUpcomingHubFaqs({ total, year, highlights })}
    />
  );
}
