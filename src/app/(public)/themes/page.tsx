import type { Metadata } from 'next';
import Link from 'next/link';
import { MovieService } from '@/lib/services/MovieService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { SeoService } from '@/lib/services/SeoService';
import {
  THEME_CATALOG,
  THEME_CATEGORY_LABELS,
  type ThemeCategory,
} from '@/lib/theme-catalog';
import { MIN_INDEXABLE_GUIDE_MOVIES } from '@/lib/programmatic-guides';
import { JsonLd } from '@/components/seo/JsonLd';
import { EditorialHubCard, type HubTagTone } from '@/components/public/EditorialHubCard';
import { HubGridMotion } from '@/components/public/HubGridMotion';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';

export const dynamic = 'force-dynamic';

const THEME_CATEGORY_TAG: Record<ThemeCategory, { label: string; tone: HubTagTone }> = {
  'seasonal-favorites': { label: 'Seasonal & Mood', tone: 'amber' },
  'mind-bending': { label: 'Mind-Bending', tone: 'blue' },
  'horror-thriller': { label: 'Dark & Tense', tone: 'warm' },
  'true-stories': { label: 'True Stories', tone: 'green' },
  'action-world': { label: 'Action & World', tone: 'neutral' },
};

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'themes', {
    title: 'Movies by Theme, Mood & Story Trope',
    description:
      'Discover movies by theme and mood: Halloween, Christmas, mind-bending twists, true stories, time travel, cult classics, heist, and anime.',
    path: '/themes',
  });
}

export default async function ThemesHubPage() {
  const [counts, visuals] = await Promise.all([
    MovieService.countThemeGroups(THEME_CATALOG),
    HubVisualService.getThemeVisuals(THEME_CATALOG),
  ]);
  const visibleThemes = THEME_CATALOG.map((theme) => ({
    theme,
    count: counts.get(theme.slug) || 0,
    visual: visuals.get(theme.slug),
  })).filter((entry) => entry.count >= MIN_INDEXABLE_GUIDE_MOVIES);

  const categories: ThemeCategory[] = [
    'seasonal-favorites',
    'mind-bending',
    'horror-thriller',
    'true-stories',
    'action-world',
  ];

  const canonicalUrl = absoluteUrl('/themes');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: 'Movies by Theme & Trope',
        inLanguage: 'en',
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
        description:
          'Curated movie guides organized by popular story tropes, subgenres, and seasonal moods on MovieFlix.',
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        speakable: buildSpeakableJsonLd(),
        mainEntity: { '@id': `${canonicalUrl}#themes` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Movie Themes', item: canonicalUrl },
        ],
      },
      {
        '@type': 'ItemList',
        '@id': `${canonicalUrl}#themes`,
        name: 'Curated Movie Themes on MovieFlix',
        numberOfItems: visibleThemes.length,
        itemListElement: visibleThemes.map(({ theme }, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: theme.title,
          url: absoluteUrl(`/theme/${theme.slug}`),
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
          Movie Themes
        </span>
      </nav>

      <header className="mb-12 max-w-3xl">
        <p className="eyebrow mb-3">Curated Story Tropes &amp; Subgenres</p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          Movies by Theme &amp; Mood
        </h1>
        <p data-speakable="summary" className="mt-4 max-w-[65ch] text-base leading-7 text-muted-foreground sm:text-lg">
          Go beyond broad genres. Jump straight to Halloween scares, mind-bending plot twists, time travel paradoxes, heist thrillers, movies based on true stories, cult classics, anime features, or cozy holiday favorites.
        </p>
      </header>

      <div className="space-y-14">
        {categories.map((catKey) => {
          const entries = visibleThemes.filter((e) => e.theme.category === catKey);
          if (entries.length === 0) return null;
          const catTag = THEME_CATEGORY_TAG[catKey];

          return (
            <section key={catKey} aria-labelledby={`theme-cat-${catKey}`}>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border/80 pb-3.5">
                <h2
                  id={`theme-cat-${catKey}`}
                  className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
                >
                  {THEME_CATEGORY_LABELS[catKey]}
                </h2>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {entries.length} {entries.length === 1 ? 'theme' : 'themes'}
                </span>
              </div>

              <HubGridMotion className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                {entries.map(({ theme, count, visual }) => {
                  const isPriority = priorityBudget > 0;
                  if (isPriority) priorityBudget -= 1;
                  return (
                    <EditorialHubCard
                      key={theme.slug}
                      href={`/theme/${theme.slug}`}
                      title={theme.label}
                      description={theme.tagline}
                      count={count}
                      backdropUrl={visual?.backdropUrl ?? null}
                      featuredTitle={visual?.featuredTitle ?? null}
                      tag={catTag}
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
