import type { Metadata } from 'next';
import Link from 'next/link';
import { GenreService } from '@/lib/services/GenreService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { SeoService } from '@/lib/services/SeoService';
import { JsonLd } from '@/components/seo/JsonLd';
import { EditorialHubCard } from '@/components/public/EditorialHubCard';
import { HubGridMotion } from '@/components/public/HubGridMotion';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'genres', {
    title: 'Movie Genres: Browse All Categories',
    description:
      'Browse every movie genre on MovieFlix with official YouTube trailers, cast credits, audience ratings, and licensed regional streaming guides.',
    path: '/genres',
  });
}

export default async function GenresPage() {
  const genres = await GenreService.listGenresWithPublishedCounts();
  const visuals = await HubVisualService.getGenreVisuals(
    genres.map((g) => ({ id: g.id, slug: g.slug })),
  );

  const path = '/genres';
  const fullUrl = absoluteUrl(path);
  const title = 'Every movie genre';
  const description = 'Browse every movie genre available in the MovieFlix catalog.';
  const listId = `${fullUrl}#genres`;
  const jsonLd = [
    {
      '@type': 'CollectionPage',
      '@id': `${fullUrl}#webpage`,
      url: fullUrl,
      name: title,
      description,
      inLanguage: 'en',
      breadcrumb: { '@id': `${fullUrl}#breadcrumb` },
      isPartOf: { '@id': websiteSchemaId() },
      publisher: { '@id': organizationSchemaId() },
      speakable: buildSpeakableJsonLd(),
      mainEntity: { '@id': listId },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${fullUrl}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
        { '@type': 'ListItem', position: 2, name: 'Genres', item: fullUrl },
      ],
    },
    {
      '@type': 'ItemList',
      '@id': listId,
      name: 'Movie genres on MovieFlix',
      numberOfItems: genres.length,
      itemListElement: genres.map((genre, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: `${genre.name} Movies`,
        url: absoluteUrl(`/genre/${genre.slug}`),
      })),
    },
  ];

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={{ '@context': 'https://schema.org', '@graph': jsonLd }} />
      <nav
        aria-label="Breadcrumb"
        className="mb-7 flex items-center gap-2 text-xs font-medium text-muted-foreground"
      >
        <Link href="/" className="transition-colors hover:text-primary">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">
          Genres
        </span>
      </nav>
      <header className="mb-10 max-w-3xl sm:mb-12">
        <p className="eyebrow mb-3">Explore by mood</p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          {title}
        </h1>
        <p data-speakable="summary" className="mt-4 max-w-[65ch] text-base leading-7 text-muted-foreground sm:text-lg">
          Move from high-energy action to quiet drama, animation, documentary, and everything in
          between.
        </p>
      </header>
      <HubGridMotion className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
        {genres.map((genre, index) => {
          const visual = visuals.get(genre.slug);
          const cleanDescription =
            genre.description?.trim() ||
            `Official trailers, cast guides, and licensed streaming options for ${genre.name.toLowerCase()} movies.`;
          return (
            <EditorialHubCard
              key={genre.id}
              href={`/genre/${genre.slug}`}
              title={genre.name}
              description={cleanDescription}
              count={genre._count.movies}
              indexBadge={String(index + 1).padStart(2, '0')}
              backdropUrl={visual?.backdropUrl ?? null}
              featuredTitle={visual?.featuredTitle ?? null}
              priority={index === 0}
            />
          );
        })}
      </HubGridMotion>
    </div>
  );
}
