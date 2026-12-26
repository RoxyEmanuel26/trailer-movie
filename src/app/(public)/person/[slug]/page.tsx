import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { ChevronDown, Compass, Film } from 'lucide-react';
import { ResponsiveDetails } from '@/components/public/ResponsiveDetails';
import {
  ExpandableBio,
  PersonFilmographyGrid,
  type PersonCreditItem,
} from '@/components/public/PersonProfileInteractive';
import { PersonService } from '@/lib/services/PersonService';
import { SeoService } from '@/lib/services/SeoService';
import { JsonLd } from '@/components/seo/JsonLd';
import { PersonRepository } from '@/lib/repositories/PersonRepository';
import { EntityViewTracker } from '@/components/public/EntityViewTracker';
import { AdSlot } from '@/components/monetization/AdSlot';
import { moviePath, moviesLikePath, personPath } from '@/lib/public-routes';
import { MOVIES_LIKE_MIN_VOTES } from '@/lib/movies-like';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import { buildFaqJsonLd, formatListWithAnd, type MovieFaqItem } from '@/lib/movie-aeo';
import { absoluteUrl, normalizeMetaDescription, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildSpeakableJsonLd, stripJsonLdContext, truncateTitleWordBoundary } from '@/lib/seo-metadata';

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
  const collaborators = await PersonService.getFrequentCollaborators(person.id, 6);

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
      roleCategories: Set<'acting' | 'directing' | 'crew'>;
    }
  >();

  for (const m of rawCatalogMovies) {
    const existing = catalogMovieMap.get(m.movie.id);
    const roleLabel =
      m.roleType === 'ACTOR' && m.characterName
        ? m.characterName
        : m.roleType.toLowerCase().replace('_', ' ');
    const roleCategory: 'acting' | 'directing' | 'crew' =
      m.roleType === 'ACTOR' ? 'acting' : m.roleType === 'DIRECTOR' ? 'directing' : 'crew';

    if (existing) {
      if (!existing.roles.includes(roleLabel)) {
        existing.roles.push(roleLabel);
      }
      existing.roleCategories.add(roleCategory);
    } else {
      catalogMovieMap.set(m.movie.id, {
        movie: m.movie,
        roles: [roleLabel],
        roleCategories: new Set([roleCategory]),
      });
    }
  }
  const catalogMovies = Array.from(catalogMovieMap.values());
  const filmographyGridItems: PersonCreditItem[] = catalogMovies.map(({ movie, roles, roleCategories }) => {
    const parsedDate = movie.releaseDate ? new Date(movie.releaseDate) : null;
    const validTs = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.getTime() : 0;
    return {
      id: movie.id,
      title: movie.title,
      slug: movie.slug,
      posterUrl: movie.posterUrl,
      releaseYear: parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.getUTCFullYear() : null,
      releaseTimestamp: validTs,
      voteAverage: movie.voteAverage ?? null,
      popularity: typeof movie.popularity === 'number' ? movie.popularity : 0,
      youtubeTrailerId: movie.youtubeTrailerId ?? null,
      roles,
      roleCategories: Array.from(roleCategories),
    };
  });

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
  const notableList = catalogMovies.slice(0, 3).map(({ movie }) => movie.title);
  const notableHighlights = formatListWithAnd(notableList);
  const highestRatedCredit = [...catalogMovies]
    .filter(({ movie }) => typeof movie.voteAverage === 'number' && movie.voteAverage > 0)
    .sort((a, b) => (b.movie.voteAverage || 0) - (a.movie.voteAverage || 0))[0];
  const topMoviesLikeCandidate = [...catalogMovies]
    .filter(({ movie }) => (movie.voteCount ?? 0) >= MOVIES_LIKE_MIN_VOTES)
    .sort((a, b) => (b.movie.popularity || 0) - (a.movie.popularity || 0))[0];
  const genreCounts = new Map<string, { name: string; slug: string; count: number }>();
  for (const { movie } of catalogMovies) {
    for (const g of movie.genres || []) {
      const prev = genreCounts.get(g.genre.slug);
      if (prev) prev.count += 1;
      else genreCounts.set(g.genre.slug, { name: g.genre.name, slug: g.genre.slug, count: 1 });
    }
  }
  const topPersonGenres = Array.from(genreCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const careerSnapshot = (() => {
    const deptText = person.knownForDepartment
      ? `is known for ${person.knownForDepartment.toLowerCase()}`
      : 'is a credited film contributor';
    const originText = person.placeOfBirth ? ` and was born in ${person.placeOfBirth}` : '';
    const creditsText =
      catalogMovies.length > 0
        ? ` Their tracked filmography includes ${catalogMovies.length.toLocaleString('en-US')} ${catalogMovies.length === 1 ? 'feature film' : 'feature films'}${notableHighlights ? `, featuring ${notableHighlights}` : ''}.`
        : '';
    const bestText =
      highestRatedCredit && highestRatedCredit.movie.voteAverage
        ? ` Highest-rated credit: ${highestRatedCredit.movie.title} (${highestRatedCredit.movie.voteAverage.toFixed(1)}/10).`
        : '';
    return `${person.name} ${deptText}${originText}.${creditsText}${bestText}`;
  })();

  const personFaqs: MovieFaqItem[] = [];
  if (catalogMovies.length > 0) {
    personFaqs.push({
      question: `How many ${person.name} movies are tracked in this filmography?`,
      answer: `This filmography tracks ${catalogMovies.length.toLocaleString('en-US')} ${catalogMovies.length === 1 ? 'film' : 'films'} featuring ${person.name}${person.knownForDepartment ? ` (${person.knownForDepartment})` : ''}${notableHighlights ? `, including ${notableHighlights}` : ''}.`,
    });
  }
  if (highestRatedCredit && highestRatedCredit.movie.voteAverage) {
    const bestYear = highestRatedCredit.movie.releaseDate
      ? new Date(highestRatedCredit.movie.releaseDate).getUTCFullYear()
      : null;
    personFaqs.push({
      question: `What is ${person.name}'s highest-rated movie?`,
      answer: `Among tracked credits, ${highestRatedCredit.movie.title}${bestYear ? ` (${bestYear})` : ''} holds the highest audience score at ${highestRatedCredit.movie.voteAverage.toFixed(1)}/10.`,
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
          <div className="flex items-start gap-4 md:block">
            <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border bg-muted shadow-md sm:w-28 md:hidden">
              {person.headshotUrl ? (
                <Image
                  src={person.headshotUrl}
                  alt={`${person.name}${person.knownForDepartment ? `, ${person.knownForDepartment}` : ''} portrait`}
                  fill
                  loading="eager"
                  fetchPriority="high"
                  sizes="(max-width: 639px) 96px, 112px"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  No Image
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="eyebrow mb-2 sm:mb-3">
                {person.knownForDepartment ? `Cast & Crew · ${person.knownForDepartment}` : 'Cast & Crew'}
              </p>
              <h1 className="break-words text-balance text-3xl font-semibold leading-[1.04] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
                {person.name}
              </h1>
              <p className="mt-2.5 text-xs text-muted-foreground sm:mt-3">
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
            </div>
          </div>

          <p
            data-speakable="summary"
            className="mt-4 max-w-[70ch] rounded-2xl border bg-card/60 p-4 text-sm leading-6 text-foreground/90 sm:text-base sm:leading-7"
          >
            {careerSnapshot}
          </p>
        </header>

        {/* Sidebar */}
        <aside className="order-2 flex flex-col md:sticky md:top-24 md:col-start-1 md:row-span-2 md:row-start-1 md:self-start">
          <div className="relative hidden aspect-[2/3] w-full overflow-hidden rounded-xl border bg-muted shadow-lg md:block">
            {person.headshotUrl ? (
              <Image
                src={person.headshotUrl}
                alt={`${person.name}${person.knownForDepartment ? `, ${person.knownForDepartment}` : ''} portrait`}
                fill
                loading="eager"
                sizes="(max-width: 1023px) 30vw, 264px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                No Image
              </div>
            )}
          </div>

          <ResponsiveDetails label="Personal information" hideSummaryFrom="md" className="md:mt-6">
            <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-5 sm:p-6">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Personal Info
              </h2>
              <dl className="space-y-4 text-sm">
                <div className="flex flex-col">
                  <dt className="font-medium text-muted-foreground">Known For</dt>
                  <dd className="font-semibold">{person.knownForDepartment || 'N/A'}</dd>
                </div>
                <div className="flex flex-col">
                  <dt className="font-medium text-muted-foreground">Gender</dt>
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
                    <dt className="font-medium text-muted-foreground">Birthdate</dt>
                    <dd className="font-semibold">
                      {formatPersonDate(person.birthday)}{' '}
                      {person.deathday && ` - ${formatPersonDate(person.deathday)}`}
                    </dd>
                  </div>
                )}
                {person.placeOfBirth && (
                  <div className="flex flex-col">
                    <dt className="font-medium text-muted-foreground">Place of Birth</dt>
                    <dd className="font-semibold">{person.placeOfBirth}</dd>
                  </div>
                )}
                {person.popularity && (
                  <div className="flex flex-col">
                    <dt className="font-medium text-muted-foreground">Popularity Score</dt>
                    <dd className="font-semibold">{person.popularity.toFixed(1)}</dd>
                  </div>
                )}
              </dl>
            </div>
          </ResponsiveDetails>
        </aside>

        {/* Main Content */}
        <div className="order-3 flex min-w-0 flex-col gap-7 md:col-start-2 md:row-start-2">
          {person.biography && (
            <section aria-labelledby="person-bio-heading">
              <h2 id="person-bio-heading" className="mb-3 text-xl font-semibold">
                Biography
              </h2>
              <ExpandableBio biography={person.biography} />
            </section>
          )}

          {/* Filmography */}
          {filmographyGridItems.length > 0 && (
            <section aria-labelledby="person-catalog-heading">
              <div className="mb-3 flex items-center gap-2">
                <Film className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 id="person-catalog-heading" className="text-xl font-semibold tracking-tight">
                  Filmography
                </h2>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {filmographyGridItems.length}
                </span>
              </div>
              <PersonFilmographyGrid items={filmographyGridItems} />
            </section>
          )}

          {/* External Notable Works (non-clickable fallback when no tracked credits exist) */}
          {filmographyGridItems.length === 0 && visibleTopMovies.length > 0 && (
            <section aria-labelledby="person-known-for-heading">
              <h2 id="person-known-for-heading" className="mb-5 text-xl font-semibold">
                Known For (Selected Credits)
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
                {visibleTopMovies.map((m: any, idx: number) => {
                  const displayTitle = m.title || m.name || 'Untitled';
                  return (
                    <div
                      key={m.id ? `${m.id}-${idx}` : idx}
                      className="flex flex-col gap-2 overflow-hidden rounded-xl border bg-card/60 p-2"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-muted">
                        <Image
                          src={`https://image.tmdb.org/t/p/w500${m.poster_path.trim()}`}
                          alt={`${displayTitle} movie poster`}
                          fill
                          sizes="(max-width: 639px) 46vw, (max-width: 1023px) 22vw, 150px"
                          className="object-cover"
                        />
                      </div>
                      <h3 className="line-clamp-2 text-sm font-medium leading-tight text-foreground">
                        {displayTitle}
                      </h3>
                      {m.character ? (
                        <p className="line-clamp-1 text-xs text-muted-foreground">{m.character}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Compact SSR Top Rated Credits table for AI/SEO extraction */}
          {catalogMovies.length >= 3 ? (
            <section
              aria-labelledby="person-top-credits-heading"
              className="overflow-hidden rounded-2xl border bg-card/55"
            >
              <div className="border-b px-5 py-3.5">
                <h2 id="person-top-credits-heading" className="text-base font-semibold tracking-tight">
                  Top Rated {person.name} Credits
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">
                    Highest-rated tracked movie credits for {person.name}
                  </caption>
                  <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Year</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Movie</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Role</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-semibold">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {[...catalogMovies]
                      .sort(
                        (a, b) =>
                          (b.movie.voteAverage || 0) - (a.movie.voteAverage || 0) ||
                          (b.movie.popularity || 0) - (a.movie.popularity || 0),
                      )
                      .slice(0, 8)
                      .map(({ movie, roles }) => {
                        const releaseYear = movie.releaseDate
                          ? new Date(movie.releaseDate).getUTCFullYear()
                          : null;
                        return (
                          <tr key={`top-credit-${movie.id}`} className="transition-colors hover:bg-muted/30">
                            <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">
                              {releaseYear || 'TBA'}
                            </td>
                            <td className="px-4 py-2.5 font-medium">
                              <Link
                                href={moviePath(movie.slug)}
                                prefetch={false}
                                className="text-foreground transition-colors hover:text-primary hover:underline"
                              >
                                {movie.title}
                              </Link>
                            </td>
                            <td className="max-w-[14rem] truncate px-4 py-2.5 capitalize text-xs text-muted-foreground">
                              {roles.slice(0, 2).join(', ')}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-foreground">
                              {typeof movie.voteAverage === 'number' && movie.voteAverage > 0
                                ? `${movie.voteAverage.toFixed(1)}/10`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {collaborators.length > 0 ? (
            <section aria-labelledby="person-collaborators-heading" className="rounded-2xl border bg-card/55 p-5">
              <h2 id="person-collaborators-heading" className="mb-3.5 text-base font-semibold tracking-tight">
                Frequent Collaborators
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {collaborators.map((collab) => (
                  <Link
                    key={collab.id}
                    href={personPath(collab.slug)}
                    prefetch={false}
                    className="flex min-h-14 items-center gap-3 rounded-xl border bg-background/80 p-2 transition-colors hover:border-primary/45 hover:text-primary"
                  >
                    {collab.headshotUrl ? (
                      <Image
                        src={collab.headshotUrl}
                        alt={collab.name}
                        width={40}
                        height={40}
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{collab.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {collab.sharedCount} shared {collab.sharedCount === 1 ? 'film' : 'films'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <AdSlot slot="guide_mid" />

          {personFaqs.length > 0 ? (
            <section aria-labelledby="person-faq-heading">
              <h2 id="person-faq-heading" className="mb-4 text-xl font-semibold tracking-tight">
                Frequently asked questions about {person.name}
              </h2>
              <div className="divide-y overflow-hidden rounded-2xl border bg-card/50">
                {personFaqs.map((faq, index) => (
                  <details
                    key={faq.question}
                    open={index === 0}
                    className="group/faq px-5 py-3.5 open:bg-card/90"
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

          <section
            aria-labelledby="person-explore-heading"
            className="rounded-2xl border bg-card/55 p-5"
          >
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              <Compass className="h-4 w-4" aria-hidden="true" />
              <h2 id="person-explore-heading">Keep exploring movies</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {topMoviesLikeCandidate ? (
                <Link
                  href={moviesLikePath(topMoviesLikeCandidate.movie.slug)}
                  prefetch={false}
                  className="inline-flex min-h-10 items-center rounded-xl border border-primary/35 bg-primary/8 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary/15 sm:text-sm"
                >
                  Movies Like {topMoviesLikeCandidate.movie.title}
                </Link>
              ) : null}
              {topPersonGenres.map((g) => (
                <Link
                  key={g.slug}
                  href={`/genre/${g.slug}`}
                  prefetch={false}
                  className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                >
                  Best {g.name} Movies
                </Link>
              ))}
              {person.knownForDepartment === 'Directing' ? (
                <Link
                  href="/directors"
                  prefetch={false}
                  className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
                >
                  Top Film Directors
                </Link>
              ) : null}
              <Link
                href="/popular/trending"
                prefetch={false}
                className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
              >
                Trending Now
              </Link>
              <Link
                href="/in-theaters"
                prefetch={false}
                className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
              >
                In Theaters Now
              </Link>
              <Link
                href="/popular/top-rated"
                prefetch={false}
                className="inline-flex min-h-10 items-center rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
              >
                Top Rated Classics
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
  const collaborators = await PersonService.getFrequentCollaborators(person.id, 6);
  const uniqueTitles: string[] = [];
  for (const entry of person.movies || []) {
    if (!uniqueTitles.includes(entry.movie.title)) uniqueTitles.push(entry.movie.title);
    if (uniqueTitles.length >= 3) break;
  }
  const description = createPersonDescription({
    name: person.name,
    department: person.knownForDepartment,
    biography: person.biography,
    creditCount: uniqueTitles.length > 0 ? new Set((person.movies || []).map((m) => m.movie.id)).size : 0,
    topTitles: uniqueTitles,
  });

  const bestTitle = `${person.name}: Best Movies, Bio & Filmography`;
  const mediumTitle = `${person.name}: Best Movies & Filmography`;
  const compactTitle = `${person.name} Movies & Bio`;
  const metaTitle =
    bestTitle.length <= 48
      ? bestTitle
      : mediumTitle.length <= 48
        ? mediumTitle
        : compactTitle.length <= 48
          ? compactTitle
          : truncateTitleWordBoundary(person.name, 47);

  return SeoService.generateMetadata('Person', person.id, {
    title: metaTitle,
    description,
    useRouteOpenGraphImage: true,
    path: canonicalPath,
    indexable: PersonRepository.isIndexableProfile(person),
    openGraphType: 'profile',
  });
}

const personDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatPersonDate(date: Date) {
  return personDateFormatter.format(date);
}

function createPersonDescription(input: {
  name: string;
  department: string | null;
  biography: string | null;
  creditCount: number;
  topTitles: string[];
}) {
  if (input.creditCount > 0 && input.topTitles.length > 0) {
    const known = input.topTitles.slice(0, 2).join(' & ');
    const lead = `Explore ${input.name}'s ${input.creditCount.toLocaleString('en-US')} tracked movies including ${known}. Biography, cast roles, ratings, trailers & streaming guides.`;
    return normalizeMetaDescription(
      lead,
      `Explore ${input.name}'s biography, filmography, and official trailers on MovieFlix.`,
    );
  }
  const dept = input.department ? ` (${input.department})` : '';
  const fallback = `Explore ${input.name}${dept}'s biography, filmography, top movies, official YouTube trailers, and licensed streaming guides.`;
  return normalizeMetaDescription(input.biography, fallback);
}
