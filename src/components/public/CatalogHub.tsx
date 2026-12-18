import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';

interface CatalogHubItem {
  href: string;
  title: string;
  description: string;
  count?: number;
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
}: {
  eyebrow: string;
  title: string;
  description: string;
  path: string;
  items: CatalogHubItem[];
  beforeGridSlot?: ReactNode;
  extraListItems?: CatalogHubItem[];
  dateModified?: string;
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

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={graph} />
      <nav aria-label="Breadcrumb" className="mb-7 flex gap-2 text-xs font-medium text-muted-foreground">
        <Link href="/" className="hover:text-primary">Home</Link><span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">{title}</span>
      </nav>
      <header className="mb-9 max-w-3xl sm:mb-12">
        <p className="eyebrow mb-3">{eyebrow}</p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">{title}</h1>
        <p
          data-speakable="summary"
          className="mt-4 max-w-[65ch] text-base leading-7 text-muted-foreground sm:text-lg"
        >
          {description}
        </p>
        {dateModified && formattedUpdated ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Catalog refreshed <time dateTime={dateModified}>{formattedUpdated}</time>
          </p>
        ) : null}
      </header>
      {beforeGridSlot ? <div className="mb-9 sm:mb-12">{beforeGridSlot}</div> : null}
      <section aria-label={title}>
        <div className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Link key={item.href} href={item.href} className="group min-h-40 bg-card p-5 transition-colors hover:bg-accent sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <h2 className="text-xl font-semibold tracking-[-0.03em] group-hover:text-primary">{item.title}</h2>
                <ArrowUpRight className="h-5 w-5 shrink-0 text-muted-foreground transition group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-primary" />
              </div>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.description}</p>
              {typeof item.count === 'number' ? <p className="mt-4 text-xs font-semibold tabular-nums">{item.count.toLocaleString('en-US')} {item.count === 1 ? 'movie' : 'movies'}</p> : null}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
