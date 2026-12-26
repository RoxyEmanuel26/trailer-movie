import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CalendarClock, ChevronRight, Clapperboard, Flame, Play, Sparkles, Star } from 'lucide-react';
import { HomepageService } from '@/lib/services/HomepageService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { MovieService } from '@/lib/services/MovieService';
import { CollectionService } from '@/lib/services/CollectionService';
import { SeoService } from '@/lib/services/SeoService';
import { SectionRenderer } from '@/components/public/SectionRenderer';
import { MovieCard } from '@/components/public/MovieCard';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { HomeBottomShowcase } from '@/components/public/HomeBottomShowcase';
import { AdSlot } from '@/components/monetization/AdSlot';
import { Button } from '@/components/ui/button';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { absoluteUrl, normalizeMetaDescription, organizationSchemaId, siteConfig, websiteSchemaId } from '@/lib/site-config';
import { moviePath, moviesLikePath } from '@/lib/public-routes';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import {
  formatReleaseCountdown,
  formatUpcomingDateShort,
  formatUpcomingMonthName,
  upcomingMonthPath,
} from '@/lib/upcoming-guides';
import { cleanFranchiseName } from '@/lib/franchise-guides';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { getSeasonalSpotlightTheme, THEME_CATALOG } from '@/lib/theme-catalog';
import { isTransientDatabaseError } from '@/lib/database-errors';
import { markCurrentRequestTransientOverload } from '@/lib/db-circuit-breaker';
import { logger } from '@/lib/logger';

function getHomepageTitle() {
  return `MovieFlix — Official Movie Trailers & Streaming (${new Date().getUTCFullYear()})`;
}
const homepageDescription =
  'Preview official YouTube trailers, verified cast, and ratings for 80,000+ films. Compare licensed streaming across the US, UK, Canada, Europe & Asia.';

export async function generateMetadata(): Promise<Metadata> {
  const homepageTitle = getHomepageTitle();
  const homepage = await HomepageService.getSmartHomepageData();
  const image = absoluteUrl('/opengraph-image');
  let metadata: Metadata;
  try {
    metadata = await SeoService.generateMetadata('Page', 'home', {
      title: homepageTitle,
      description: homepageDescription,
      image,
      path: '/',
    });
  } catch (error) {
    if (!isTransientDatabaseError(error)) throw error;
    logger.warn('Homepage SEO settings unavailable; using safe temporary metadata');
    metadata = {
      alternates: { canonical: absoluteUrl('/') },
      robots:
        homepage.availability === 'unavailable'
          ? { index: false, follow: true }
          : { index: siteConfig.indexingEnabled, follow: siteConfig.indexingEnabled },
      openGraph: { type: 'website', url: absoluteUrl('/'), siteName: siteConfig.name },
      twitter: { card: 'summary_large_image' },
    };
  }
  if (homepage.availability === 'unavailable') {
    markCurrentRequestTransientOverload(15);
  }
  const resolvedTitle =
    typeof metadata.title === 'string' && metadata.title.trim()
      ? metadata.title.trim()
      : homepageTitle;
  const resolvedDescription = normalizeMetaDescription(
    typeof metadata.description === 'string' && metadata.description.trim()
      ? metadata.description.trim()
      : homepageDescription,
    homepageDescription,
  );

  return {
    ...metadata,
    title: { absolute: resolvedTitle },
    description: resolvedDescription,
    robots: homepage.availability === 'unavailable' ? { index: false, follow: true } : metadata.robots,
    openGraph: {
      ...metadata.openGraph,
      title: resolvedTitle,
      description: resolvedDescription,
      images:
        metadata.openGraph?.images ?? [
          {
            url: image,
            width: 1200,
            height: 630,
            alt: homepage.hero ? `${homepage.hero.title} on MovieFlix` : 'MovieFlix movie discovery',
          },
        ],
    },
    twitter: {
      ...metadata.twitter,
      title: resolvedTitle,
      description: resolvedDescription,
      images: metadata.twitter?.images ?? [image],
    },
    verification:
      metadata.verification ??
      (siteConfig.googleVerification ? { google: siteConfig.googleVerification } : undefined),
  };
}

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [discovery, upcomingSpotlight, upcomingMonths, topFranchises, dbLastModified, bottomVisuals] =
    await Promise.all([
      HomepageService.getSmartHomepageData(),
      MovieService.getPublicCatalogPage({
        page: 1,
        itemsPerPage: 6,
        upcomingOnly: true,
        orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }, { id: 'asc' }],
      }).catch(() => ({ data: [], total: 0 })),
      MovieService.listUpcomingReleaseMonths().catch(() => []),
      CollectionService.listActiveFranchiseGuides(1, 8).catch(() => ({ items: [], total: 0 })),
      SeoRepository.getHomepageLastModified().catch(() => null),
      HubVisualService.getHomepageBottomVisuals().catch(() => null),
    ]);
  const currentYear = new Date().getUTCFullYear();
  const seasonalTheme = getSeasonalSpotlightTheme();
  if (discovery.availability === 'unavailable') {
    const err = new Error('The movie catalog is temporarily unavailable.');
    (err as Error & { code?: string }).code = 'P1008';
    throw err;
  }
  const { hero, heroBackdrop, heroHeadline: headline, heroTrendingRank, trendingUpdatedAt, sections } = discovery;
  const homepageTitle = getHomepageTitle();
  const primaryImage = heroBackdrop ? getTmdbImageUrl(heroBackdrop, 1280) : absoluteUrl('/opengraph-image');
  const homepageModifiedIso = trendingUpdatedAt || dbLastModified?.toISOString() || undefined;

  return (
    <div className="flex min-h-screen flex-col">
      {discovery.availability !== 'live' ? (
        <div className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-3 text-center text-sm text-foreground" role="status">
          {discovery.availability === 'snapshot'
            ? 'Showing the last available movie catalog. Recent updates may appear shortly.'
            : 'The movie catalog is temporarily unavailable. Please try again shortly.'}
        </div>
      ) : null}
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            '@id': `${siteConfig.url}#webpage`,
            url: siteConfig.url,
            name: homepageTitle,
            inLanguage: 'en',
            isPartOf: { '@id': websiteSchemaId() },
            publisher: { '@id': organizationSchemaId() },
            description: homepageDescription,
            ...(homepageModifiedIso ? { dateModified: homepageModifiedIso } : {}),
            mainEntity: { '@id': `${siteConfig.url}#trending` },
            primaryImageOfPage: { '@type': 'ImageObject', url: primaryImage },
            speakable: buildSpeakableJsonLd(),
          },
          {
            '@type': 'ItemList',
            '@id': `${siteConfig.url}#trending`,
            name: 'Trending movies on MovieFlix',
            itemListOrder: 'https://schema.org/ItemListOrderAscending',
            numberOfItems: discovery.trending.length,
            itemListElement: discovery.trending.map((movie, index) => {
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
        ],
      }} />
      <section className="relative isolate min-h-[28.5rem] overflow-hidden bg-[#0d0e0c] text-white sm:min-h-[35.5rem] lg:min-h-[41rem]">
        {heroBackdrop ? (
          <Image
            src={heroBackdrop}
            alt={hero ? `${hero.title} movie backdrop` : 'MovieFlix featured movie'}
            fill
            preload
            fetchPriority="high"
            sizes="(max-width: 768px) 100vw, 1440px"
            className="object-cover object-center opacity-75 sm:opacity-70"
          />
        ) : null}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,11,9,0.22)_0%,rgba(10,11,9,0.7)_55%,rgba(10,11,9,0.98)_100%)] sm:bg-[linear-gradient(90deg,rgba(10,11,9,0.96)_0%,rgba(10,11,9,0.76)_46%,rgba(10,11,9,0.16)_80%),linear-gradient(0deg,rgba(10,11,9,1)_0%,transparent_48%)]" />

        <div className="relative mx-auto flex min-h-[28.5rem] max-w-[90rem] items-end px-4 pb-8 pt-20 sm:min-h-[35.5rem] sm:px-6 sm:pb-12 sm:pt-24 lg:min-h-[41rem] lg:px-8 lg:pb-16 lg:pt-28">
          <div className="w-full max-w-2xl lg:max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#f79d86] backdrop-blur-md sm:mb-4 sm:text-xs">
              <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {typeof heroTrendingRank === 'number' && heroTrendingRank > 0
                  ? `#${heroTrendingRank} Trending Worldwide Today · Official Trailer`
                  : 'Featured Official Trailer'}
              </span>
            </p>

            <h1 className="max-w-[18ch] text-balance text-[2.05rem] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-5xl md:text-6xl lg:text-[4.45rem] lg:leading-[0.98]">
              Official movie trailers &amp; licensed streaming guides
            </h1>

            {headline && hero ? (
              <h2 className="mt-3.5 text-base font-semibold tracking-[-0.02em] text-white/95 sm:mt-4 sm:text-xl lg:text-2xl">
                Featured:{' '}
                <Link
                  href={moviePath(hero.slug)}
                  prefetch={false}
                  className="text-white underline decoration-[#f48a6f]/60 underline-offset-4 transition-colors hover:text-[#f48a6f]"
                >
                  {headline}
                </Link>
              </h2>
            ) : headline ? (
              <h2 className="mt-3.5 text-base font-semibold tracking-[-0.02em] text-white/95 sm:mt-4 sm:text-xl lg:text-2xl">
                Featured: {headline}
              </h2>
            ) : null}

            <p
              data-speakable="summary"
              className="mt-2.5 max-w-[60ch] text-xs leading-relaxed text-white/75 sm:mt-3 sm:text-sm"
            >
              MovieFlix indexes 80,000+ films with official YouTube trailers, verified cast credits, Bayesian ratings, and licensed regional streaming guides across 26 markets.
            </p>

            {hero?.synopsis ? (
              <p className="mt-2.5 line-clamp-3 max-w-[58ch] text-pretty text-sm leading-relaxed text-white/76 sm:mt-3 sm:line-clamp-3 sm:text-base sm:leading-7">
                {hero.synopsis}
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-7 sm:gap-3">
              {hero ? (
                <Button
                  size="lg"
                  asChild
                  className="h-11 flex-1 rounded-xl px-4 text-sm font-semibold shadow-lg shadow-primary/25 sm:h-12 sm:flex-none sm:px-6"
                >
                  <Link href={moviePath(hero.slug)}>
                    <Play className="mr-2 h-4 w-4 fill-current" />
                    Play Official Trailer
                  </Link>
                </Button>
              ) : null}
              <Button
                size="lg"
                variant="outline"
                asChild
                className="h-11 flex-1 rounded-xl border-white/25 bg-white/10 px-4 text-sm font-semibold text-white backdrop-blur-md hover:bg-white/18 hover:text-white sm:h-12 sm:flex-none sm:px-6"
              >
                <Link href="/tonight">
                  <Sparkles className="mr-2 h-4 w-4" />
                  30-Sec Movie Picker
                </Link>
              </Button>
              <Link
                href="/movies"
                prefetch={false}
                className="hidden h-12 items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex"
              >
                <span>Browse 80,000+ Movies</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {hero ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-white/70 sm:mt-6 sm:gap-2.5 sm:text-sm">
                {hero.voteAverage ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5 font-semibold tabular-nums text-white backdrop-blur-sm">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    {hero.voteAverage.toFixed(1)}
                  </span>
                ) : null}
                {hero.releaseDate ? (
                  <span className="tabular-nums text-white/75">{new Date(hero.releaseDate).getUTCFullYear()}</span>
                ) : null}
                {hero.genres.slice(0, 3).map(({ genre }) => (
                  <Link
                    key={genre.id}
                    href={`/genre/${genre.slug}`}
                    prefetch={false}
                    className="rounded-lg border border-white/15 bg-black/25 px-2.5 py-0.5 text-xs font-medium text-white/85 backdrop-blur-sm transition hover:border-[#f48a6f]/60 hover:text-white"
                  >
                    {genre.name}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Quick Discovery Chip Bar (Phone swipe strip · Tablet/PC scroll rail with arrows, wheel & drag) */}
      <div className="border-b border-border/65 bg-card/45">
        <div className="mx-auto max-w-[90rem]">
          <HorizontalScrollRail
            tone="surface"
            ariaLabel="Quick discovery shortcuts"
            wheelToHorizontal
            trackClassName="gap-2 px-4 py-3 sm:px-6 lg:px-8"
          >
            {[
              { href: '/popular/trending', label: 'Trending Today', highlight: true },
              { href: '/trailers', label: 'New Trailers' },
              { href: '/in-theaters', label: 'In Theaters' },
              { href: '/upcoming', label: 'Upcoming' },
              { href: `/theme/${seasonalTheme.slug}`, label: seasonalTheme.label },
              { href: '/tonight', label: 'Movie Picker' },
              { href: '/streaming/netflix/in/us', label: 'Netflix US' },
              { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
              { href: '/streaming/ad-supported', label: 'Ad-Supported Streaming' },
              { href: `/box-office/${currentYear}`, label: `${currentYear} Box Office` },
              { href: '/movies/under-90-minutes', label: 'Under 90 min' },
              { href: '/directors', label: 'Top Directors' },
              { href: '/collections', label: 'Franchises' },
              { href: '/stats', label: 'Cinema Stats' },
            ].map((chip) => (
              <Link
                key={chip.href}
                href={chip.href}
                prefetch={false}
                className={
                  chip.highlight
                    ? 'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-primary/35 bg-primary/12 px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/18 sm:text-sm'
                    : 'inline-flex min-h-9 shrink-0 items-center rounded-full border border-border/80 bg-background/85 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:text-sm'
                }
              >
                {chip.highlight ? <Flame className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                {chip.label}
              </Link>
            ))}
          </HorizontalScrollRail>
        </div>
      </div>

      <div className="flex flex-col gap-0.5 py-4 sm:py-8">
        {sections.map((section) => (
          <SectionRenderer key={section.id} section={section} />
        ))}
      </div>

      {/* Upcoming Blockbuster Trailers Strip */}
      {upcomingSpotlight.data.length > 0 ? (
        <section
          aria-labelledby="home-upcoming-heading"
          className="mx-auto w-full max-w-[90rem] px-4 py-5 sm:px-6 sm:py-8 lg:px-8"
        >
          <div className="mb-4 flex items-end justify-between gap-3 sm:mb-6 sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <h2 id="home-upcoming-heading" className="truncate text-xl font-semibold tracking-[-0.035em] sm:text-2xl lg:text-[1.75rem]">
                  Upcoming Trailers
                </h2>
              </div>
              <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
                Most anticipated theatrical previews &amp; release countdowns
              </p>
            </div>
            <Link
              href="/upcoming"
              prefetch={false}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border/80 bg-card/70 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:min-h-10 sm:px-3.5 sm:text-sm"
            >
              <span>Calendar</span>
              <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            </Link>
          </div>
          {upcomingMonths.length > 0 ? (
            <div className="mb-4 flex flex-wrap items-center gap-1.5 sm:mb-5">
              {upcomingMonths.slice(0, 4).map((entry) => (
                <Link
                  key={`home-month-${entry.year}-${entry.month}`}
                  href={upcomingMonthPath(entry.year, entry.month)}
                  prefetch={false}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-3 py-1 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary"
                >
                  <span>{formatUpcomingMonthName(entry.month)} {entry.year}</span>
                  <span className="tabular-nums text-muted-foreground">{entry.count}</span>
                </Link>
              ))}
            </div>
          ) : null}
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-6">
            {upcomingSpotlight.data.map((movie) => (
              <MovieCard
                key={`home-upcoming-${movie.id}`}
                movie={movie}
                className="w-[43vw] max-w-[10.75rem] shrink-0 snap-start sm:w-auto sm:max-w-none"
                badge={formatReleaseCountdown(movie.releaseDate) || formatUpcomingDateShort(movie.releaseDate)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 sm:py-9 lg:px-8">
        <div className="cinema-panel overflow-hidden rounded-xl p-5 sm:p-8 lg:p-10">
          <div className="grid gap-6 lg:grid-cols-[.75fr_1.25fr] lg:items-end lg:gap-8">
            <div>
              <p className="eyebrow">Browse by genre</p>
              <h2 className="mt-2 text-balance text-2xl font-semibold tracking-[-0.04em] sm:text-4xl">
                Follow the mood, not the algorithm.
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {discovery.genres.map((genre) => (
                <Link
                  key={genre.id}
                  href={`/genre/${genre.slug}`}
                  className="hub-card rounded-xl border border-border/80 bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground transition duration-200 hover:border-primary/45 hover:text-primary active:scale-[.98] sm:px-3.5 sm:py-2 sm:text-sm"
                >
                  {genre.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Single subtle below-the-fold Native Partner Picks slot */}
      <div className="mx-auto w-full max-w-[90rem] px-4 sm:px-6 lg:px-8">
        <AdSlot slot="home_mid" />
      </div>

      {/* PageRank Internal Link Strip: Popular Franchise Watch Orders & "Movies Like..." Guides */}
      {(topFranchises.items.length > 0 || discovery.trending.length > 0) ? (
        <section
          aria-labelledby="home-watch-orders-heading"
          className="mx-auto w-full max-w-[90rem] px-4 py-4 sm:px-6 sm:py-6 lg:px-8"
        >
          <div className="grid gap-4 lg:grid-cols-2">
            {topFranchises.items.length > 0 ? (
              <div className="rounded-xl border border-border/80 bg-card/60 p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="home-watch-orders-heading" className="text-sm font-semibold tracking-tight sm:text-base">
                    Popular Franchise Watch Orders
                  </h2>
                  <Link href="/collections" prefetch={false} className="text-xs font-semibold text-primary hover:underline">
                    All franchises →
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {topFranchises.items.slice(0, 8).map((item) => (
                    <Link
                      key={item.slug}
                      href={`/collection/${item.slug}`}
                      prefetch={false}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary"
                    >
                      <span>{cleanFranchiseName(item.title)}</span>
                      <span className="tabular-nums text-muted-foreground">{item.movieCount}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
            {discovery.trending.length > 0 ? (
              <div className="rounded-xl border border-border/80 bg-card/60 p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold tracking-tight sm:text-base">
                    Popular &ldquo;Movies Like…&rdquo; Guides
                  </h2>
                  <Link href="/popular/top-rated" prefetch={false} className="text-xs font-semibold text-primary hover:underline">
                    Top rated →
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {discovery.trending.slice(0, 8).map((movie) => (
                    <Link
                      key={`like-${movie.id}`}
                      href={moviesLikePath(movie.slug)}
                      prefetch={false}
                      className="inline-flex min-h-9 items-center rounded-lg border bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary"
                    >
                      Movies like {movie.title}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <HomeBottomShowcase
        visuals={bottomVisuals}
        totalStudios={STUDIO_CATALOG.length}
        totalThemes={THEME_CATALOG.length}
      />
    </div>
  );
}
