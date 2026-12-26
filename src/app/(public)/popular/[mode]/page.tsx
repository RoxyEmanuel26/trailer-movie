import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Flame, Calendar, Sparkles } from 'lucide-react';
import { CatalogPage } from '@/components/public/CatalogPage';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { getPopularCatalogItem, POPULAR_CATALOG, type PopularMode } from '@/lib/public-catalog';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { formatReleaseCountdown } from '@/lib/upcoming-guides';
import type { MovieFaqItem } from '@/lib/movie-aeo';
import type { RelatedGuideLink } from '@/lib/programmatic-guides';

interface PageProps {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ page?: string | string[]; window?: string | string[] }>;
}

export const revalidate = 1800;

type TrendingWindow = 'day' | 'week' | 'theaters';

function parseTrendingWindow(raw: string | string[] | undefined): TrendingWindow {
  const value = (Array.isArray(raw) ? raw[0] : raw || '').trim().toLowerCase();
  if (value === 'week') return 'week';
  if (value === 'theaters') return 'theaters';
  return 'day';
}

function buildPopularFaqs(mode: PopularMode, topTitles: string[], total: number): MovieFaqItem[] {
  const sample = topTitles.slice(0, 3).join(', ');
  if (mode === 'trending') {
    return [
      {
        question: 'What movies are trending today?',
        answer: sample
          ? `Currently leading MovieFlix live TMDB trending charts are ${sample}, alongside ${total} trending theatrical and streaming titles with verified official YouTube trailers.`
          : 'MovieFlix syncs live daily and weekly trending movie rankings directly from TMDB and pairs each film with official YouTube trailers and licensed streaming options.',
      },
      {
        question: 'How often is the Trending Movies list updated?',
        answer:
          'Trending rankings refresh automatically every 6 hours from TMDB daily and weekly trending feeds and synchronize popularity and vote totals with our local catalog every day.',
      },
      {
        question: 'Can I preview official trailers and check licensed streaming options here?',
        answer:
          'Yes. Every title on MovieFlix includes an embedded official YouTube trailer preview, synopsis, cast credits, and regional licensed subscription, rental, or purchase availability powered by JustWatch.',
      },
    ];
  }
  if (mode === 'top-rated') {
    return [
      {
        question: 'How does MovieFlix calculate Top Rated movies?',
        answer:
          'Movies must have at least 50 recorded audience votes to qualify, then are ranked using a Bayesian weighted rating formula so small-sample outliers do not distort the leaderboard.',
      },
      {
        question: 'Which movies currently lead the Top Rated list?',
        answer: sample
          ? `Top-ranked favorites currently include ${sample}, drawn from ${total.toLocaleString('en-US')} qualifying films in the catalog.`
          : 'Explore our highest-rated films across decades, each complete with official trailers, cast profiles, and streaming availability.',
      },
    ];
  }
  if (mode === 'latest-releases') {
    return [
      {
        question: 'What appears in Latest Movie Releases?',
        answer:
          'Latest Movie Releases shows quality-verified films that have already reached their release date, ordered newest-first without mixing in unreleased upcoming titles.',
      },
      {
        question: 'Where can I find upcoming movies that have not released yet?',
        answer:
          'Visit our Upcoming Movies & Official Trailers calendar (/upcoming) to track upcoming theatrical releases with countdowns across the US, Europe, and Asia.',
      },
    ];
  }
  if (mode === 'highest-grossing') {
    return [
      {
        question: 'Which movies are the highest-grossing at the worldwide box office?',
        answer: sample
          ? `Leading global box office earners tracked on MovieFlix include ${sample}, ranked by reported worldwide theatrical revenue across ${total.toLocaleString('en-US')} titles with verified box office totals.`
          : 'This chart ranks theatrical releases by reported worldwide box office revenue with official YouTube trailers, budgets, and streaming guides.',
      },
      {
        question: 'Are box office totals adjusted for inflation?',
        answer:
          'Figures represent nominal worldwide gross theatrical revenue reported at release without inflation adjustment, matching standard international box office charts.',
      },
    ];
  }
  return [
    {
      question: 'What is the difference between Most Popular and Trending Today?',
      answer:
        'Trending Today tracks fast-moving daily and weekly audience momentum, while Most Popular spans the entire catalog ranked by sustained interest with gentle freshness decay.',
    },
    {
      question: 'Which films are most popular right now?',
      answer: sample
        ? `Popular audience favorites right now include ${sample} across ${total.toLocaleString('en-US')} catalog films.`
        : 'Browse widely discovered blockbusters, new releases, and fan favorites with official YouTube trailers and streaming guides.',
    },
  ];
}

function buildPopularRelatedLinks(mode: PopularMode): RelatedGuideLink[] {
  const all: RelatedGuideLink[] = [
    { href: '/in-theaters', label: 'Now Playing in Theaters' },
    { href: '/popular/trending', label: 'Trending Movies Today' },
    { href: '/popular/most-popular', label: 'Most Popular Movies' },
    { href: '/popular/top-rated', label: 'Top Rated Movies' },
    { href: '/popular/highest-grossing', label: 'Highest-Grossing Box Office' },
    { href: '/popular/latest-releases', label: 'Latest Movie Releases' },
    { href: '/upcoming', label: 'Upcoming Release Calendar' },
    { href: '/tonight', label: 'What to Watch Tonight Picker' },
  ];
  return all.filter((link) => link.href !== `/popular/${mode}`).slice(0, 6);
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ mode }, query] = await Promise.all([params, searchParams]);
  const item = getPopularCatalogItem(mode);
  if (!item) notFound();

  if (item.slug === 'trending') {
    const trendingPage = parseStrictPage(query.page);
    if (!trendingPage || trendingPage > 1) notFound();
    const window = parseTrendingWindow(query.window);
    const live = await MovieService.getLiveTrendingCatalog(window, 40);
    const year = new Date().getUTCFullYear();
    const title =
      window === 'week'
        ? `Trending Movies This Week (${year})`
        : window === 'theaters'
          ? `Now Playing in Theaters (${year})`
          : `Trending Movies Today (${year}) & Trailers`;

    return SeoService.generateMetadata('PopularCatalog', mode, {
      title,
      description: item.description,
      path: '/popular/trending',
      useRouteOpenGraphImage: true,
      indexable: window === 'day' && live.total > 0,
    });
  }

  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const { total } =
    item.slug === 'top-rated'
      ? await MovieService.getPublicTopRatedPage(page, 24)
      : await MovieService.getPublicCatalogPage({
          page,
          itemsPerPage: 24,
          orderBy: item.orderBy,
          ...(item.slug === 'latest-releases' ? { latestReleasesOnly: true } : {}),
          ...(item.slug === 'highest-grossing' ? { minRevenue: 1 } : {}),
        });
  if (isPageOutOfRange(page, total, 24)) notFound();
  const currentYear = new Date().getUTCFullYear();
  const titleBySlug: Record<string, string> = {
    'most-popular': `Most Popular Movies (${currentYear}) & Trailers`,
    'top-rated': `Top Rated Movies of All Time (${currentYear})`,
    'latest-releases': `Latest Movie Releases (${currentYear}) & Trailers`,
    'highest-grossing': 'Highest-Grossing Box Office Movies',
  };
  return SeoService.generateMetadata('PopularCatalog', mode, {
    title: titleBySlug[item.slug] || `${item.label} Movies`,
    description: item.description,
    path: pagePath(`/popular/${item.slug}`, page),
    useRouteOpenGraphImage: true,
  });
}

export default async function PopularPage({ params, searchParams }: PageProps) {
  const [{ mode }, query] = await Promise.all([params, searchParams]);
  const item = getPopularCatalogItem(mode);
  if (!item) notFound();

  if (item.slug === 'trending') {
    const trendingPage = parseStrictPage(query.page);
    if (!trendingPage || trendingPage > 1) notFound();
    const window = parseTrendingWindow(query.window);
    const live = await MovieService.getLiveTrendingCatalog(window, 40);
    const now = new Date();
    const heading =
      window === 'week'
        ? 'Trending movies this week'
        : window === 'theaters'
          ? 'Now playing in theaters'
          : 'Trending movies today';

    const tabs: Array<{ id: TrendingWindow; href: string; label: string; icon: 'flame' | 'calendar' | 'sparkles'; enabled: boolean; canonicalLink?: boolean }> = [
      { id: 'day', href: '/popular/trending', label: 'Trending Today', icon: 'flame', enabled: true, canonicalLink: true },
      { id: 'week', href: '/popular/trending?window=week', label: 'Trending This Week', icon: 'sparkles', enabled: true },
      { id: 'theaters', href: '/in-theaters', label: 'In Theaters Now', icon: 'calendar', enabled: live.hasTheaters, canonicalLink: true },
    ];

    const headerControls = (
      <div className="flex flex-wrap items-center gap-2" role="navigation" aria-label="Trending window filter">
        {tabs
          .filter((tab) => tab.enabled)
          .map((tab) => {
            const active = window === tab.id;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                rel={tab.canonicalLink ? undefined : 'nofollow'}
                prefetch={false}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors sm:min-h-10 ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'bg-card/60 text-foreground hover:border-primary/45 hover:text-primary'
                }`}
              >
                {tab.icon === 'flame' ? <Flame className="h-4 w-4" aria-hidden="true" /> : null}
                {tab.icon === 'sparkles' ? <Sparkles className="h-4 w-4" aria-hidden="true" /> : null}
                {tab.icon === 'calendar' ? <Calendar className="h-4 w-4" aria-hidden="true" /> : null}
                <span>{tab.label}</span>
              </Link>
            );
          })}
      </div>
    );

    const formattedSync = live.fetchedAt
      ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(live.fetchedAt))
      : 'Today';

    const topTrendingNames = live.movies.slice(0, 3).map((m) => m.title).join(', ');
    const trendingQuickAnswer = topTrendingNames
      ? `${live.total} movies are currently trending across MovieFlix's live TMDB feed, led by ${topTrendingNames}. Refreshed every 6 hours with official YouTube trailers, age ratings, runtimes, and regional streaming links.`
      : `MovieFlix refreshes live daily and weekly trending movie charts every 6 hours with official YouTube trailers and licensed streaming availability.`;

    return (
      <CatalogPage
        eyebrow="Live Trending Chart"
        title={heading}
        description={item.description}
        quickAnswer={trendingQuickAnswer}
        path="/popular/trending"
        movies={live.movies}
        totalMovies={live.total}
        currentPage={1}
        itemsPerPage={40}
        hidePagination
        breadcrumbs={[{ name: 'Popular', path: '/popular' }]}
        dateModified={live.fetchedAt || null}
        itemListOrder="ascending"
        showSummaryTable
        summaryTableTitle={`Top ${Math.min(10, live.movies.length)} ${heading}`}
        headerControls={headerControls}
        getCardBadge={(movie, index) => {
          const rankLabel = `#${index + 1}`;
          if (movie.releaseDate && new Date(movie.releaseDate) > now) {
            const countdown = formatReleaseCountdown(movie.releaseDate);
            return countdown ? `${rankLabel} · ${countdown}` : `${rankLabel} Upcoming`;
          }
          return `${rankLabel} Trending`;
        }}
        facts={[
          { label: 'Refresh cadence', value: 'Every 6 hours' },
          { label: 'Last updated', value: formattedSync },
          { label: 'Chart size', value: `${live.total} verified titles` },
        ]}
        relatedHeading="Explore more rankings & discovery guides"
        relatedLinks={buildPopularRelatedLinks('trending')}
        faqs={buildPopularFaqs(
          'trending',
          live.movies.map((m) => m.title),
          live.total,
        )}
      />
    );
  }

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, dbLastModified] = await Promise.all([
    item.slug === 'top-rated'
      ? MovieService.getPublicTopRatedPage(currentPage, itemsPerPage)
      : MovieService.getPublicCatalogPage({
          page: currentPage,
          itemsPerPage,
          orderBy: item.orderBy,
          ...(item.slug === 'latest-releases' ? { latestReleasesOnly: true } : {}),
          ...(item.slug === 'highest-grossing' ? { minRevenue: 1 } : {}),
        }),
    MovieService.getCatalogStats({
      ...(item.slug === 'latest-releases' ? { latestReleasesOnly: true } : {}),
      ...(item.slug === 'top-rated' ? { minimumVotes: 50 } : {}),
      ...(item.slug === 'highest-grossing' ? { minRevenue: 1 } : {}),
    }),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (isPageOutOfRange(currentPage, total, itemsPerPage)) notFound();
  const insightFacts = catalogInsightFacts(
    stats,
    item.slug === 'top-rated' ? movies.slice(0, 3).map((movie) => movie.title) : undefined,
  );

  const topNames = movies.slice(0, 3).map((m) => m.title).join(', ');
  const popularQuickAnswer = `Explore ${total.toLocaleString('en-US')} ${item.label.toLowerCase()} movies on MovieFlix${topNames ? `, led by ${topNames}` : ''}. Open any title to preview its official YouTube trailer, cast credits, audience score, and licensed streaming platforms.`;

  return (
    <CatalogPage
      eyebrow="Popular collections"
      title={`${item.label} movies`}
      description={item.description}
      quickAnswer={popularQuickAnswer}
      path={`/popular/${item.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      breadcrumbs={[{ name: 'Popular', path: '/popular' }]}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      itemListOrder="descending"
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} ${item.label} Movies`}
      facts={[
        ...(item.slug === 'top-rated'
          ? [
              { label: 'Eligibility', value: '50+ audience votes' },
              { label: 'Ranking', value: 'Bayesian weighted score' },
            ]
          : []),
        ...insightFacts,
      ]}
      relatedHeading="Explore more rankings & discovery guides"
      relatedLinks={buildPopularRelatedLinks(item.slug)}
      faqs={buildPopularFaqs(
        item.slug,
        movies.map((m) => m.title),
        total,
      )}
    />
  );
}
