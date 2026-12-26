import type { Metadata } from 'next';
import Link from 'next/link';
import { Clapperboard, Flame, Calendar, TrendingUp } from 'lucide-react';
import { CatalogPage } from '@/components/public/CatalogPage';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import {
  formatUpcomingDateShort,
  formatUpcomingMonthName,
  upcomingMonthPath,
} from '@/lib/upcoming-guides';
import type { MovieFaqItem } from '@/lib/movie-aeo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const live = await MovieService.getLiveTrendingCatalog('theaters', 40);
  const year = new Date().getUTCFullYear();
  const top2 = live.movies
    .slice(0, 2)
    .map((m) => m.title)
    .join(' & ');
  const description = top2
    ? `Track ${live.total} movies now playing in theaters (${year}), led by ${top2}. Preview official YouTube trailers, cast credits, runtimes & audience ratings.`
    : `Browse new movies now playing in theaters (${year}) across the US, UK, Canada, Europe & Asia with official YouTube trailers, cast lists & ratings.`;

  return SeoService.generateMetadata('Page', 'in-theaters', {
    title: `Now Playing in Theaters (${year}): Trailers`,
    description,
    path: '/in-theaters',
    indexable: live.movies.length > 0,
  });
}

export default async function InTheatersPage() {
  const [live, upcomingMonths] = await Promise.all([
    MovieService.getLiveTrendingCatalog('theaters', 40),
    MovieService.listUpcomingReleaseMonths().catch(() => []),
  ]);
  const nextMonthLinks = upcomingMonths.slice(0, 3).map((entry) => ({
    href: upcomingMonthPath(entry.year, entry.month),
    label: `Upcoming ${formatUpcomingMonthName(entry.month)} ${entry.year} movies`,
    count: entry.count,
  }));
  const year = new Date().getUTCFullYear();
  const topTitles = live.movies.slice(0, 4).map((m) => m.title);
  const formattedSync = live.fetchedAt
    ? new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(live.fetchedAt))
    : 'Today';

  const quickAnswer =
    topTitles.length > 0
      ? `${live.total} theatrical films are currently playing in cinemas (${year}), led by ${topTitles.slice(0, 3).join(', ')}. Preview official YouTube trailers, age ratings, runtimes, and early licensed digital release dates below.`
      : `MovieFlix tracks current theatrical cinema releases (${year}) with official YouTube trailers, cast credits, audience scores, and licensed digital release windows.`;

  const faqs: MovieFaqItem[] = [
    {
      question: `What new movies are playing in theaters right now (${year})?`,
      answer:
        topTitles.length > 0
          ? `Current theatrical highlights include ${topTitles.join(', ')}, among ${live.total} active cinema releases tracked on MovieFlix with official trailers and cast credits.`
          : 'This chart tracks active theatrical cinema releases updated daily with official YouTube trailers, runtimes, and audience scores.',
    },
    {
      question: 'How often is the Now Playing in Theaters chart updated?',
      answer:
        'The theatrical slate refreshes automatically every 6 hours from live global cinema release feeds and pairs each film with verified trailers, ratings, and cast profiles.',
    },
    {
      question: 'When do movies in theaters arrive on licensed streaming services?',
      answer:
        'Major studio releases typically reach digital rental/purchase storefronts 30 to 60 days after theatrical debut and subscription streaming (Netflix, Prime Video, Disney+, Max, Peacock, or Apple TV) 60 to 120 days after opening.',
    },
  ];

  const headerControls = (
    <HorizontalScrollRail ariaLabel="Chart navigation" className="w-full" trackClassName="gap-2 pb-1">
      <Link
        href="/in-theaters"
        aria-current="page"
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-primary bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm sm:min-h-10 sm:text-sm"
      >
        <Clapperboard className="h-4 w-4" aria-hidden="true" />
        <span>In Theaters Now</span>
      </Link>
      <Link
        href="/popular/trending"
        prefetch={false}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border bg-card/60 px-4 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:text-sm"
      >
        <Flame className="h-4 w-4" aria-hidden="true" />
        <span>Trending Today</span>
      </Link>
      <Link
        href="/upcoming"
        prefetch={false}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border bg-card/60 px-4 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:text-sm"
      >
        <Calendar className="h-4 w-4" aria-hidden="true" />
        <span>Upcoming Calendar</span>
      </Link>
      <Link
        href="/popular/highest-grossing"
        prefetch={false}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border bg-card/60 px-4 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:text-sm"
      >
        <TrendingUp className="h-4 w-4" aria-hidden="true" />
        <span>Box Office Leaders</span>
      </Link>
    </HorizontalScrollRail>
  );

  return (
    <CatalogPage
      eyebrow={`Theatrical Cinema Guide · ${year}`}
      title={`Now playing in theaters (${year})`}
      description="Live theatrical movies currently playing in cinemas across the US, UK, Canada, Europe, and Asia. Preview official YouTube trailers, check runtimes and age ratings, and track upcoming digital streaming availability."
      quickAnswer={quickAnswer}
      path="/in-theaters"
      movies={live.movies}
      totalMovies={live.total}
      currentPage={1}
      itemsPerPage={40}
      hidePagination
      breadcrumbs={[]}
      dateModified={live.fetchedAt || null}
      itemListOrder="ascending"
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, live.movies.length)} Movies Now Playing in Theaters (${year})`}
      headerControls={headerControls}
      getCardBadge={(movie, index) => {
        const shortDate = formatUpcomingDateShort(movie.releaseDate);
        return shortDate ? `#${index + 1} · ${shortDate}` : `#${index + 1} In Theaters`;
      }}
      facts={[
        { label: 'Active slate', value: `${live.total} theatrical films` },
        { label: 'Refresh cadence', value: 'Every 6 hours' },
        { label: 'Last updated', value: formattedSync },
        { label: 'Markets', value: 'US, UK, Europe & Asia' },
      ]}
      relatedHeading="Keep exploring theatrical & streaming guides"
      relatedLinks={[
        { href: '/upcoming', label: 'Upcoming movie release calendar' },
        ...nextMonthLinks,
        { href: '/popular/trending', label: 'Trending movies today' },
        { href: '/popular/highest-grossing', label: 'Highest-grossing box office movies' },
        { href: '/popular/latest-releases', label: 'Latest movie releases' },
        { href: '/streaming/netflix/in/us', label: 'Netflix US movies' },
        { href: '/streaming/netflix/in/uk', label: 'Netflix UK movies' },
      ]}
      faqs={faqs}
    />
  );
}
