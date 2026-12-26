import type { Metadata } from 'next';
import Link from 'next/link';
import { CatalogHub } from '@/components/public/CatalogHub';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { MovieService } from '@/lib/services/MovieService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { ORIGIN_CATALOG, type OriginCatalogItem } from '@/lib/public-catalog';
import { SeoService } from '@/lib/services/SeoService';
import type { HubTagTone } from '@/components/public/EditorialHubCard';

export const dynamic = 'force-dynamic';

function originCodeBadge(item: OriginCatalogItem): string {
  if (item.slug === 'nordic') return 'NORDIC';
  return item.countryCodes[0] || item.languageCodes[0]?.toUpperCase() || 'INTL';
}

function originRegionTag(item: OriginCatalogItem): { label: string; tone: HubTagTone } {
  const code = item.countryCodes[0] || '';
  if (['US', 'CA', 'AU', 'NZ'].includes(code)) return { label: 'Americas & Oceania', tone: 'blue' };
  if (['GB', 'IE', 'FR', 'DE', 'ES', 'IT', 'SE', 'NL', 'BE', 'CH', 'AT', 'IS', 'LU', 'PL'].includes(code)) {
    return { label: 'European Cinema', tone: 'green' };
  }
  if (['JP', 'KR', 'SG', 'HK', 'TW', 'CN', 'IN', 'ID', 'MY'].includes(code)) {
    return { label: 'Asian Cinema', tone: 'warm' };
  }
  if (['IL', 'AE', 'SA'].includes(code)) return { label: 'MENA Cinema', tone: 'amber' };
  return { label: 'World Cinema', tone: 'neutral' };
}

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'countries', {
    title: 'Movies by Country & Language',
    description:
      'Explore published movies by production country or spoken language across US, UK, European, Japanese, Korean, and global cinema.',
    path: '/countries',
  });
}

export default async function CountriesPage() {
  const [counts, visuals] = await Promise.all([
    MovieService.countOriginGroups(ORIGIN_CATALOG),
    HubVisualService.getOriginVisuals(ORIGIN_CATALOG),
  ]);

  const items = ORIGIN_CATALOG.map((item) => {
    const visual = visuals.get(item.slug);
    return {
      href: `/origin/${item.slug}`,
      title: item.label,
      description: `Discover films connected to ${item.label} through production origin or a matching spoken language.`,
      count: counts.get(item.slug) || 0,
      backdropUrl: visual?.backdropUrl ?? null,
      featuredTitle: visual?.featuredTitle ?? null,
      indexBadge: originCodeBadge(item),
      tag: originRegionTag(item),
    };
  }).filter((entry) => entry.count >= 3);

  const beforeGridSlot = (
    <section
      aria-labelledby="countries-streaming-bridges-heading"
      className="rounded-xl border border-border/80 bg-card/70 p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="countries-streaming-bridges-heading"
          className="text-xs font-semibold uppercase tracking-[0.16em] text-primary"
        >
          Tier-1 Regional Streaming &amp; Studio Shortcuts
        </h2>
        <Link href="/streaming" prefetch={false} className="text-xs font-semibold text-primary hover:underline">
          All streaming catalogs →
        </Link>
      </div>
      <HorizontalScrollRail ariaLabel="Regional streaming and studio shortcuts" trackClassName="gap-2 pb-1">
        {[
          { href: '/streaming/netflix/in/us', label: 'Netflix US' },
          { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
          { href: '/streaming/bbc-iplayer', label: 'BBC iPlayer (UK)' },
          { href: '/streaming/netflix/in/canada', label: 'Netflix Canada' },
          { href: '/streaming/netflix/in/australia', label: 'Netflix Australia' },
          { href: '/streaming/netflix/in/germany', label: 'Netflix Germany' },
          { href: '/streaming/netflix/in/france', label: 'Netflix France' },
          { href: '/streaming/netflix/in/japan', label: 'Netflix Japan' },
          { href: '/streaming/u-next', label: 'U-NEXT Japan' },
          { href: '/streaming/netflix/in/south-korea', label: 'Netflix South Korea' },
          { href: '/studio/studio-ghibli', label: 'Studio Ghibli' },
          { href: '/studio/cj-enm', label: 'CJ ENM Korea' },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className="inline-flex min-h-9 shrink-0 items-center rounded-lg border bg-background/85 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary"
          >
            {item.label}
          </Link>
        ))}
      </HorizontalScrollRail>
    </section>
  );

  return (
    <CatalogHub
      eyebrow="Explore global cinema"
      title="Movies by country and language"
      description="Browse MovieFlix by production origin and spoken language. A film can appear in both relevant groups when its production country and language differ."
      path="/countries"
      beforeGridSlot={beforeGridSlot}
      items={items}
    />
  );
}
