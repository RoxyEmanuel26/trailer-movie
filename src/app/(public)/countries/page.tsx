import type { Metadata } from 'next';
import { CatalogHub } from '@/components/public/CatalogHub';
import { MovieService } from '@/lib/services/MovieService';
import { ORIGIN_CATALOG } from '@/lib/public-catalog';
import { SeoService } from '@/lib/services/SeoService';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'countries', { title: 'Movies by Country & Language', description: 'Explore published movies by production country or spoken language across US, UK, European, Japanese, Korean, and global cinema.', path: '/countries' });
}
export default async function CountriesPage() {
  const counts = await MovieService.countOriginGroups(ORIGIN_CATALOG);
  const items = ORIGIN_CATALOG.map((item) => ({
    href: `/origin/${item.slug}`,
    title: item.label,
    description: `Discover films connected to ${item.label} through production origin or a matching spoken language.`,
    count: counts.get(item.slug) || 0,
  })).filter((entry) => entry.count >= 3);
  return <CatalogHub eyebrow="Explore global cinema" title="Movies by country and language" description="Browse MovieFlix by production origin and spoken language. A film can appear in both relevant groups when its production country and language differ." path="/countries" items={items} />;
}
