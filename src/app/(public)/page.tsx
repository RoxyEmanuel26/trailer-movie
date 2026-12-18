import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CalendarClock, ChevronRight, Clapperboard, Flame, Play, Sparkles, Star } from 'lucide-react';
import { HomepageService } from '@/lib/services/HomepageService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SectionRenderer } from '@/components/public/SectionRenderer';
import { MovieCard } from '@/components/public/MovieCard';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { Button } from '@/components/ui/button';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildOrganizationJsonLd, buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { absoluteUrl, normalizeMetaDescription, organizationSchemaId, siteConfig, websiteSchemaId } from '@/lib/site-config';
import { moviePath } from '@/lib/public-routes';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import { formatReleaseCountdown, formatUpcomingDateShort } from '@/lib/upcoming-guides';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { isTransientDatabaseError } from '@/lib/database-errors';
import { logger } from '@/lib/logger';

const homepageTitle = 'MovieFlix: 80,000+ Official Trailers & Streaming Guides';
const homepageDescription =
  'Preview official YouTube trailers, verified cast, and ratings for 80,000+ films. Compare licensed streaming across the US, UK, Canada, Europe & Asia.';

export async function generateMetadata(): Promise<Metadata> {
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
      robots: { index: false, follow: true },
      openGraph: { type: 'website', url: absoluteUrl('/'), siteName: siteConfig.name },
      twitter: { card: 'summary_large_image' },
    };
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
  const [discovery, upcomingSpotlight, dbLastModified] = await Promise.all([
    HomepageService.getSmartHomepageData(),
    MovieService.getPublicCatalogPage({
      page: 1,
      itemsPerPage: 6,
      upcomingOnly: true,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }, { id: 'asc' }],
    }).catch(() => ({ data: [], total: 0 })),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (discovery.availability === 'unavailable') {
    const err = new Error('The movie catalog is temporarily unavailable.');
    (err as Error & { code?: string }).code = 'P1008';
    throw err;
  }
  const { hero, heroBackdrop, heroHeadline: headline, heroTrendingRank, trendingUpdatedAt, sections } = discovery;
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
          buildOrganizationJsonLd(),
          {
            '@type': 'WebSite',
            '@id': websiteSchemaId(),
            name: siteConfig.name,
            url: siteConfig.url,
            inLanguage: 'en',
            publisher: { '@id': organizationSchemaId() },
            potentialAction: {
              '@type': 'SearchAction',
              target: absoluteUrl('/search?q={search_term_string}'),
              'query-input': 'required name=search_term_string',
            },
          },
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
            priority
            sizes="100vw"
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

            {hero?.synopsis ? (
              <p
                data-speakable="summary"
                className="mt-3 line-clamp-3 max-w-[58ch] text-pretty text-sm leading-relaxed text-white/76 sm:mt-4 sm:line-clamp-4 sm:text-base sm:leading-7 lg:text-[1.05rem]"
              >
                {hero.synopsis}
              </p>
            ) : (
              <p
                data-speakable="summary"
                className="mt-3 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/76 sm:mt-4 sm:text-base sm:leading-7 lg:text-[1.05rem]"
              >
                Preview verified YouTube trailers, audience ratings, cast credits, and licensed streaming availability across 26 markets.
              </p>
            )}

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
              { href: '/in-theaters', label: 'In Theaters' },
              { href: '/upcoming', label: 'Upcoming' },
              { href: '/tonight', label: 'Movie Picker' },
              { href: '/streaming/netflix/in/us', label: 'Netflix US' },
              { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
              { href: '/movies/under-90-minutes', label: 'Under 90 min' },
              { href: '/popular/highest-grossing', label: 'Box Office' },
              { href: '/popular/top-rated', label: 'Top Rated' },
              { href: '/collections', label: 'Franchises' },
              { href: '/studio/studio-ghibli', label: 'Studio Ghibli' },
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
        <div className="cinema-panel overflow-hidden rounded-2xl p-5 sm:rounded-[1.75rem] sm:p-8 lg:p-10">
          <div className="grid gap-6 lg:grid-cols-[.75fr_1.25fr] lg:items-end lg:gap-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Browse by genre</p>
              <h2 className="mt-2 text-balance text-2xl font-semibold tracking-[-0.04em] sm:text-4xl">
                Follow the mood, not the algorithm.
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {discovery.genres.map((genre) => (
                <Link
                  key={genre.id}
                  href={`/genre/${genre.slug}`}
                  className="rounded-xl border border-border/80 bg-background/75 px-3 py-1.5 text-xs font-medium transition duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:text-primary active:scale-[.98] sm:px-3.5 sm:py-2 sm:text-sm"
                >
                  {genre.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Tier-1 Regional Streaming Guides Band */}
      <section className="mx-auto w-full max-w-[90rem] px-4 py-3 sm:px-6 sm:py-5 lg:px-8">
        <div className="rounded-2xl border border-border/80 bg-card/55 p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.025em] sm:text-2xl">
                Licensed Streaming Catalogs by Country
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                Verified regional catalogs across the US, UK, Canada, Australia, Europe, Japan &amp; South Korea
              </p>
            </div>
            <Link href="/streaming" prefetch={false} className="text-xs font-semibold text-primary hover:underline sm:text-sm">
              All platforms →
            </Link>
          </div>
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            {[
              { href: '/streaming/netflix/in/us', label: 'Netflix US' },
              { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
              { href: '/streaming/netflix/in/canada', label: 'Netflix Canada' },
              { href: '/streaming/netflix/in/australia', label: 'Netflix Australia' },
              { href: '/streaming/prime-video/in/us', label: 'Prime Video US' },
              { href: '/streaming/prime-video/in/uk', label: 'Prime Video UK' },
              { href: '/streaming/disney-plus/in/us', label: 'Disney+ US' },
              { href: '/streaming/disney-plus/in/uk', label: 'Disney+ UK' },
              { href: '/streaming/max/in/us', label: 'Max US' },
              { href: '/streaming/netflix/in/germany', label: 'Netflix Germany' },
              { href: '/streaming/netflix/in/france', label: 'Netflix France' },
              { href: '/streaming/netflix/in/spain', label: 'Netflix Spain' },
              { href: '/streaming/netflix/in/japan', label: 'Netflix Japan' },
              { href: '/streaming/netflix/in/south-korea', label: 'Netflix South Korea' },
              { href: '/streaming/sky', label: 'Sky & NOW UK' },
              { href: '/streaming/bbc-iplayer', label: 'BBC iPlayer UK' },
              { href: '/streaming/shudder', label: 'Shudder Horror' },
              { href: '/streaming/u-next', label: 'U-NEXT Japan' },
              { href: '/streaming/watcha', label: 'Watcha Korea' },
              { href: '/streaming/viaplay', label: 'Viaplay Nordic' },
            ].map((guide) => (
              <Link
                key={guide.href}
                href={guide.href}
                prefetch={false}
                className="rounded-xl border border-border/80 bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
              >
                {guide.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Global Studios & Curated Themes Band */}
      <section className="mx-auto w-full max-w-[90rem] px-4 py-3 sm:px-6 sm:py-5 lg:px-8">
        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border/80 bg-card/55 p-5 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.025em] sm:text-2xl">
                  Iconic Film Studios
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">US · Europe · Asia</p>
              </div>
              <Link href="/studios" prefetch={false} className="text-xs font-semibold text-primary hover:underline sm:text-sm">
                All {STUDIO_CATALOG.length} →
              </Link>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {[
                { slug: 'a24', label: 'A24' },
                { slug: 'studio-ghibli', label: 'Studio Ghibli' },
                { slug: 'blumhouse', label: 'Blumhouse' },
                { slug: 'marvel-studios', label: 'Marvel Studios' },
                { slug: 'pixar', label: 'Pixar' },
                { slug: 'syncopy', label: 'Syncopy' },
                { slug: 'warner-bros', label: 'Warner Bros.' },
                { slug: 'universal-pictures', label: 'Universal' },
                { slug: 'bbc-film', label: 'BBC Film' },
                { slug: 'studiocanal', label: 'StudioCanal' },
                { slug: 'film4', label: 'Film4' },
                { slug: 'working-title-films', label: 'Working Title' },
                { slug: 'toho', label: 'TOHO' },
                { slug: 'cj-enm', label: 'CJ ENM' },
                { slug: 'mappa', label: 'MAPPA' },
                { slug: 'neon', label: 'NEON' },
              ].map((studio) => (
                <Link
                  key={studio.slug}
                  href={`/studio/${studio.slug}`}
                  prefetch={false}
                  className="rounded-xl border border-border/80 bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                >
                  {studio.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-border/80 bg-card/55 p-5 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.025em] sm:text-2xl">
                  Curated Movie Themes
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Story tropes &amp; subgenres</p>
              </div>
              <Link href="/themes" prefetch={false} className="text-xs font-semibold text-primary hover:underline sm:text-sm">
                All {THEME_CATALOG.length} →
              </Link>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {[
                { slug: 'christmas', label: 'Christmas Movies' },
                { slug: 'halloween', label: 'Halloween Movies' },
                { slug: 'based-on-true-story', label: 'Based on a True Story' },
                { slug: 'based-on-a-book', label: 'Based on a Book' },
                { slug: 'time-travel', label: 'Time Travel' },
                { slug: 'cult-classics', label: 'Cult Classics' },
                { slug: 'found-footage', label: 'Found Footage' },
                { slug: 'psychological-thriller', label: 'Psychological Thriller' },
                { slug: 'anime', label: 'Anime Movies' },
                { slug: 'plot-twist', label: 'Plot Twist' },
                { slug: 'feel-good', label: 'Feel-Good Movies' },
                { slug: 'date-night', label: 'Date Night' },
                { slug: 'heist', label: 'Heist Movies' },
                { slug: 'dystopian', label: 'Dystopian' },
                { slug: 'disaster', label: 'Disaster Movies' },
                { slug: 'cyberpunk', label: 'Cyberpunk' },
              ].map((theme) => (
                <Link
                  key={theme.slug}
                  href={`/theme/${theme.slug}`}
                  prefetch={false}
                  className="rounded-xl border border-border/80 bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                >
                  {theme.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[90rem] px-4 pb-8 pt-4 sm:px-6 sm:pb-12 lg:px-8">
        <div className="grid grid-cols-2 gap-3 border-t border-border/75 pt-6 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
          {[
            { href: '/in-theaters', title: 'Now in theaters', text: 'Current theatrical cinema releases with official YouTube trailers, cast lists, and ratings.' },
            { href: '/popular/trending', title: 'Trending today', text: 'Live daily and weekly trending movies with official trailers and licensed streaming guides.' },
            { href: '/upcoming', title: 'Upcoming calendar', text: 'Confirmed theatrical release dates, monthly schedules, countdowns, and official studio trailers.' },
            { href: '/tonight', title: '30-sec movie picker', text: 'Swipe trailers solo in 30 seconds or match live with your partner or friends.' },
            { href: '/collections', title: 'Franchises in order', text: 'Chronological watch orders and total marathon runtimes for major movie series.' },
            { href: '/studios', title: 'Film studios', text: 'Browse filmographies from A24, Studio Ghibli, Blumhouse, Pixar, BBC Film, TOHO, and CJ ENM.' },
            { href: '/themes', title: 'Themes & moods', text: 'Halloween, Christmas, plot twists, true stories, cult classics, heist, anime, and date night picks.' },
            { href: '/movies/under-90-minutes', title: 'Under 90 minutes', text: 'Tight, high-impact feature films you can finish on any weeknight, plus PG-13 & family guides.' },
            { href: '/streaming', title: 'Streaming catalogs', text: 'Compare movies on Netflix, Prime Video, Disney+, Apple TV, BBC iPlayer, Shudder, and Sky.' },
            { href: '/stats', title: 'Cinema data report', text: 'Live benchmarks comparing streaming catalog sizes across 26 markets and runtime trends by decade.' },
          ].map((item) => (
            <Link key={item.href} href={item.href} prefetch={false} className="group rounded-2xl border border-border/80 bg-card/55 p-3.5 transition hover:border-primary/40 hover:bg-card sm:p-5">
              <h2 className="text-sm font-semibold tracking-[-0.02em] group-hover:text-primary sm:text-base">{item.title}</h2>
              <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-muted-foreground sm:mt-2 sm:line-clamp-none sm:text-sm sm:leading-6">{item.text}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
