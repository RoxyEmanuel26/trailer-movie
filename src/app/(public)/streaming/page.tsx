import type { Metadata } from 'next';
import Link from 'next/link';
import { CatalogHub } from '@/components/public/CatalogHub';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { MovieService } from '@/lib/services/MovieService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import type { HubTagTone } from '@/components/public/EditorialHubCard';

export const dynamic = 'force-dynamic';

const FEATURED_COUNTRY_CATALOGS = [
  { href: '/streaming/netflix/in/us', label: 'Netflix US' },
  { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
  { href: '/streaming/prime-video/in/uk', label: 'Prime Video UK' },
  { href: '/streaming/disney-plus/in/us', label: 'Disney+ US' },
  { href: '/streaming/netflix/in/canada', label: 'Netflix Canada' },
  { href: '/streaming/netflix/in/australia', label: 'Netflix Australia' },
  { href: '/streaming/netflix/in/germany', label: 'Netflix Germany' },
  { href: '/streaming/netflix/in/france', label: 'Netflix France' },
  { href: '/streaming/netflix/in/japan', label: 'Netflix Japan' },
  { href: '/streaming/netflix/in/south-korea', label: 'Netflix South Korea' },
  { href: '/streaming/bbc-iplayer', label: 'BBC iPlayer (UK)' },
  { href: '/streaming/tubi/in/us', label: 'Tubi US (Ad-Supported)' },
  { href: '/streaming/ad-supported', label: 'Ad-Supported Legal Guide' },
  { href: '/streaming/netflix/new', label: 'New on Netflix' },
];

function streamingAccessTag(accessLabel: string): { label: string; tone: HubTagTone } {
  const lower = accessLabel.toLowerCase();
  if (lower.includes('free') || lower.includes('ad-supported')) {
    return { label: 'Ad-Supported', tone: 'green' };
  }
  if (lower.includes('rental') && lower.includes('subscription')) {
    return { label: 'Stream & Store', tone: 'blue' };
  }
  if (lower.includes('rental') || lower.includes('purchase') || lower.includes('store')) {
    return { label: 'Rent & Buy', tone: 'amber' };
  }
  return { label: 'Subscription', tone: 'neutral' };
}

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'streaming', {
    title: 'Movies by Streaming Service & Country',
    description:
      'Compare licensed movie catalogs across Netflix, Prime Video, Disney+, Apple TV, Max, Hulu, BBC iPlayer, Shudder, Tubi, and regional stores.',
    path: '/streaming',
  });
}

export default async function StreamingHubPage() {
  const [counts, visuals, dbLastModified] = await Promise.all([
    MovieService.countStreamingGroups(STREAMING_CATALOG),
    HubVisualService.getStreamingVisuals(STREAMING_CATALOG),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  const items = STREAMING_CATALOG.map((item) => {
    const visual = visuals.get(item.slug);
    return {
      href: `/streaming/${item.slug}`,
      title: item.label,
      description: item.tagline,
      count: counts.get(item.slug) || 0,
      backdropUrl: visual?.backdropUrl ?? null,
      logoUrl: visual?.logoUrl ?? null,
      logoVariant: 'square' as const,
      featuredTitle: visual?.featuredTitle ?? null,
      tag: streamingAccessTag(item.accessLabel),
    };
  }).filter((entry) => entry.count >= 3);

  const beforeGridSlot = (
    <section
      aria-labelledby="featured-country-catalogs-heading"
      className="rounded-xl border border-border/80 bg-card/70 p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          id="featured-country-catalogs-heading"
          className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-primary"
        >
          Popular regional streaming guides
        </h2>
        <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
          Tier-1 Territories
        </span>
      </div>
      <HorizontalScrollRail
        tone="surface"
        ariaLabel="Popular country streaming guides"
        wheelToHorizontal
        trackClassName="gap-2 py-0.5"
      >
        {FEATURED_COUNTRY_CATALOGS.map((entry) => (
          <Link
            key={entry.href}
            href={entry.href}
            prefetch={false}
            className="inline-flex min-h-10 shrink-0 items-center rounded-lg border border-border/80 bg-background/85 px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-foreground/30 hover:text-primary sm:text-sm"
          >
            {entry.label}
          </Link>
        ))}
      </HorizontalScrollRail>
    </section>
  );

  return (
    <CatalogHub
      eyebrow="Licensed streaming"
      title="Movies by streaming service"
      description="Explore MovieFlix titles across licensed subscription platforms, ad-supported services, and digital storefronts. Regional lineups vary by country, so open any film to compare availability where you live."
      path="/streaming"
      items={items}
      beforeGridSlot={beforeGridSlot}
      dateModified={dbLastModified ? dbLastModified.toISOString() : undefined}
    />
  );
}
