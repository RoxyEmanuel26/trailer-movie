import type { Metadata } from 'next';
import Link from 'next/link';
import { MovieService } from '@/lib/services/MovieService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { SeoService } from '@/lib/services/SeoService';
import {
  STUDIO_CATALOG,
  STUDIO_REGION_LABELS,
  type StudioRegion,
} from '@/lib/studio-catalog';
import { JsonLd } from '@/components/seo/JsonLd';
import { EditorialHubCard, type HubTagTone } from '@/components/public/EditorialHubCard';
import { HubGridMotion } from '@/components/public/HubGridMotion';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';

export const dynamic = 'force-dynamic';

const REGION_TONE: Record<StudioRegion, { label: string; tone: HubTagTone }> = {
  us: { label: 'Hollywood & US', tone: 'blue' },
  europe: { label: 'European Cinema', tone: 'green' },
  asia: { label: 'Asian & Anime', tone: 'warm' },
};

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'studios', {
    title: 'Movies by Film Studio: A24, Ghibli & Pixar',
    description:
      'Browse movies from iconic US, European, and Asian studios including A24, Studio Ghibli, Blumhouse, Pixar, BBC Film, StudioCanal, TOHO, and CJ ENM.',
    path: '/studios',
  });
}

export default async function StudiosHubPage() {
  const [counts, visuals] = await Promise.all([
    MovieService.countStudioGroups(STUDIO_CATALOG),
    HubVisualService.getStudioVisuals(STUDIO_CATALOG),
  ]);
  const visibleStudios = STUDIO_CATALOG.map((studio) => ({
    studio,
    count: counts.get(studio.slug) || 0,
    visual: visuals.get(studio.slug),
  })).filter((entry) => entry.count >= 3);

  const regions: StudioRegion[] = ['us', 'europe', 'asia'];
  const canonicalUrl = absoluteUrl('/studios');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: 'Movies by Film Studio',
        inLanguage: 'en',
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
        description:
          'Curated index of iconic American, European, and Asian film production studios on MovieFlix.',
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        speakable: buildSpeakableJsonLd(),
        mainEntity: { '@id': `${canonicalUrl}#studios` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Film Studios', item: canonicalUrl },
        ],
      },
      {
        '@type': 'ItemList',
        '@id': `${canonicalUrl}#studios`,
        name: 'Global Film Studios on MovieFlix',
        numberOfItems: visibleStudios.length,
        itemListElement: visibleStudios.map(({ studio }, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: `${studio.name} Movies`,
          url: absoluteUrl(`/studio/${studio.slug}`),
        })),
      },
    ],
  };

  let priorityBudget = 3;

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav
        aria-label="Breadcrumb"
        className="mb-7 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground"
      >
        <Link href="/" className="transition-colors hover:text-primary">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">
          Film Studios
        </span>
      </nav>

      <header className="mb-12 max-w-3xl">
        <p className="eyebrow mb-3">Global Production Houses · US, Europe &amp; Asia</p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          Movies by Film Studio
        </h1>
        <p data-speakable="summary" className="mt-4 max-w-[65ch] text-base leading-7 text-muted-foreground sm:text-lg">
          Browse filmographies from the world&apos;s most influential production houses, from A24, Blumhouse, Pixar, and Warner Bros. to Studio Ghibli, BBC Film, StudioCanal, TOHO, and CJ ENM.
        </p>
      </header>

      <div className="space-y-14">
        {regions.map((regionKey) => {
          const regionMeta = STUDIO_REGION_LABELS[regionKey];
          const entries = visibleStudios.filter((e) => e.studio.region === regionKey);
          if (entries.length === 0) return null;
          const regionTag = REGION_TONE[regionKey];

          return (
            <section key={regionKey} aria-labelledby={`studio-region-${regionKey}`}>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border/80 pb-4">
                <div>
                  <h2
                    id={`studio-region-${regionKey}`}
                    className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
                  >
                    {regionMeta.label}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">{regionMeta.subtitle}</p>
                </div>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {entries.length} {entries.length === 1 ? 'studio' : 'studios'}
                </span>
              </div>

              <HubGridMotion className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                {entries.map(({ studio, count, visual }) => {
                  const isPriority = priorityBudget > 0;
                  if (isPriority) priorityBudget -= 1;
                  return (
                    <EditorialHubCard
                      key={studio.slug}
                      href={`/studio/${studio.slug}`}
                      title={studio.name}
                      subtitle={studio.countryLabel}
                      description={studio.tagline}
                      count={count}
                      backdropUrl={visual?.backdropUrl ?? null}
                      logoUrl={visual?.logoUrl ?? null}
                      logoVariant="plate"
                      monogramText={studio.name.length <= 10 ? studio.name.toUpperCase() : undefined}
                      featuredTitle={visual?.featuredTitle ?? null}
                      tag={regionTag}
                      headingLevel="h3"
                      priority={isPriority}
                    />
                  );
                })}
              </HubGridMotion>
            </section>
          );
        })}
      </div>
    </div>
  );
}
