import type { ReactNode } from 'react';
import Link from 'next/link';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { EditorialHubCard, type HubTagTone } from '@/components/public/EditorialHubCard';
import { HubGridMotion } from '@/components/public/HubGridMotion';

export interface CatalogHubItem {
  href: string;
  title: string;
  subtitle?: string;
  description: string;
  count?: number;
  backdropUrl?: string | null;
  posterStrip?: string[];
  logoUrl?: string | null;
  logoVariant?: 'square' | 'plate';
  monogramText?: string;
  indexBadge?: string;
  watermarkText?: string;
  tag?: {
    label: string;
    tone?: HubTagTone;
  };
  featuredTitle?: string | null;
}

export function CatalogHub({
  eyebrow,
  title,
  description,
  path,
  items,
  beforeGridSlot,
  extraListItems,
  dateModified,
  layout = 'grid',
}: {
  eyebrow: string;
  title: string;
  description: string;
  path: string;
  items: CatalogHubItem[];
  beforeGridSlot?: ReactNode;
  extraListItems?: CatalogHubItem[];
  dateModified?: string;
  layout?: 'grid' | 'bento-5';
}) {
  const fullUrl = absoluteUrl(path);
  const listId = `${fullUrl}#items`;
  const breadcrumbId = `${fullUrl}#breadcrumb`;
  const combinedSchemaItems = [...(extraListItems || []), ...items];
  const formattedUpdated = dateModified
    ? new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(dateModified))
    : null;

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${fullUrl}#webpage`,
        url: fullUrl,
        name: title,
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
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: title, item: fullUrl },
        ],
      },
      {
        '@type': 'ItemList',
        '@id': listId,
        name: title,
        numberOfItems: combinedSchemaItems.length,
        itemListElement: combinedSchemaItems.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.title,
          url: absoluteUrl(item.href),
        })),
      },
    ],
  };

  const isBento5 = layout === 'bento-5' && items.length === 5;
  const gridClass = isBento5
    ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-6'
    : 'grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3';

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={graph} />
      <nav aria-label="Breadcrumb" className="mb-7 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Link href="/" className="transition-colors hover:text-primary">Home</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">{title}</span>
      </nav>
      <header className="mb-10 max-w-3xl sm:mb-12">
        <p className="eyebrow mb-3">{eyebrow}</p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          {title}
        </h1>
        <p
          data-speakable="summary"
          className="mt-4 max-w-[65ch] text-base leading-7 text-muted-foreground sm:text-lg"
        >
          {description}
        </p>
        {dateModified && formattedUpdated ? (
          <p className="mt-3 font-mono text-xs text-muted-foreground">
            Catalog refreshed <time dateTime={dateModified}>{formattedUpdated}</time>
          </p>
        ) : null}
      </header>
      {beforeGridSlot ? <div className="mb-10 sm:mb-12">{beforeGridSlot}</div> : null}
      <section aria-label={title}>
        <HubGridMotion className={gridClass}>
          {items.map((item, index) => {
            const bentoSpanClass = isBento5
              ? index < 2
                ? 'lg:col-span-3'
                : index === 4
                  ? 'sm:col-span-2 lg:col-span-2'
                  : 'lg:col-span-2'
              : '';
            return (
              <EditorialHubCard
                key={item.href}
                href={item.href}
                title={item.title}
                subtitle={item.subtitle}
                description={item.description}
                count={item.count}
                backdropUrl={item.backdropUrl}
                posterStrip={item.posterStrip}
                logoUrl={item.logoUrl}
                logoVariant={item.logoVariant}
                monogramText={item.monogramText}
                indexBadge={item.indexBadge}
                watermarkText={item.watermarkText}
                tag={item.tag}
                featuredTitle={item.featuredTitle}
                priority={index === 0}
                featuredSpan={isBento5 && index < 2}
                className={bentoSpanClass}
              />
            );
          })}
        </HubGridMotion>
      </section>
    </div>
  );
}
