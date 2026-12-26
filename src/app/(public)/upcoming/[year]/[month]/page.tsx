import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { CatalogPage } from '@/components/public/CatalogPage';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import {
  buildUpcomingHubFaqs,
  formatReleaseCountdown,
  formatUpcomingDateShort,
  formatUpcomingMonthName,
  parseUpcomingMonthSlug,
  upcomingMonthPath,
} from '@/lib/upcoming-guides';

interface Props {
  params: Promise<{ year: string; month: string }>;
}

// Pure path-only dynamic route -> True Next.js 16 On-Demand ISR (`●`)
export const revalidate = 1800;

export async function generateStaticParams() {
  return [];
}

function parseMonthWindow(rawYear: string, rawMonth: string) {
  if (!/^\d{4}$/.test(rawYear)) return null;
  const year = Number(rawYear);
  const currentYear = new Date().getUTCFullYear();
  if (year < currentYear || year > currentYear + 3) return null;

  const month = parseUpcomingMonthSlug(rawMonth);
  if (!month) return null;

  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  const now = new Date();
  if (end.getTime() <= now.getTime()) return null;

  return {
    year,
    month,
    monthName: formatUpcomingMonthName(month),
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    path: upcomingMonthPath(year, month),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { year: rawYear, month: rawMonth } = await params;
  const win = parseMonthWindow(rawYear, rawMonth);
  if (!win) notFound();

  const { data, total } = await MovieService.getPublicCatalogPage({
    page: 1,
    itemsPerPage: 48,
    upcomingOnly: true,
    releaseDateGte: win.startIso,
    releaseDateLt: win.endIso,
    orderBy: [{ releaseDate: 'asc' }, { popularity: 'desc' }, { id: 'asc' }],
  });
  if (total < 3) notFound();

  const top2 = data
    .slice(0, 2)
    .map((m) => m.title)
    .join(' & ');

  return SeoService.generateMetadata('UpcomingCatalog', `${win.year}-${String(win.month).padStart(2, '0')}`, {
    title: `New Movies: ${win.monthName} ${win.year} Releases`,
    description: `Track ${total} confirmed ${win.monthName} ${win.year} movie releases${top2 ? `, led by ${top2}` : ''}. Official YouTube trailers, release dates, cast & countdowns.`,
    path: win.path,
  });
}

export default async function UpcomingMonthPage({ params }: Props) {
  const { year: rawYear, month: rawMonth } = await params;
  const win = parseMonthWindow(rawYear, rawMonth);
  if (!win) notFound();

  const [{ data, total }, activeMonths] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: 1,
      itemsPerPage: 48,
      upcomingOnly: true,
      releaseDateGte: win.startIso,
      releaseDateLt: win.endIso,
      orderBy: [{ releaseDate: 'asc' }, { popularity: 'desc' }, { id: 'asc' }],
    }),
    MovieService.listUpcomingReleaseMonths(),
  ]);
  if (total < 3) notFound();

  const currentIdx = activeMonths.findIndex(
    (entry) => entry.year === win.year && entry.month === win.month,
  );
  const prevMonth = currentIdx > 0 ? activeMonths[currentIdx - 1] : null;
  const nextMonth =
    currentIdx >= 0 && currentIdx + 1 < activeMonths.length
      ? activeMonths[currentIdx + 1]
      : null;

  const highlights = data.slice(0, 4).map((movie) => movie.title);
  const latestUpdated = activeMonths[currentIdx]?.updatedAt ?? null;
  const quickAnswer = `${total.toLocaleString('en-US')} confirmed movies are scheduled to release in ${win.monthName} ${win.year}${highlights.length > 0 ? `, led by ${highlights.slice(0, 3).join(', ')}` : ''}. Every title below includes an official studio YouTube trailer and theatrical schedule.`;

  const headerControls = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {prevMonth ? (
            <Link
              href={upcomingMonthPath(prevMonth.year, prevMonth.month)}
              prefetch={false}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-card/60 px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:text-sm"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>
                {formatUpcomingMonthName(prevMonth.month)} {prevMonth.year}
              </span>
            </Link>
          ) : null}
          {nextMonth ? (
            <Link
              href={upcomingMonthPath(nextMonth.year, nextMonth.month)}
              prefetch={false}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-card/60 px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:text-sm"
            >
              <span>
                {formatUpcomingMonthName(nextMonth.month)} {nextMonth.year}
              </span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
        <Link
          href={`/upcoming/${win.year}`}
          prefetch={false}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 sm:min-h-10 sm:text-sm"
        >
          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Full {win.year} Calendar</span>
        </Link>
      </div>

      {activeMonths.length > 1 ? (
        <HorizontalScrollRail ariaLabel="Jump to release month" className="w-full" trackClassName="gap-2 pb-1">
          {activeMonths.slice(0, 14).map((m) => {
            const active = m.year === win.year && m.month === win.month;
            return (
              <Link
                key={`${m.year}-${m.month}`}
                href={upcomingMonthPath(m.year, m.month)}
                prefetch={false}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card/60 text-foreground hover:border-primary/45 hover:text-primary'
                }`}
              >
                <span>
                  {formatUpcomingMonthName(m.month).slice(0, 3)} {m.year}
                </span>
                <span className={active ? 'text-primary-foreground/80' : 'text-muted-foreground'}>
                  ({m.count})
                </span>
              </Link>
            );
          })}
        </HorizontalScrollRail>
      ) : null}
    </div>
  );

  return (
    <CatalogPage
      eyebrow={`Monthly Release Calendar · ${win.monthName} ${win.year}`}
      title={`New movies coming out in ${win.monthName} ${win.year}`}
      description={`Chronological ${win.monthName} ${win.year} movie release schedule across the US, UK, Europe, and Asia. Preview official YouTube trailers, check confirmed release dates, and follow theatrical countdowns.`}
      quickAnswer={quickAnswer}
      path={win.path}
      movies={data}
      totalMovies={total}
      currentPage={1}
      itemsPerPage={48}
      hidePagination
      breadcrumbs={[
        { name: 'Upcoming', path: '/upcoming' },
        { name: String(win.year), path: `/upcoming/${win.year}` },
      ]}
      dateModified={latestUpdated ? latestUpdated.toISOString() : null}
      itemListOrder="ascending"
      showSummaryTable
      summaryTableTitle={`Confirmed ${win.monthName} ${win.year} Movie Release Schedule`}
      headerControls={headerControls}
      getCardBadge={(movie) =>
        formatUpcomingDateShort(movie.releaseDate) ||
        formatReleaseCountdown(movie.releaseDate) ||
        `${win.monthName.slice(0, 3)} ${win.year}`
      }
      facts={[
        { label: 'Release window', value: `${win.monthName} ${win.year}` },
        { label: 'Confirmed films', value: total.toLocaleString('en-US') },
        { label: 'Order', value: 'Chronological release date' },
        { label: 'Official trailers', value: '100% verified YouTube embeds' },
      ]}
      relatedHeading="Explore adjacent release calendars"
      relatedLinks={[
        ...(prevMonth
          ? [
              {
                href: upcomingMonthPath(prevMonth.year, prevMonth.month),
                label: `${formatUpcomingMonthName(prevMonth.month)} ${prevMonth.year} releases`,
              },
            ]
          : []),
        ...(nextMonth
          ? [
              {
                href: upcomingMonthPath(nextMonth.year, nextMonth.month),
                label: `${formatUpcomingMonthName(nextMonth.month)} ${nextMonth.year} releases`,
              },
            ]
          : []),
        { href: `/upcoming/${win.year}`, label: `All upcoming ${win.year} movies` },
        { href: '/upcoming', label: 'Full upcoming release hub' },
        { href: '/in-theaters', label: 'Now playing in theaters' },
        { href: '/stats', label: 'Global cinema release statistics' },
      ]}
      faqs={buildUpcomingHubFaqs({
        total,
        year: win.year,
        monthLabel: win.monthName,
        highlights,
      })}
    />
  );
}
