import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Clapperboard, Film } from 'lucide-react';
import { PersonService } from '@/lib/services/PersonService';
import { SeoService } from '@/lib/services/SeoService';
import { JsonLd } from '@/components/seo/JsonLd';
import { personPath } from '@/lib/public-routes';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const year = new Date().getUTCFullYear();
  return SeoService.generateMetadata('Page', 'directors', {
    title: `Top Film Directors & Filmmakers (${year})`,
    description:
      'Explore filmographies, biographies, highest-rated works, and official trailers from the world’s top film directors and acclaimed filmmakers on MovieFlix.',
    path: '/directors',
  });
}

export default async function DirectorsHubPage() {
  const directors = await PersonService.listNotableDirectors(48).catch(() => []);
  const canonicalUrl = absoluteUrl('/directors');
  const listId = `${canonicalUrl}#directors`;
  const breadcrumbId = `${canonicalUrl}#breadcrumb`;
  const topNames = directors.slice(0, 4).map((d) => d.name).join(', ');
  const quickAnswer =
    directors.length > 0
      ? `MovieFlix highlights ${directors.length} acclaimed film directors and filmmakers${topNames ? `, including ${topNames}` : ''}. Open any profile for their complete tracked filmography, top-rated works, frequent collaborators, and official trailers.`
      : 'Browse acclaimed film directors and filmmakers with tracked filmographies, biographies, and official YouTube trailers.';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: 'Top Film Directors & Filmmakers',
        description: quickAnswer,
        inLanguage: 'en',
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': breadcrumbId },
        mainEntity: { '@id': listId },
        speakable: buildSpeakableJsonLd(),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumbId,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Directors', item: canonicalUrl },
        ],
      },
      {
        '@type': 'ItemList',
        '@id': listId,
        name: 'Top Film Directors on MovieFlix',
        numberOfItems: directors.length,
        itemListElement: directors.map((director, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Person',
            name: director.name,
            url: absoluteUrl(personPath(director.slug)),
            ...(director.headshotUrl ? { image: getTmdbImageUrl(director.headshotUrl, 500) } : {}),
          },
        })),
      },
    ],
  };

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav aria-label="Breadcrumb" className="mb-7 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Link href="/" className="transition-colors hover:text-primary">Home</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">Directors</span>
      </nav>

      <header className="mb-10 max-w-3xl">
        <p className="eyebrow mb-3 flex items-center gap-1.5">
          <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Filmmaker Directory</span>
        </p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          Top film directors &amp; filmmakers
        </h1>
        <p data-speakable="summary" className="mt-4 max-w-[68ch] text-base leading-7 text-muted-foreground sm:text-lg">
          {quickAnswer}
        </p>
      </header>

      {directors.length > 0 ? (
        <section aria-labelledby="directors-grid-heading">
          <h2 id="directors-grid-heading" className="sr-only">Notable Film Directors</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {directors.map((director, idx) => (
              <Link
                key={director.id}
                href={personPath(director.slug)}
                prefetch={false}
                className="hub-card group flex flex-col overflow-hidden"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-muted">
                  {director.headshotUrl ? (
                    <Image
                      src={director.headshotUrl}
                      alt={`${director.name}, film director portrait`}
                      fill
                      preload={idx === 0}
                      fetchPriority={idx === 0 ? 'high' : undefined}
                      sizes="(max-width: 639px) 46vw, (max-width: 1023px) 24vw, 220px"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground">
                      <Film className="h-8 w-8 opacity-40" />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-3.5">
                  <h3 className="line-clamp-1 text-sm font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
                    {director.name}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                    {director.directedCount} directed {director.directedCount === 1 ? 'film' : 'films'}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <div className="cinema-panel flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <p className="text-lg font-semibold">Director directory is refreshing</p>
          <Link href="/studios" className="mt-4 text-sm font-semibold text-primary hover:underline">
            Explore film studios →
          </Link>
        </div>
      )}
    </div>
  );
}
