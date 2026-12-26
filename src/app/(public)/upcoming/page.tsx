import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, ChevronDown, Compass, Film, Flame, Sparkles } from 'lucide-react';
import { MovieCard } from '@/components/public/MovieCard';
import { Pagination } from '@/components/public/Pagination';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { JsonLd } from '@/components/seo/JsonLd';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { moviePath } from '@/lib/public-routes';
import { buildFaqJsonLd } from '@/lib/movie-aeo';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import {
  buildUpcomingHubFaqs,
  formatReleaseCountdown,
  formatUpcomingDateShort,
  formatUpcomingMonthName,
  parseUpcomingRegion,
  UPCOMING_REGIONS,
  upcomingMonthPath,
  type UpcomingRegionFilter,
} from '@/lib/upcoming-guides';

interface PageProps {
  searchParams: Promise<{ page?: string | string[]; region?: string | string[] }>;
}

export const revalidate = 1800;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const query = await searchParams;
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const region = parseUpcomingRegion(query.region);
  const regionCfg = UPCOMING_REGIONS[region];

  const [{ total }, upcomingYears] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page,
      itemsPerPage: ITEMS_PER_PAGE,
      upcomingOnly: true,
      countryCodes: regionCfg.countryCodes.length ? regionCfg.countryCodes : undefined,
      orderBy: [{ releaseDate: 'asc' }, { popularity: 'desc' }, { id: 'asc' }],
    }),
    MovieService.listUpcomingReleaseYears(),
  ]);

  if (page > 1 && isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const yearSpan =
    upcomingYears.length >= 2
      ? `${upcomingYears[0].year}–${upcomingYears[upcomingYears.length - 1].year}`
      : upcomingYears[0]
        ? String(upcomingYears[0].year)
        : String(new Date().getUTCFullYear());

  const rawTitle = `Upcoming Movies (${yearSpan}): Dates & Trailers`;
  return SeoService.generateMetadata('Page', 'upcoming', {
    title: rawTitle.length <= 48 ? rawTitle : `Upcoming Movies (${yearSpan}) & Trailers`,
    description: `Track ${total.toLocaleString('en-US')} upcoming movies across the US, Europe & Asia with official YouTube trailers, confirmed theatrical release dates, countdowns, and cast.`,
    useRouteOpenGraphImage: true,
    path: pagePath('/upcoming', page),
    indexable: region === 'all' && total > 0,
  });
}

export default async function UpcomingMoviesPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const region = parseUpcomingRegion(query.region);
  const regionCfg = UPCOMING_REGIONS[region];
  const countryCodes = regionCfg.countryCodes.length ? regionCfg.countryCodes : undefined;

  const [{ data: movies, total }, spotlightResult, upcomingYears, upcomingMonths] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      upcomingOnly: true,
      countryCodes,
      orderBy: [{ releaseDate: 'asc' }, { popularity: 'desc' }, { id: 'asc' }],
    }),
    currentPage === 1
      ? MovieService.getPublicCatalogPage({
          page: 1,
          itemsPerPage: 6,
          upcomingOnly: true,
          countryCodes,
          orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }, { id: 'asc' }],
        })
      : Promise.resolve({ data: [], total: 0 }),
    MovieService.listUpcomingReleaseYears(),
    MovieService.listUpcomingReleaseMonths().catch(() => []),
  ]);

  if (currentPage > 1 && isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const spotlightMovies = spotlightResult.data;
  const highlights = (spotlightMovies.length > 0 ? spotlightMovies : movies).map((m) => m.title);
  const faqs = buildUpcomingHubFaqs({ total, highlights });

  const canonicalPath = pagePath('/upcoming', currentPage);
  const canonicalFullUrl = absoluteUrl(canonicalPath);
  const listId = `${canonicalFullUrl}#upcoming-movies`;
  const breadcrumbItems = [
    { name: 'Home', path: '/' },
    { name: 'Upcoming Movies', path: '/upcoming' },
    ...(currentPage > 1 ? [{ name: `Page ${currentPage}`, path: canonicalPath }] : []),
  ];

  const latestUpcomingUpdate = upcomingYears.reduce<Date | null>(
    (latest, entry) => (!latest || entry.updatedAt > latest ? entry.updatedAt : latest),
    null,
  );
  const dateModifiedIso = latestUpcomingUpdate ? latestUpcomingUpdate.toISOString() : undefined;
  const formattedUpdated = latestUpcomingUpdate
    ? new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(latestUpcomingUpdate)
    : null;
  const faqNode = currentPage === 1 && region === 'all' ? buildFaqJsonLd(canonicalFullUrl, faqs) : null;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalFullUrl}#webpage`,
        url: canonicalFullUrl,
        name:
          currentPage > 1
            ? `Upcoming Movies & Official Trailers — Page ${currentPage}`
            : 'Upcoming Movies & Official Trailers',
        description:
          'Verified upcoming theatrical releases with official YouTube trailers, release dates, and cast guides across the US, Europe, and Asia.',
        inLanguage: 'en',
        ...(dateModifiedIso ? { dateModified: dateModifiedIso } : {}),
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': `${canonicalFullUrl}#breadcrumb` },
        mainEntity: { '@id': listId },
        speakable: buildSpeakableJsonLd(),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalFullUrl}#breadcrumb`,
        itemListElement: breadcrumbItems.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: absoluteUrl(item.path),
        })),
      },
      {
        '@type': 'ItemList',
        '@id': listId,
        name: 'Upcoming Movies Release Calendar',
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: movies.length,
        itemListElement: movies.map((movie, index) => {
          const movieUrl = absoluteUrl(moviePath(movie.slug));
          const datePublished = movie.releaseDate
            ? new Date(movie.releaseDate).toISOString().slice(0, 10)
            : undefined;
          return {
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'Movie',
              name: movie.title,
              url: movieUrl,
              ...(datePublished ? { datePublished } : {}),
              ...(movie.posterUrl ? { image: getTmdbImageUrl(movie.posterUrl, 780) } : {}),
            },
          };
        }),
      },
      ...(faqNode ? [faqNode] : []),
    ],
  };

  const regionOrder: UpcomingRegionFilter[] = ['all', 'us', 'europe', 'asia'];

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav
        aria-label="Breadcrumb"
        className="mb-7 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground"
      >
        {breadcrumbItems.map((item, index) => (
          <span key={item.path} className="flex items-center gap-2">
            {index > 0 ? <span aria-hidden="true">/</span> : null}
            {index === breadcrumbItems.length - 1 ? (
              <span aria-current="page" className="text-foreground">
                {item.name}
              </span>
            ) : (
              <Link href={item.path} className="transition-colors hover:text-primary">
                {item.name}
              </Link>
            )}
          </span>
        ))}
      </nav>

      <header className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <p className="eyebrow mb-3 flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Global Theatrical Release Calendar</span>
          </p>
          <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
            Upcoming Movies &amp; Official Trailers
          </h1>
          <p
            data-speakable="summary"
            className="mt-4 max-w-[65ch] text-base leading-7 text-muted-foreground sm:text-lg"
          >
            Preview official YouTube trailers, release dates, countdowns, and confirmed cast for upcoming theatrical releases across North America, Europe, and Asia.
          </p>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>
              <span className="font-semibold tabular-nums text-foreground">
                {total.toLocaleString('en-US')}
              </span>{' '}
              upcoming {total === 1 ? 'release' : 'releases'}
              {region !== 'all' ? ` in ${regionCfg.label}` : ' worldwide'}
            </span>
            {dateModifiedIso && formattedUpdated ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-xs">
                  Schedule updated <time dateTime={dateModifiedIso}>{formattedUpdated}</time>
                </span>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {upcomingYears.map((entry) => (
            <Link
              key={entry.year}
              href={`/upcoming/${entry.year}`}
              prefetch={false}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-3.5 py-2 text-sm font-semibold text-foreground transition hover:border-primary hover:text-primary"
            >
              <span>{entry.year} Releases</span>
              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                {entry.count.toLocaleString('en-US')}
              </span>
            </Link>
          ))}
          <Link
            href="/tonight"
            prefetch={false}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Pick a movie for tonight</span>
          </Link>
        </div>
      </header>

      {/* Regional Filter Tabs & Month Jump Calendar Bar */}
      <div className="mb-8 space-y-3 rounded-2xl border border-border/75 bg-card/45 p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground sm:min-w-[5.75rem]">
            Region
          </span>
          <HorizontalScrollRail
            tone="surface"
            ariaLabel="Filter upcoming releases by region"
            wheelToHorizontal
            className="min-w-0 flex-1"
            trackClassName="gap-1.5 py-0.5"
          >
            {regionOrder.map((key) => {
              const item = UPCOMING_REGIONS[key];
              const active = region === key;
              const href = key === 'all' ? '/upcoming' : `/upcoming?region=${key}`;
              return (
                <Link
                  key={key}
                  href={href}
                  rel={key === 'all' ? undefined : 'nofollow'}
                  prefetch={false}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-10 shrink-0 items-center rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'border border-border/80 bg-background/85 text-foreground hover:border-primary/45 hover:text-primary'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </HorizontalScrollRail>
        </div>

        {upcomingMonths.length > 0 ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground sm:min-w-[5.75rem]">
              By month
            </span>
            <HorizontalScrollRail
              tone="surface"
              ariaLabel="Jump to upcoming releases by month"
              wheelToHorizontal
              className="min-w-0 flex-1"
              trackClassName="gap-1.5 py-0.5"
            >
              {upcomingMonths.slice(0, 14).map((entry) => {
                const monthName = formatUpcomingMonthName(entry.month);
                return (
                  <Link
                    key={`${entry.year}-${entry.month}`}
                    href={upcomingMonthPath(entry.year, entry.month)}
                    prefetch={false}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border/80 bg-background/85 px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                  >
                    <span>
                      {monthName.slice(0, 3)} {entry.year}
                    </span>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {entry.count}
                    </span>
                  </Link>
                );
              })}
            </HorizontalScrollRail>
          </div>
        ) : null}
      </div>

      {/* Most Anticipated Spotlight Strip (Page 1 only) */}
      {currentPage === 1 && spotlightMovies.length > 0 ? (
        <section aria-labelledby="most-anticipated-heading" className="mb-12">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/15 text-primary">
                <Flame className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="most-anticipated-heading" className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">
                  Most Anticipated Trailers
                </h2>
                <p className="text-xs text-muted-foreground sm:text-sm">
                  Highest-buzz upcoming releases ranked by global audience anticipation
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 lg:grid-cols-6">
            {spotlightMovies.map((movie, index) => (
              <MovieCard
                key={`spotlight-${movie.id}`}
                movie={movie}
                priority={index === 0}
                badge={formatReleaseCountdown(movie.releaseDate) || formatUpcomingDateShort(movie.releaseDate)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Chronological Release Calendar */}
      <section aria-labelledby="release-schedule-heading">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="release-schedule-heading" className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">
            {region === 'all'
              ? 'Chronological Release Schedule'
              : `${regionCfg.label} Release Schedule`}
          </h2>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Ordered soonest theatrical debut first
          </p>
        </div>

        {movies.length > 0 ? (
          <>
            <div className="mb-10 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:mb-12 lg:grid-cols-6 lg:gap-y-8">
              {movies.map((movie, index) => (
                <MovieCard
                  key={movie.id}
                  movie={movie}
                  priority={currentPage > 1 && index === 0}
                  badge={formatUpcomingDateShort(movie.releaseDate)}
                />
              ))}
            </div>
            <Pagination
              basePath="/upcoming"
              query={region !== 'all' ? { region } : undefined}
              currentPage={currentPage}
              itemsPerPage={ITEMS_PER_PAGE}
              totalItems={total}
            />
          </>
        ) : (
          <div className="cinema-panel flex flex-col items-center justify-center rounded-2xl px-5 py-16 text-center sm:px-6 sm:py-24">
            <span className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-muted">
              <Film className="h-6 w-6 text-muted-foreground" />
            </span>
            <p className="text-xl font-semibold">No upcoming releases found for this region yet</p>
            <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Switch back to the global release calendar to browse all verified upcoming movie trailers.
            </p>
            <Link href="/upcoming" className="mt-6 text-sm font-semibold text-primary hover:underline">
              View global upcoming releases
            </Link>
          </div>
        )}
      </section>

      {/* Next 10 Releases Quick Schedule Table (Page 1, AI-Extractable) */}
      {currentPage === 1 && movies.length >= 3 ? (
        <section
          aria-labelledby="upcoming-table-heading"
          className="mt-10 overflow-hidden rounded-2xl border bg-card/55"
        >
          <div className="border-b px-5 py-4">
            <h2 id="upcoming-table-heading" className="text-lg font-semibold tracking-tight">
              Next {Math.min(10, movies.length)} Upcoming Movie Release Dates
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Upcoming theatrical movie release dates, runtimes, and countdowns on MovieFlix
              </caption>
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Release Date</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Title</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Age Rating</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Runtime</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Countdown</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {movies.slice(0, 10).map((movie) => {
                  const isoDate = movie.releaseDate ? new Date(movie.releaseDate).toISOString().slice(0, 10) : null;
                  return (
                    <tr key={`upcoming-row-${movie.id}`} className="transition-colors hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium tabular-nums text-muted-foreground">
                        {isoDate ? <time dateTime={isoDate}>{formatUpcomingDateShort(movie.releaseDate) || isoDate}</time> : 'TBA'}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        <Link
                          href={moviePath(movie.slug)}
                          prefetch={false}
                          className="text-foreground transition-colors hover:text-primary hover:underline"
                        >
                          {movie.title}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-muted-foreground">
                        {movie.mpaaRating || 'NR'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                        {movie.runtimeMinutes ? `${movie.runtimeMinutes} min` : 'TBA'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-primary">
                        {formatReleaseCountdown(movie.releaseDate) || 'Scheduled'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Related Guides */}
      <section
        aria-labelledby="upcoming-related-heading"
        className="mt-12 rounded-2xl border bg-card/55 p-5 sm:mt-14 sm:p-7"
      >
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          <Compass className="h-4 w-4" aria-hidden="true" />
          <h2 id="upcoming-related-heading">Explore release guides &amp; tools</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {upcomingYears.map((entry) => (
            <Link
              key={`rel-${entry.year}`}
              href={`/upcoming/${entry.year}`}
              prefetch={false}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-background/80 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              <span>Upcoming {entry.year} movies</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {entry.count.toLocaleString('en-US')}
              </span>
            </Link>
          ))}
          <Link
            href="/in-theaters"
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border bg-background/80 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            Movies in Theaters Now
          </Link>
          <Link
            href="/tonight"
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border bg-background/80 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            What to Watch Tonight Picker
          </Link>
          <Link
            href="/watchlist"
            prefetch={false}
            rel="nofollow"
            className="inline-flex min-h-10 items-center rounded-xl border bg-background/80 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            My Watchlist
          </Link>
          <Link
            href="/streaming"
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border bg-background/80 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            Licensed Streaming Guides
          </Link>
        </div>
      </section>

      {/* FAQ Accordion */}
      {currentPage === 1 && faqs.length > 0 ? (
        <section aria-labelledby="upcoming-faq-heading" className="mt-10 max-w-4xl sm:mt-12">
          <h2 id="upcoming-faq-heading" className="mb-4 text-xl font-semibold tracking-[-0.025em]">
            Frequently asked questions
          </h2>
          <div className="divide-y overflow-hidden rounded-2xl border bg-card/50">
            {faqs.map((faq, index) => (
              <details
                key={faq.question}
                open={index === 0}
                className="group/faq px-5 py-4 transition-colors open:bg-card/90"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground sm:text-base [&::-webkit-details-marker]:hidden">
                  <span>{faq.question}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/faq:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2.5 max-w-[68ch] text-sm leading-6 text-muted-foreground sm:leading-7">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
