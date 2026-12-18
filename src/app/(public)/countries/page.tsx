import type { Metadata } from 'next';
import { CatalogHub } from '@/components/public/CatalogHub';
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

  return (
    <CatalogHub
      eyebrow="Explore global cinema"
      title="Movies by country and language"
      description="Browse MovieFlix by production origin and spoken language. A film can appear in both relevant groups when its production country and language differ."
      path="/countries"
      items={items}
    />
  );
}
