import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Star, Film, ChevronDown } from 'lucide-react';
import { ResponsiveDetails } from '@/components/public/ResponsiveDetails';
import { PersonService } from '@/lib/services/PersonService';
import { SeoService } from '@/lib/services/SeoService';
import { JsonLd } from '@/components/seo/JsonLd';
import { PersonRepository } from '@/lib/repositories/PersonRepository';
import { EntityViewTracker } from '@/components/public/EntityViewTracker';
import { moviePath } from '@/lib/public-routes';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import { buildFaqJsonLd, type MovieFaqItem } from '@/lib/movie-aeo';
import { absoluteUrl, normalizeMetaDescription, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildSpeakableJsonLd, stripJsonLdContext } from '@/lib/seo-metadata';

export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

export default async function PersonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: routeParam } = await params;
  const result = await PersonService.getPublicProfile(routeParam);

  if (!result) return notFound();
  if (result.shouldRedirect) permanentRedirect(result.canonicalPath);

  const { person, canonicalPath } = result;

  // Top movies stored in JSON field during import (fallback/extended)
  const topMovies = Array.isArray(person.topMovies) ? person.topMovies : [];
  const visibleTopMovies = topMovies.filter(
    (m: any) =>
      Boolean(m && typeof m === 'object' && typeof m.poster_path === 'string' && m.poster_path.trim().startsWith('/')),
  );
  const rawCatalogMovies = person.movies || [];

  // Group by movie ID so a person with multiple roles in a single movie doesn't create duplicate cards or React keys
  const catalogMovieMap = new Map<
    string,
    {
      movie: (typeof rawCatalogMovies)[0]['movie'];
      roles: string[];
    }
  >();

  for (const m of rawCatalogMovies) {
    const existing = catalogMovieMap.get(m.movie.id);
    const roleLabel =
      m.roleType === 'ACTOR' && m.characterName
        ? m.characterName
        : m.roleType.toLowerCase().replace('_', ' ');

    if (existing) {
      if (!existing.roles.includes(roleLabel)) {
        existing.roles.push(roleLabel);
      }
    } else {
      catalogMovieMap.set(m.movie.id, {
        movie: m.movie,
        roles: [roleLabel],
      });
    }
  }
  const catalogMovies = Array.from(catalogMovieMap.values());

  const sameAs = [
    person.imdbId && /^nm\d+$/.test(person.imdbId.trim())
      ? `https://www.imdb.com/name/${person.imdbId.trim()}/`
      : null,
    person.tmdbId ? `https://www.themoviedb.org/person/${person.tmdbId}` : null,
  ].filter((value): value is string => Boolean(value));

  const personNode = stripJsonLdContext(
    SeoService.generateStructuredData('Person', {
      path: canonicalPath,
      name: person.name,
      description: person.biography,
      image: person.headshotUrl ? getTmdbImageUrl(person.headshotUrl, 780) : null,
      gender: person.gender === 1 ? 'Female' : person.gender === 2 ? 'Male' : undefined,
      birthDate: person.birthday?.toISOString().split('T')[0],
      deathDate: person.deathday?.toISOString().split('T')[0],
      birthPlace: person.placeOfBirth,
      jobTitle: person.knownForDepartment,
      sameAs,
    }) as Record<string, unknown>,
  );
  const personUrl = absoluteUrl(canonicalPath);
  const breadcrumbId = `${personUrl}#breadcrumb`;
  const filmographyItems = catalogMovies.slice(0, 24);
  const notableHighlights = catalogMovies
    .slice(0, 3)
    .map(({ movie }) => movie.title)
    .join(', ');
  const highestRatedCredit = [...catalogMovies]
    .filter(({ movie }) => typeof movie.voteAverage === 'number' && movie.voteAverage > 0)
    .sort((a, b) => (b.movie.voteAverage || 0) - (a.movie.voteAverage || 0))[0];

  const personFaqs: MovieFaqItem[] = [];
  if (catalogMovies.length > 0) {
    personFaqs.push({
      question: `How many ${person.name} movies are listed on MovieFlix?`,
      answer: `MovieFlix currently lists ${catalogMovies.length.toLocaleString('en-US')} published ${catalogMovies.length === 1 ? 'film' : 'films'} featuring ${person.name}${person.knownForDepartment ? ` (${person.knownForDepartment})` : ''}${notableHighlights ? `, including ${notableHighlights}` : ''}.`,
    });
  }
  if (highestRatedCredit && highestRatedCredit.movie.voteAverage) {
    const bestYear = highestRatedCredit.movie.releaseDate
      ? new Date(highestRatedCredit.movie.releaseDate).getUTCFullYear()
      : null;
    personFaqs.push({
      question: `What is ${person.name}'s highest-rated movie on MovieFlix?`,
      answer: `Among published credits in the MovieFlix catalog, ${highestRatedCredit.movie.title}${bestYear ? ` (${bestYear})` : ''} holds the highest audience score at ${highestRatedCredit.movie.voteAverage.toFixed(1)}/10.`,
    });
  }
  if (person.placeOfBirth || person.knownForDepartment) {
    const originBit = person.placeOfBirth ? `was born in ${person.placeOfBirth}` : '';
    const deptBit = person.knownForDepartment ? `is best known for ${person.knownForDepartment}` : '';
    const joined = [originBit, deptBit].filter(Boolean).join(' and ');
    if (joined) {
      personFaqs.push({
        question: `What is ${person.name} known for?`,
        answer: `${person.name} ${joined}.${person.birthday ? ` Born ${formatPersonDate(person.birthday)}.` : ''} Open any movie above to preview official YouTube trailers and licensed streaming availability.`,
      });
    }
  }
  const faqNode = personFaqs.length > 0 ? buildFaqJsonLd(personUrl, personFaqs) : null;
  const formattedUpdated = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(person.updatedAt);

  const jsonLd = [
    {
      // These are catalog subjects, not affiliated creators or user profiles.
      '@type': 'WebPage',
      '@id': `${personUrl}#webpage`,
      url: personUrl,
      name: person.name,
      description: normalizeMetaDescription(
        person.biography,
        `${person.name} movie credits and biography on MovieFlix.`,
      ),
      inLanguage: 'en',
      dateModified: person.updatedAt.toISOString(),
      isPartOf: { '@id': websiteSchemaId() },
      publisher: { '@id': organizationSchemaId() },
      breadcrumb: { '@id': breadcrumbId },
      mainEntity: { '@id': `${personUrl}#person` },
      speakable: buildSpeakableJsonLd(),
    },
    ...(personNode
      ? [{ ...personNode, '@id': `${personUrl}#person`, mainEntityOfPage: { '@id': `${personUrl}#webpage` } }]
      : []),
    {
      '@type': 'BreadcrumbList',
      '@id': breadcrumbId,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
        { '@type': 'ListItem', position: 2, name: person.name, item: personUrl },
      ],
    },
    ...(filmographyItems.length > 0
      ? [
          {
            '@type': 'ItemList',
            '@id': `${personUrl}#filmography`,
            name: `${person.name} filmography on MovieFlix`,
            numberOfItems: filmographyItems.length,
            itemListElement: filmographyItems.map(({ movie }, index) => {
              const movieUrl = absoluteUrl(moviePath(movie.slug));
              const datePublished = movie.releaseDate
                ? new Date(movie.releaseDate).toISOString().slice(0, 10)
                : undefined;
              return {
                '@type': 'ListItem',
                position: index + 1,
                name: movie.title,
                url: movieUrl,
                item: {
                  '@type': 'Movie',
                  name: movie.title,
                  url: movieUrl,
                  ...(datePublished ? { datePublished } : {}),
                  ...(movie.posterUrl ? { image: movie.posterUrl } : {}),
                },
              };
            }),
          },
        ]
      : []),
    ...(faqNode ? [faqNode] : []),
  ];

  return (
    <article className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <JsonLd data={{ '@context': 'https://schema.org', '@graph': jsonLd }} />
      <EntityViewTracker eventName="person_view" entityId={person.id} />
      <nav aria-label="Breadcrumb" className="mb-7 text-sm text-muted-foreground sm:mb-9">
        <ol className="flex min-w-0 items-center gap-2">
          <li>
            <Link href="/" className="transition-colors hover:text-primary">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="truncate text-foreground">
            {person.name}
          </li>
        </ol>
      </nav>
      <div className="grid gap-7 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
        <header className="order-1 min-w-0 md:col-start-2 md:row-start-1">
          <p className="eyebrow mb-3">Cast &amp; crew</p>
          <h1 className="break-words text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.055em] sm:text-5xl lg:text-7xl">
            {person.name}
          </h1>
          <p className="mt-3 text-xs text-muted-foreground">
            Profile updated <time dateTime={person.updatedAt.toISOString()}>{formattedUpdated}</time>
            {person.tmdbId ? (
              <>
                {' · '}
                <a
                  href={`https://www.themoviedb.org/person/${person.tmdbId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  TMDB ↗
                </a>
              </>
            ) : null}
            {person.imdbId && /^nm\d+$/.test(person.imdbId.trim()) ? (
              <>
                {' · '}
                <a
                  href={`https://www.imdb.com/name/${person.imdbId.trim()}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  IMDb ↗
                </a>
              </>
            ) : null}
          </p>
        </header>

        {/* Sidebar */}
        <aside className="order-2 flex flex-col md:col-start-1 md:row-span-2 md:row-start-1">
          <div className="relative order-2 mx-auto aspect-[2/3] w-full max-w-[13rem] overflow-hidden rounded-xl border bg-muted shadow-lg sm:max-w-[17rem] md:max-w-none">
            {person.headshotUrl ? (
              <Image
                src={person.headshotUrl}
                alt={`${person.name}${person.knownForDepartment ? ` — ${person.knownForDepartment}` : ''} portrait`}
                fill
                priority
                sizes="(max-width: 639px) 208px, (max-width: 767px) 272px, (max-width: 1023px) 30vw, 264px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                No Image
              </div>
            )}
          </div>

          <ResponsiveDetails label="Personal information" className="order-3 md:mt-6">
            <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                Personal Info
              </h2>
              <dl className="space-y-4 text-sm">
                <div className="flex flex-col">
                  <dt className="text-muted-foreground font-medium">Known For</dt>
                  <dd className="font-semibold">{person.knownForDepartment || 'N/A'}</dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-muted-foreground font-medium">Gender</dt>
                  <dd className="font-semibold">
                    {person.gender === 1
                      ? 'Female'
                      : person.gender === 2
                        ? 'Male'
                        : 'Not specified'}
                  </dd>
                </div>
                {person.birthday && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">Birthdate</dt>
                    <dd className="font-semibold">
                      {formatPersonDate(person.birthday)}{' '}
                      {person.deathday && ` - ${formatPersonDate(person.deathday)}`}
                    </dd>
                  </div>
                )}
                {person.placeOfBirth && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">Place of Birth</dt>
                    <dd className="font-semibold">{person.placeOfBirth}</dd>
                  </div>
                )}
                {person.popularity && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">Popularity Score</dt>
                    <dd className="font-semibold">{person.popularity.toFixed(1)}</dd>
                  </div>
                )}
              </dl>
            </div>
          </ResponsiveDetails>
        </aside>

        {/* Main Content */}
        <div className="order-3 flex min-w-0 flex-col gap-6 md:col-start-2 md:row-start-2">
          {person.biography && (
            <section aria-labelledby="person-bio-heading" className="order-4 md:order-none">
              <h2 id="person-bio-heading" className="text-xl font-semibold mb-3">Biography</h2>
              <div className="prose prose-sm max-w-none dark:prose-invert md:prose-base">
                <p data-speakable="summary" className="whitespace-pre-wrap break-words leading-7 sm:leading-8">
                  {person.biography}
                </p>
              </div>
            </section>
          )}

          {/* Movies in Catalog (Clickable to our site's watch page) */}
          {catalogMovies.length > 0 && (
            <section aria-labelledby="person-catalog-heading" className="order-5 mt-4 md:order-none md:mt-8">
              <div className="flex items-center gap-2 mb-3">
                <Film className="w-5 h-5 text-primary" aria-hidden="true" />
                <h2 id="person-catalog-heading" className="text-xl font-semibold tracking-tight">Movies in Catalog</h2>
                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full font-medium">
                  {catalogMovies.length}
                </span>
              </div>
              <p
                data-speakable={person.biography ? undefined : 'summary'}
                className="mb-6 max-w-[68ch] text-sm leading-6 text-muted-foreground"
              >
                {person.name}
                {person.knownForDepartment ? ` (${person.knownForDepartment})` : ''} appears in{' '}
                {catalogMovies.length.toLocaleString()}{' '}
                {catalogMovies.length === 1 ? 'published film' : 'published films'} on MovieFlix
                {notableHighlights ? `, including ${notableHighlights}` : ''}.
              </p>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                {catalogMovies.map(({ movie, roles }) => {
                  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                  return (
                    <Link
                      key={movie.id}
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      className="group relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-xl border bg-card p-2 transition-all duration-300 hover:shadow-md active:scale-[.99] [@media(hover:hover)]:hover:scale-[1.02]"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-muted">
                        {movie.posterUrl ? (
                          <Image
                            src={movie.posterUrl}
                            alt={`${movie.title}${year ? ` (${year})` : ''} official movie poster`}
                            fill
                            className="object-cover transition-transform duration-300 group-hover:scale-105"
                            sizes="(max-width: 639px) 46vw, (max-width: 1023px) 22vw, 180px"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-muted-foreground">
                            <Film className="w-8 h-8 opacity-40" />
                          </div>
                        )}

                        {movie.voteAverage ? (
                          <div className="absolute top-2 right-2 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold text-yellow-400 backdrop-blur-sm">
                            <Star className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                            <span>{movie.voteAverage.toFixed(1)}</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-col min-w-0">
                        <h3 className="line-clamp-1 font-semibold text-sm leading-tight group-hover:text-primary transition-colors">
                          {movie.title}
                        </h3>
                        <div className="flex items-center justify-between text-xs text-muted-foreground mt-1">
                          <span className="line-clamp-1 capitalize">{roles.join(', ')}</span>
                          {year && <span>{year}</span>}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* External Notable Works (if catalog movies is empty or for extra context) */}
          {catalogMovies.length === 0 && visibleTopMovies.length > 0 && (
            <section aria-labelledby="person-known-for-heading" className="order-5 mt-4 md:order-none md:mt-8">
              <h2 id="person-known-for-heading" className="text-xl font-semibold mb-6">Known For (Movies)</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
                {visibleTopMovies.map((m: any, idx: number) => {
                  const displayTitle = m.title || m.name || 'Untitled';
                  return (
                    <div
                      key={m.id ? `${m.id}-${idx}` : idx}
                      className="group relative flex flex-col gap-2 overflow-hidden"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-muted">
                        <Image
                          src={`https://image.tmdb.org/t/p/w500${m.poster_path.trim()}`}
                          alt={`${displayTitle} movie poster`}
                          fill
                          sizes="(max-width: 639px) 46vw, (max-width: 1023px) 22vw, 150px"
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>
                      <h3 className="line-clamp-2 font-medium text-sm leading-tight group-hover:text-primary">
                        {displayTitle}
                      </h3>
                      {m.character ? (
                        <p className="text-xs text-muted-foreground line-clamp-1">{m.character}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {personFaqs.length > 0 ? (
            <section aria-labelledby="person-faq-heading" className="order-6 mt-4 md:order-none md:mt-8">
              <h2 id="person-faq-heading" className="mb-4 text-xl font-semibold tracking-tight">
                Frequently asked questions about {person.name}
              </h2>
              <div className="divide-y overflow-hidden rounded-2xl border bg-card/50">
                {personFaqs.map((faq) => (
                  <details key={faq.question} open className="group/faq px-5 py-4 open:bg-card/90">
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
      </div>
    </article>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<import('next').Metadata> {
  const { slug: routeParam } = await params;
  const result = await PersonService.getPublicProfile(routeParam);
  if (!result) notFound();
  if (result.shouldRedirect) permanentRedirect(result.canonicalPath);

  const { person, canonicalPath } = result;
  const description = createPersonDescription(person.name, person.biography);
  const fullTitle = `${person.name} Movies & Filmography`;
  const compactTitle = `${person.name} Movies`;
  const metaTitle = fullTitle.length <= 48 ? fullTitle : compactTitle.length <= 48 ? compactTitle : person.name.slice(0, 48);

  return SeoService.generateMetadata('Person', person.id, {
    title: metaTitle,
    description,
    useRouteOpenGraphImage: true,
    path: canonicalPath,
    indexable: PersonRepository.isIndexableProfile(person),
    openGraphType: 'profile',
  });
}

const personDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatPersonDate(date: Date) {
  return personDateFormatter.format(date);
}

function createPersonDescription(name: string, biography: string | null) {
  const fallback = `Explore ${name}'s biography, filmography, roles, and movies on MovieFlix.`;
  return normalizeMetaDescription(biography, fallback);
}
