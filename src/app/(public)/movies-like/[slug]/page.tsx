import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { ArrowDown, ChevronDown, Compass, Film, Play, Sparkles } from 'lucide-react';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { JsonLd } from '@/components/seo/JsonLd';
import { MoviesLikeGrid, type MoviesLikeGridItem } from '@/components/public/MoviesLikeGrid';
import { AdSlot } from '@/components/monetization/AdSlot';
import { moviePath } from '@/lib/public-routes';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildFaqJsonLd } from '@/lib/movie-aeo';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import {
  analyzeMovieSimilarity,
  buildMoviesLikeGuideContent,
  isEligibleForMoviesLikeIndex,
  MOVIES_LIKE_MIN_VOTES,
} from '@/lib/movies-like';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

function toSimilaritySource(
  movie: NonNullable<Awaited<ReturnType<typeof MovieService.getSimilarMoviesGuide>>>['guide']['movie'],
) {
  return {
    id: movie.id,
    title: movie.title,
    slug: movie.slug,
    releaseDate: movie.releaseDate,
    runtimeMinutes: movie.runtimeMinutes,
    voteAverage: movie.voteAverage,
    voteCount: movie.voteCount,
    importQualityStatus: movie.importQualityStatus,
    genres: movie.genres,
    keywords: movie.keywords,
    directors: movie.people.map((p) => p.person.name),
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await MovieService.getSimilarMoviesGuide(slug);
  if (!result || result.guide.recommendations.length === 0) notFound();
  if (result.shouldRedirect) permanentRedirect(result.canonicalPath);

  const { movie, recommendations } = result.guide;
  const source = toSimilaritySource(movie);
  const analyzed = recommendations.map((rec) =>
    analyzeMovieSimilarity(source, {
      ...rec,
      directors: rec.people.map((p) => p.person.name),
    }),
  );
  const content = buildMoviesLikeGuideContent(source, analyzed);
  const indexable = isEligibleForMoviesLikeIndex({
    importQualityStatus: movie.importQualityStatus,
    voteCount: movie.voteCount,
    recommendationCount: recommendations.length,
  });

  return SeoService.generateMetadata('MoviesLikeGuide', movie.id, {
    title: content.metaTitle,
    description: content.metaDescription,
    useRouteOpenGraphImage: true,
    path: result.canonicalPath,
    indexable,
  });
}

export default async function MoviesLikePage({ params }: PageProps) {
  const { slug } = await params;
  const result = await MovieService.getSimilarMoviesGuide(slug);
  if (!result || result.guide.recommendations.length === 0) notFound();
  if (result.shouldRedirect) permanentRedirect(result.canonicalPath);

  const { movie, recommendations } = result.guide;
  const source = toSimilaritySource(movie);
  const analyzed = recommendations.map((rec) =>
    analyzeMovieSimilarity(source, {
      ...rec,
      directors: rec.people.map((p) => p.person.name),
    }),
  );
  const content = buildMoviesLikeGuideContent(source, analyzed);

  const canonicalFullUrl = absoluteUrl(result.canonicalPath);
  const sourceWatchPath = moviePath(movie.slug);
  const primaryGenre = movie.genres[0]?.genre || null;
  const breadcrumbItems = [
    { name: 'Home', path: '/' },
    { name: 'Movies', path: '/movies' },
    ...(primaryGenre ? [{ name: primaryGenre.name, path: `/genre/${primaryGenre.slug}` }] : []),
    { name: movie.title, path: sourceWatchPath },
    { name: `Movies Like ${movie.title}`, path: result.canonicalPath },
  ];

  const listId = `${canonicalFullUrl}#recommendations`;
  const breadcrumbId = `${canonicalFullUrl}#breadcrumb`;
  const updatedIso = movie.updatedAt.toISOString();
  const formattedUpdated = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(movie.updatedAt);
  const faqNode = content.faqs.length > 0 ? buildFaqJsonLd(canonicalFullUrl, content.faqs) : null;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalFullUrl}#webpage`,
        url: canonicalFullUrl,
        name: content.heading,
        description: content.metaDescription,
        inLanguage: 'en',
        dateModified: updatedIso,
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': breadcrumbId },
        mainEntity: { '@id': listId },
        speakable: buildSpeakableJsonLd(),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumbId,
        itemListElement: breadcrumbItems.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.name,
          item: absoluteUrl(item.path),
        })),
      },
      {
        '@type': 'ItemList',
        '@id': listId,
        name: `Best Movies Like ${content.titleWithYear}`,
        numberOfItems: analyzed.length,
        itemListElement: analyzed.map((item, idx) => {
          const itemUrl = absoluteUrl(moviePath(item.movie.slug));
          const datePublished = item.movie.releaseDate
            ? new Date(item.movie.releaseDate).toISOString().slice(0, 10)
            : undefined;
          return {
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'Movie',
              name: item.movie.title,
              url: itemUrl,
              ...(datePublished ? { datePublished } : {}),
              ...(item.movie.posterUrl ? { image: getTmdbImageUrl(item.movie.posterUrl, 780) } : {}),
            },
          };
        }),
      },
      ...(faqNode ? [faqNode] : []),
    ],
  };

  const gridItems: MoviesLikeGridItem[] = analyzed.map((item, idx) => ({
    id: item.movie.id,
    tmdbId: item.movie.tmdbId ?? null,
    title: item.movie.title,
    slug: item.movie.slug,
    posterUrl: item.movie.posterUrl,
    year: item.year,
    voteAverage: item.movie.voteAverage ?? null,
    runtimeMinutes: item.movie.runtimeMinutes ?? null,
    runtimeComparison: item.runtimeComparison,
    isShorter: Boolean(
      movie.runtimeMinutes &&
        item.movie.runtimeMinutes &&
        item.movie.runtimeMinutes < movie.runtimeMinutes,
    ),
    synopsis: item.movie.synopsis ?? null,
    reasonText: item.reasonText,
    providerNames: item.providerNames,
    youtubeTrailerId: item.movie.youtubeTrailerId ?? null,
    hasSiblingGuide:
      item.movie.importQualityStatus === 'READY' &&
      (item.movie.voteCount ?? 0) >= MOVIES_LIKE_MIN_VOTES,
    rank: idx + 1,
  }));

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav
        aria-label="Breadcrumb"
        className="mb-6 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground sm:mb-8"
      >
        {breadcrumbItems.map((item, index) => (
          <span key={item.path} className="flex items-center gap-2">
            {index > 0 ? <span aria-hidden="true">/</span> : null}
            {index === breadcrumbItems.length - 1 ? (
              <span aria-current="page" className="text-foreground">
                {item.name}
              </span>
            ) : (
              <Link href={item.path} prefetch={false} className="transition-colors hover:text-primary">
                {item.name}
              </Link>
            )}
          </span>
        ))}
      </nav>

      {/* Source Movie Hero Banner */}
      <header className="cinema-panel mb-10 overflow-hidden rounded-3xl p-5 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <Link
            href={sourceWatchPath}
            prefetch={false}
            className="relative aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-2xl border bg-muted shadow-lg sm:w-36"
          >
            {movie.posterUrl ? (
              <Image
                src={movie.posterUrl}
                alt={`${content.titleWithYear} poster`}
                fill
                preload
                fetchPriority="high"
                sizes="144px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Film className="h-8 w-8 text-muted-foreground/40" />
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-2 inline-flex items-center gap-1.5 text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Curated Recommendation Guide
            </p>
            <h1 className="text-balance text-3xl font-semibold leading-[1.05] tracking-[-0.045em] sm:text-4xl lg:text-5xl">
              {content.heading}{' '}
              {content.sourceYear ? (
                <span className="font-normal text-muted-foreground">({content.sourceYear})</span>
              ) : null}
            </h1>
            <p
              data-speakable="summary"
              className="mt-3 max-w-[68ch] text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7"
            >
              {content.intro}
            </p>
            <p className="mt-2.5 text-xs text-muted-foreground">
              Comparison updated <time dateTime={updatedIso}>{formattedUpdated}</time>
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Link
                href={sourceWatchPath}
                prefetch={false}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Watch {movie.title} Trailer</span>
              </Link>
              <a
                href="#comparison-table-heading"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:text-primary"
              >
                <span>Jump to Comparison Table</span>
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Ranked Similar Movies Grid with Interactive Filters, Trailers & Watchlist */}
      <section aria-labelledby="similar-picks-heading" className="mb-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="similar-picks-heading" className="text-2xl font-semibold tracking-[-0.03em]">
              Top {analyzed.length} Picks Similar to {movie.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Compared by shared themes, genres, runtime, ratings, and licensed streaming availability
            </p>
          </div>
        </div>

        <MoviesLikeGrid sourceTitle={movie.title} items={gridItems} />
      </section>

      {/* Quick Comparison Table */}
      <section
        aria-labelledby="comparison-table-heading"
        className="mb-12 scroll-mt-24 overflow-hidden rounded-2xl border bg-card/55"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4 sm:px-6">
          <h2 id="comparison-table-heading" className="text-lg font-semibold tracking-[-0.02em]">
            Side-by-Side Comparison: Movies Like {movie.title}
          </h2>
          <span className="text-xs text-muted-foreground md:hidden">Swipe table →</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[42rem] text-left text-sm">
            <caption className="sr-only">
              Side-by-side comparison of movies similar to {content.titleWithYear}, including release year, rating, runtime delta, theme overlap, and licensed streaming platforms
            </caption>
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">#</th>
                <th scope="col" className="sticky left-0 z-10 bg-muted/95 px-4 py-3 font-semibold backdrop-blur-xs">Movie</th>
                <th scope="col" className="px-4 py-3 font-semibold">Year</th>
                <th scope="col" className="px-4 py-3 font-semibold">Rating</th>
                <th scope="col" className="px-4 py-3 font-semibold">Runtime</th>
                <th scope="col" className="px-4 py-3 font-semibold">Runtime Delta</th>
                <th scope="col" className="px-4 py-3 font-semibold">Why It Matches</th>
                <th scope="col" className="px-4 py-3 font-semibold">Streaming</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr className="bg-primary/[0.06]">
                <td className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-primary">Ref</td>
                <td className="sticky left-0 z-10 bg-card/95 px-4 py-3 font-semibold backdrop-blur-xs">
                  <Link href={sourceWatchPath} prefetch={false} className="text-foreground hover:text-primary hover:underline">
                    {movie.title}
                  </Link>
                </td>
                <td className="px-4 py-3 tabular-nums text-muted-foreground">{content.sourceYear ?? '—'}</td>
                <td className="px-4 py-3 tabular-nums font-semibold">
                  {movie.voteAverage && movie.voteAverage > 0 ? `${movie.voteAverage.toFixed(1)}/10` : '—'}
                </td>
                <td className="px-4 py-3 tabular-nums text-muted-foreground">
                  {movie.runtimeMinutes ? `${movie.runtimeMinutes} min` : '—'}
                </td>
                <td className="px-4 py-3 text-xs font-medium text-primary">Baseline</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">Reference film for comparison</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  <Link href={sourceWatchPath} prefetch={false} className="font-medium text-primary hover:underline">
                    View details
                  </Link>
                </td>
              </tr>
              {analyzed.map((item, idx) => (
                <tr key={item.movie.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3 font-semibold tabular-nums text-muted-foreground">{idx + 1}</td>
                  <td className="sticky left-0 z-10 bg-card/95 px-4 py-3 font-medium backdrop-blur-xs">
                    <Link
                      href={moviePath(item.movie.slug)}
                      prefetch={false}
                      className="text-foreground hover:text-primary hover:underline"
                    >
                      {item.movie.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{item.year ?? '—'}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {item.movie.voteAverage && item.movie.voteAverage > 0 ? `${item.movie.voteAverage.toFixed(1)}/10` : '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {item.movie.runtimeMinutes ? `${item.movie.runtimeMinutes} min` : '—'}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                    {item.runtimeComparison ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{item.reasonText}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {item.providerNames.length > 0 ? item.providerNames.slice(0, 3).join(', ') : 'Check page'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <AdSlot slot="guide_mid" />

      {/* FAQ Section */}
      {content.faqs.length > 0 ? (
        <section aria-labelledby="movies-like-faq-heading" className="max-w-4xl">
          <h2 id="movies-like-faq-heading" className="mb-4 text-xl font-semibold tracking-[-0.025em]">
            Frequently asked questions
          </h2>
          <div className="divide-y overflow-hidden rounded-2xl border bg-card/50">
            {content.faqs.map((faq, index) => (
              <details
                key={faq.question}
                open={index === 0}
                className="group/faq px-5 py-3.5 transition-colors open:bg-card/90"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground sm:text-base [&::-webkit-details-marker]:hidden">
                  <span>{faq.question}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/faq:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 max-w-[68ch] pb-1 text-sm leading-6 text-muted-foreground sm:leading-7">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      {/* Keep Exploring Strip */}
      <section
        aria-labelledby="movies-like-explore-heading"
        className="mt-12 rounded-2xl border bg-card/55 p-5 sm:p-6"
      >
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          <Compass className="h-4 w-4" aria-hidden="true" />
          <h2 id="movies-like-explore-heading">Keep exploring</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={sourceWatchPath}
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
          >
            {movie.title} Trailer &amp; Cast
          </Link>
          {primaryGenre ? (
            <Link
              href={`/genre/${primaryGenre.slug}`}
              prefetch={false}
              className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
            >
              More {primaryGenre.name} Movies
            </Link>
          ) : null}
          <Link
            href="/movies/under-2-hours"
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
          >
            Movies Under 2 Hours
          </Link>
          <Link
            href="/streaming"
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
          >
            Streaming Guides
          </Link>
          <Link
            href="/tonight"
            prefetch={false}
            className="inline-flex min-h-10 items-center rounded-xl border border-primary/35 bg-primary/8 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary/15 sm:text-sm"
          >
            30-Sec Movie Picker →
          </Link>
        </div>
      </section>
    </div>
  );
}
