import type { ComponentProps, ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, Compass, Film } from 'lucide-react';
import { MovieCard } from './MovieCard';
import { Pagination } from './Pagination';
import { AdSlot } from '@/components/monetization/AdSlot';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { moviePath } from '@/lib/public-routes';
import { pagePath } from '@/lib/pagination';
import { buildFaqJsonLd, type MovieFaqItem } from '@/lib/movie-aeo';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import type { RelatedGuideLink } from '@/lib/programmatic-guides';

type CatalogMovie = ComponentProps<typeof MovieCard>['movie'];

interface CatalogPageProps {
  eyebrow: string;
  title: string;
  description: string;
  quickAnswer?: string;
  path: string;
  movies: CatalogMovie[];
  totalMovies: number;
  currentPage: number;
  itemsPerPage?: number;
  emptyMessage?: string;
  breadcrumbs?: Array<{ name: string; path: string }>;
  facts?: Array<{ label: string; value: string }>;
  relatedHeading?: string;
  relatedLinks?: RelatedGuideLink[];
  faqs?: MovieFaqItem[];
  dateModified?: string | null;
  itemListOrder?: 'ascending' | 'descending';
  showSummaryTable?: boolean;
  summaryTableTitle?: string;
  cardBadges?: Array<string | null>;
  getCardBadge?: (movie: CatalogMovie, index: number) => string | null;
  paginationQuery?: Record<string, string | undefined>;
  hidePagination?: boolean;
  nofollowDeepPages?: boolean;
  headerSlot?: ReactNode;
  headerControls?: ReactNode;
}

export function CatalogPage({
  eyebrow,
  title,
  description,
  quickAnswer,
  path,
  movies,
  totalMovies,
  currentPage,
  itemsPerPage = 24,
  emptyMessage = 'No movies are available in this section yet.',
  breadcrumbs = [],
  facts = [],
  relatedHeading = 'Explore related guides',
  relatedLinks = [],
  faqs = [],
  dateModified = null,
  itemListOrder = 'descending',
  showSummaryTable = false,
  summaryTableTitle,
  cardBadges,
  getCardBadge,
  paginationQuery,
  hidePagination = false,
  nofollowDeepPages = false,
  headerSlot,
  headerControls,
}: CatalogPageProps) {
  const canonicalPath = pagePath(path, currentPage);
  const canonicalFullUrl = absoluteUrl(canonicalPath);
  const breadcrumbId = `${canonicalFullUrl}#breadcrumb`;
  const breadcrumbItems = [
    { name: 'Home', path: '/' },
    ...breadcrumbs,
    ...(currentPage > 1
      ? [
          { name: title, path },
          { name: `Page ${currentPage}`, path: canonicalPath },
        ]
      : [{ name: title, path }]),
  ];
  const pageTitle = currentPage > 1 ? `${title} — Page ${currentPage}` : title;
  const listId = `${canonicalFullUrl}#movies`;
  const faqNode = currentPage === 1 && faqs.length > 0 ? buildFaqJsonLd(canonicalFullUrl, faqs) : null;
  const formattedUpdated = dateModified
    ? (() => {
        const parsed = new Date(dateModified);
        return Number.isFinite(parsed.getTime())
          ? new Intl.DateTimeFormat('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              timeZone: 'UTC',
            }).format(parsed)
          : null;
      })()
    : null;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalFullUrl}#webpage`,
        url: canonicalFullUrl,
        name: pageTitle,
        description,
        inLanguage: 'en',
        ...(dateModified ? { dateModified } : {}),
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': breadcrumbId },
        mainEntity: { '@id': listId },
        speakable: buildSpeakableJsonLd(),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumbId,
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
        name: pageTitle,
        ...(itemListOrder
          ? {
              itemListOrder:
                itemListOrder === 'ascending'
                  ? 'https://schema.org/ItemListOrderAscending'
                  : 'https://schema.org/ItemListOrderDescending',
            }
          : {}),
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

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-6 sm:px-6 sm:py-10 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav
        aria-label="Breadcrumb"
        className="mb-5 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground sm:mb-7"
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

      <header className={headerControls || headerSlot ? 'mb-5 max-w-3xl sm:mb-7' : 'mb-7 max-w-3xl sm:mb-10'}>
        <p className="eyebrow mb-2.5 sm:mb-3">{eyebrow}</p>
        <h1 className="text-balance text-3xl font-semibold leading-[1.06] tracking-[-0.045em] sm:text-5xl lg:text-[3.5rem]">
          {title}
        </h1>
        <p
          data-speakable={quickAnswer && currentPage === 1 ? undefined : 'summary'}
          className="mt-3.5 max-w-[65ch] text-sm leading-6 text-muted-foreground sm:mt-4 sm:text-lg sm:leading-7"
        >
          {description}
        </p>
        {quickAnswer && currentPage === 1 ? (
          <p
            data-speakable="summary"
            className="mt-4 rounded-xl border bg-card/60 px-4 py-3 text-sm leading-6 text-foreground/90"
          >
            {quickAnswer}
          </p>
        ) : null}
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>
            <span className="font-semibold tabular-nums text-foreground">
              {totalMovies.toLocaleString('en-US')}
            </span>{' '}
            {totalMovies === 1 ? 'movie' : 'movies'}
          </span>
          {dateModified && formattedUpdated ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-xs">
                Updated <time dateTime={dateModified}>{formattedUpdated}</time>
              </span>
            </>
          ) : null}
        </p>
        {facts.length ? (
          <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-3 border-t pt-5 text-sm">
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt className="text-muted-foreground">{fact.label}</dt>
                <dd className="mt-0.5 font-semibold text-foreground">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </header>

      {(headerControls || headerSlot) ? (
        <div className="mb-7 w-full sm:mb-8">{headerControls || headerSlot}</div>
      ) : null}

      {movies.length ? (
        <section aria-labelledby="catalog-grid-heading">
          <h2 id="catalog-grid-heading" className="sr-only">
            {title} catalog
          </h2>
          <div className="mb-10 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:mb-12 lg:grid-cols-6 lg:gap-y-8">
            {movies.slice(0, 12).map((movie, index) => (
              <MovieCard
                key={movie.id}
                movie={movie}
                priority={index === 0}
                headingLevel="h3"
                badge={getCardBadge ? getCardBadge(movie, index) : cardBadges ? (cardBadges[index] ?? null) : null}
              />
            ))}
            {movies.length > 12 ? (
              <AdSlot slot="catalog_mid" className="col-span-full my-2" />
            ) : null}
            {movies.slice(12).map((movie, offset) => {
              const index = offset + 12;
              return (
                <MovieCard
                  key={movie.id}
                  movie={movie}
                  priority={false}
                  headingLevel="h3"
                  badge={getCardBadge ? getCardBadge(movie, index) : cardBadges ? (cardBadges[index] ?? null) : null}
                />
              );
            })}
          </div>
          {!hidePagination && totalMovies > itemsPerPage ? (
            <Pagination
              basePath={path}
              query={paginationQuery}
              nofollowDeepPages={nofollowDeepPages}
              currentPage={currentPage}
              itemsPerPage={itemsPerPage}
              totalItems={totalMovies}
            />
          ) : null}
          <AdSlot slot="catalog_bottom" />
        </section>
      ) : (
        <div className="cinema-panel flex flex-col items-center justify-center rounded-2xl px-5 py-16 text-center sm:px-6 sm:py-24">
          <span className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-muted">
            <Film className="h-6 w-6 text-muted-foreground" />
          </span>
          <p className="text-xl font-semibold">No movies found</p>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{emptyMessage}</p>
          <Link href="/movies" className="mt-6 text-sm font-semibold text-primary hover:underline">
            Browse all movies
          </Link>
        </div>
      )}

      {showSummaryTable && currentPage === 1 && movies.length >= 3 ? (
        <section
          aria-labelledby="catalog-summary-table-heading"
          className="mt-10 overflow-hidden rounded-2xl border bg-card/55 sm:mt-12"
        >
          <div className="border-b px-5 py-4">
            <h2 id="catalog-summary-table-heading" className="text-lg font-semibold tracking-tight">
              {summaryTableTitle || `Top ${Math.min(10, movies.length)} ${title} at a Glance`}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Quick comparison table of top titles in {title}, including release year, age rating, runtime, and audience score
              </caption>
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">#</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Title</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Year</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Age Rating</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Runtime</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Audience Score</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {movies.slice(0, 10).map((movie, idx) => {
                  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                  const score =
                    typeof movie.voteAverage === 'number' && movie.voteAverage > 0
                      ? `${movie.voteAverage.toFixed(1)}/10`
                      : '—';
                  return (
                    <tr key={`summary-${movie.id}`} className="transition-colors hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                        {idx + 1}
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
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                        {year || 'TBA'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-muted-foreground">
                        {movie.mpaaRating || 'NR'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                        {movie.runtimeMinutes ? `${movie.runtimeMinutes} min` : 'TBA'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums font-medium text-foreground">
                        {score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {relatedLinks.length > 0 ? (
        <section
          aria-labelledby="related-guides-heading"
          className="mt-12 rounded-2xl border bg-card/55 p-5 sm:mt-14 sm:p-7"
        >
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            <Compass className="h-4 w-4" aria-hidden="true" />
            <h2 id="related-guides-heading">{relatedHeading}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {relatedLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-background/80 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
              >
                <span>{link.label}</span>
                {typeof link.count === 'number' ? (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {link.count.toLocaleString('en-US')}
                  </span>
                ) : null}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {currentPage === 1 && faqs.length > 0 ? (
        <section
          aria-labelledby="catalog-faq-heading"
          className="mt-10 max-w-4xl sm:mt-12"
        >
          <h2 id="catalog-faq-heading" className="mb-4 text-xl font-semibold tracking-[-0.025em]">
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
