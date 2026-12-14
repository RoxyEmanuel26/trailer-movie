import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Clapperboard, Flame, Play, Search, Sparkles, Star } from 'lucide-react';
import { HomepageService } from '@/lib/services/HomepageService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SectionRenderer } from '@/components/public/SectionRenderer';
import { MovieCard } from '@/components/public/MovieCard';
import { Button } from '@/components/ui/button';
import { JsonLd } from '@/components/seo/JsonLd';
import { absoluteUrl, organizationSchemaId, siteConfig, websiteSchemaId } from '@/lib/site-config';
import { moviePath } from '@/lib/public-routes';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import { formatReleaseCountdown, formatUpcomingDateShort } from '@/lib/upcoming-guides';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { isTransientDatabaseError } from '@/lib/database-errors';
import { logger } from '@/lib/logger';

const homepageTitle = 'MovieFlix: Official Movie Trailers, Cast & Streaming Guide';
const homepageDescription =
  'MovieFlix is an independent movie database and official trailer guide. Preview YouTube trailers, explore cast and crew, and find licensed streaming, rental, and purchase options.';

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
  const resolvedDescription =
    typeof metadata.description === 'string' && metadata.description.trim()
      ? metadata.description.trim()
      : homepageDescription;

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

export const revalidate = 300;

export default async function HomePage() {
  const [discovery, upcomingSpotlight] = await Promise.all([
    HomepageService.getSmartHomepageData(),
    MovieService.getPublicCatalogPage({
      page: 1,
      itemsPerPage: 6,
      upcomingOnly: true,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'asc' }, { id: 'asc' }],
    }).catch(() => ({ data: [], total: 0 })),
  ]);
  if (discovery.availability === 'unavailable') {
    const err = new Error('The movie catalog is temporarily unavailable.');
    (err as Error & { code?: string }).code = 'P1008';
    throw err;
  }
  const { hero, heroBackdrop, heroHeadline: headline, heroTrendingRank, trendingUpdatedAt, sections } = discovery;
  const primaryImage = heroBackdrop ? getTmdbImageUrl(heroBackdrop, 1280) : absoluteUrl('/opengraph-image');
  const homepageModifiedIso = trendingUpdatedAt || new Date().toISOString();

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
          { '@type': 'Organization', '@id': organizationSchemaId(), name: siteConfig.name, url: siteConfig.url, logo: { '@type': 'ImageObject', url: absoluteUrl('/brand/movieflix-icon-512.png'), width: 512, height: 512 }, ...(siteConfig.contactEmail ? { email: siteConfig.contactEmail } : {}) },
          { '@type': 'WebSite', '@id': websiteSchemaId(), name: siteConfig.name, url: siteConfig.url, publisher: { '@id': organizationSchemaId() }, potentialAction: { '@type': 'SearchAction', target: absoluteUrl('/search?q={search_term_string}'), 'query-input': 'required name=search_term_string' } },
          { '@type': 'WebPage', '@id': `${siteConfig.url}#webpage`, url: siteConfig.url, name: homepageTitle, isPartOf: { '@id': websiteSchemaId() }, publisher: { '@id': organizationSchemaId() }, description: homepageDescription, dateModified: homepageModifiedIso, mainEntity: { '@id': `${siteConfig.url}#trending` }, primaryImageOfPage: { '@type': 'ImageObject', url: primaryImage } },
          { '@type': 'ItemList', '@id': `${siteConfig.url}#trending`, name: 'Trending movies on MovieFlix', itemListOrder: 'https://schema.org/ItemListOrderAscending', numberOfItems: discovery.trending.length, itemListElement: discovery.trending.map((movie, index) => ({ '@type': 'ListItem', position: index + 1, url: absoluteUrl(moviePath(movie.slug)), name: movie.title, ...(movie.posterUrl ? { image: movie.posterUrl } : {}) })) },
        ],
      }} />
      <section className="relative isolate min-h-[36rem] overflow-hidden bg-[#0d0e0c] text-white sm:min-h-[42rem] lg:min-h-[46rem]">
        {heroBackdrop ? (
          <Image
            src={heroBackdrop}
            alt={hero ? `${hero.title} movie backdrop` : 'MovieFlix featured movie'}
            fill
            priority
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 100vw, 100vw"
            className="object-cover object-center opacity-70"
          />
        ) : null}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(8,9,8,.96)_0%,rgba(8,9,8,.76)_42%,rgba(8,9,8,.18)_78%),linear-gradient(0deg,rgba(8,9,8,1)_0%,transparent_48%)]" />
        <div className="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_center,white_1px,transparent_1px)] [background-size:18px_18px]" />

        <div className="relative mx-auto flex min-h-[36rem] max-w-[90rem] items-end px-4 pb-14 pt-20 sm:min-h-[42rem] sm:px-6 sm:pb-16 lg:min-h-[46rem] lg:px-8 lg:pb-20 lg:pt-28">
          <div className="max-w-3xl">
            <p className="mb-4 flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-[#f48a6f] sm:mb-5 sm:text-xs sm:tracking-[0.24em]">
              <Clapperboard className="h-4 w-4" />
              {typeof heroTrendingRank === 'number' && heroTrendingRank > 0
                ? `#${heroTrendingRank} Live TMDB Trending · Official Trailer`
                : 'Featured discovery'}
            </p>
            <h1 className="max-w-[17ch] text-balance text-[clamp(2.55rem,12vw,3.6rem)] font-semibold leading-[0.94] tracking-[-0.06em] sm:text-6xl md:text-7xl lg:text-[5.4rem]">
              Official movie trailers, cast &amp; streaming guides
            </h1>
            {headline && hero ? (
              <h2 className="mt-5 text-xl font-semibold tracking-[-0.03em] text-white sm:text-2xl">
                Featured:{' '}
                <Link href={moviePath(hero.slug)} prefetch={false} className="underline-offset-4 hover:text-[#f48a6f] hover:underline">
                  {headline}
                </Link>
              </h2>
            ) : headline ? (
              <h2 className="mt-5 text-xl font-semibold tracking-[-0.03em] text-white sm:text-2xl">Featured: {headline}</h2>
            ) : null}
            {hero?.synopsis ? (
              <p className="mt-5 line-clamp-4 max-w-[62ch] text-pretty text-sm leading-6 text-white/72 sm:mt-6 sm:line-clamp-5 sm:text-base sm:leading-7 lg:line-clamp-none lg:text-lg">
                {hero.synopsis}
              </p>
            ) : (
              <p className="mt-5 line-clamp-4 max-w-xl text-sm leading-6 text-white/72 sm:text-base sm:leading-7 lg:text-lg lg:leading-8">
                Explore MovieFlix for official YouTube trailers, stories, cast, and licensed streaming guides.
              </p>
            )}

            <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2.5 min-[430px]:grid-cols-2 sm:mt-8 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              {hero ? (
                <Button
                  size="lg"
                  asChild
                  className="h-12 w-full rounded-xl px-6 shadow-lg shadow-primary/20 sm:w-auto"
                >
                  <Link href={moviePath(hero.slug)}>
                    <Play className="mr-2 h-4 w-4 fill-current" />
                    Play official trailer
                  </Link>
                </Button>
              ) : null}
              <Button
                size="lg"
                variant="outline"
                asChild
                className="h-12 w-full rounded-xl border-white/25 bg-white/8 px-6 text-white hover:bg-white/15 hover:text-white sm:w-auto"
              >
                <Link href="/tonight">
                  <Sparkles className="mr-2 h-4 w-4" />
                  Pick for tonight
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="h-12 w-full rounded-xl border-white/25 bg-white/8 px-6 text-white hover:bg-white/15 hover:text-white sm:w-auto"
              >
                <Link href="/movies">
                  <Search className="mr-2 h-4 w-4" />
                  Browse catalog
                </Link>
              </Button>
            </div>

            {hero ? (
              <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-white/65 sm:mt-7 sm:gap-3 sm:text-sm">
                {hero.voteAverage ? (
                  <span className="flex items-center gap-1.5 text-white">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    {hero.voteAverage.toFixed(1)}
                  </span>
                ) : null}
                {hero.releaseDate ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(hero.releaseDate).getUTCFullYear()}</span>
                  </>
                ) : null}
                {hero.genres.slice(0, 3).map(({ genre }) => (
                  <Link
                    key={genre.id}
                    href={`/genre/${genre.slug}`}
                    prefetch={false}
                    className="rounded-md border border-white/15 px-2 py-1 transition hover:border-[#f48a6f]/60 hover:text-white"
                  >
                    {genre.name}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-1 py-8 sm:py-12">
        {sections.map((section) => (
          <SectionRenderer key={section.id} section={section} />
        ))}
      </div>

      {/* Upcoming Blockbuster Trailers Strip */}
      {upcomingSpotlight.data.length > 0 ? (
        <section
          aria-labelledby="home-upcoming-heading"
          className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-primary">
                <Flame className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="eyebrow">Coming to theaters</p>
                <h2 id="home-upcoming-heading" className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
                  Most Anticipated Upcoming Trailers
                </h2>
              </div>
            </div>
            <Link
              href="/upcoming"
              prefetch={false}
              className="text-sm font-semibold text-primary hover:underline"
            >
              View full release calendar →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 lg:grid-cols-6">
            {upcomingSpotlight.data.map((movie) => (
              <MovieCard
                key={`home-upcoming-${movie.id}`}
                movie={movie}
                badge={formatReleaseCountdown(movie.releaseDate) || formatUpcomingDateShort(movie.releaseDate)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mx-auto w-full max-w-[90rem] px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <div className="cinema-panel overflow-hidden rounded-[1.5rem] p-5 sm:rounded-[1.75rem] sm:p-8 lg:p-10">
          <div className="grid gap-8 lg:grid-cols-[.75fr_1.25fr] lg:items-end">
            <div>
              <p className="eyebrow mb-3">Browse by genre</p>
              <h2 className="text-balance text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">
                Follow the mood, not the algorithm.
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {discovery.genres.map((genre) => (
                <Link
                  key={genre.id}
                  href={`/genre/${genre.slug}`}
                  className="rounded-xl border bg-background/60 px-3.5 py-2 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary active:scale-[.98]"
                >
                  {genre.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Global Studios & Curated Themes Band */}
      <section className="mx-auto w-full max-w-[90rem] px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border bg-card/55 p-5 sm:p-7">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">US · Europe · Asia</p>
                <h2 className="mt-1 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
                  Iconic Film Studios
                </h2>
              </div>
              <Link href="/studios" prefetch={false} className="text-xs font-semibold text-primary hover:underline">
                All {STUDIO_CATALOG.length} studios →
              </Link>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { slug: 'a24', label: 'A24' },
                { slug: 'blumhouse', label: 'Blumhouse' },
                { slug: 'marvel-studios', label: 'Marvel Studios' },
                { slug: 'pixar', label: 'Pixar' },
                { slug: 'warner-bros', label: 'Warner Bros.' },
                { slug: 'universal-pictures', label: 'Universal' },
                { slug: 'bbc-film', label: 'BBC Film' },
                { slug: 'bfi', label: 'BFI' },
                { slug: 'studiocanal', label: 'StudioCanal' },
                { slug: 'film4', label: 'Film4' },
                { slug: 'pathe', label: 'Pathé' },
                { slug: 'toho', label: 'TOHO' },
                { slug: 'cj-enm', label: 'CJ ENM' },
                { slug: 'kadokawa', label: 'KADOKAWA' },
                { slug: 'toei-animation', label: 'Toei Animation' },
                { slug: 'neon', label: 'NEON' },
              ].map((studio) => (
                <Link
                  key={studio.slug}
                  href={`/studio/${studio.slug}`}
                  prefetch={false}
                  className="rounded-xl border bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                >
                  {studio.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border bg-card/55 p-5 sm:p-7">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">Story Tropes &amp; Subgenres</p>
                <h2 className="mt-1 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
                  Curated Movie Themes
                </h2>
              </div>
              <Link href="/themes" prefetch={false} className="text-xs font-semibold text-primary hover:underline">
                All {THEME_CATALOG.length} themes →
              </Link>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { slug: 'christmas', label: 'Christmas Movies' },
                { slug: 'based-on-true-story', label: 'Based on a True Story' },
                { slug: 'based-on-a-book', label: 'Based on a Book' },
                { slug: 'time-travel', label: 'Time Travel' },
                { slug: 'found-footage', label: 'Found Footage' },
                { slug: 'psychological-thriller', label: 'Psychological Thriller' },
                { slug: 'anime', label: 'Anime Movies' },
                { slug: 'plot-twist', label: 'Plot Twist' },
                { slug: 'heist', label: 'Heist Movies' },
                { slug: 'dystopian', label: 'Dystopian' },
                { slug: 'dark-comedy', label: 'Dark Comedy' },
                { slug: 'folk-horror', label: 'Folk Horror' },
                { slug: 'cyberpunk', label: 'Cyberpunk' },
                { slug: 'martial-arts', label: 'Martial Arts' },
                { slug: 'kaiju', label: 'Kaiju' },
                { slug: 'zombie', label: 'Zombie' },
              ].map((theme) => (
                <Link
                  key={theme.slug}
                  href={`/theme/${theme.slug}`}
                  prefetch={false}
                  className="rounded-xl border bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                >
                  {theme.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[90rem] px-4 pb-8 pt-4 sm:px-6 sm:pb-12 lg:px-8">
        <div className="grid gap-4 border-t pt-7 sm:grid-cols-2 sm:gap-5 lg:grid-cols-5">
          {[
            { href: '/popular/trending', title: 'Trending today', text: 'Live daily and weekly TMDB trending movies with official trailers and streaming guides.' },
            { href: '/upcoming', title: 'Upcoming releases', text: 'Preview verified official trailers and countdowns for upcoming theatrical films.' },
            { href: '/tonight', title: 'What to watch tonight?', text: 'Swipe trailers solo in 30 seconds or match live with your partner or friends.' },
            { href: '/collections', title: 'Franchises in order', text: 'Chronological watch orders and marathon runtimes for 270+ major film series.' },
            { href: '/studios', title: 'Browse by film studio', text: 'Explore A24, Blumhouse, Pixar, BBC Film, StudioCanal, TOHO, CJ ENM, and more.' },
            { href: '/themes', title: 'Movies by theme & trope', text: 'Time travel, true stories, heist, cyberpunk, folk horror, anime, and holiday picks.' },
            { href: '/movies/under-90-minutes', title: 'Under 90 minutes', text: 'Tight, high-impact feature films you can finish on any weeknight.' },
            { href: '/streaming', title: 'Browse by streaming', text: 'Find movies on Netflix, Prime Video, Disney+, Apple TV, Sky, Rakuten TV, and more.' },
            { href: '/countries', title: 'Discover by origin', text: 'Explore movies across US, British, French, Spanish, Nordic, Korean, and Japanese cinema.' },
            { href: '/years', title: 'Years & decades', text: 'Travel from 2020s theatrical slates back through 1990s, 1980s, and classic cinema.' },
          ].map((item) => (
            <Link key={item.href} href={item.href} prefetch={false} className="group rounded-2xl border bg-card/55 p-4 transition hover:border-primary/35 hover:bg-card sm:p-5">
              <h2 className="font-semibold tracking-[-0.02em] group-hover:text-primary">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
