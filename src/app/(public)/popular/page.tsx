import type { Metadata } from 'next';
import { CatalogHub } from '@/components/public/CatalogHub';
import { POPULAR_CATALOG } from '@/lib/public-catalog';
import { SeoService } from '@/lib/services/SeoService';
import { MovieService } from '@/lib/services/MovieService';

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'popular', {
    title: 'Popular & Trending Movie Rankings',
    description:
      'Explore MovieFlix live TMDB trending charts, audience favorites, Bayesian top-rated movies, and the latest theatrical and streaming releases.',
    path: '/popular',
  });
}

export default async function PopularHubPage() {
  const [counts, liveTrending] = await Promise.all([
    MovieService.getPopularHubCounts(),
    MovieService.getLiveTrendingCatalog('day', 40).catch(() => ({ total: 0 })),
  ]);
  const countBySlug = new Map([
    ['trending', liveTrending.total],
    ['most-popular', counts.mostPopular],
    ['top-rated', counts.topRated],
    ['latest-releases', counts.latestReleases],
  ]);

  return (
    <CatalogHub
      eyebrow="Movie rankings"
      title="Popular & trending ways to discover movies"
      description="Choose how you want to explore: live daily TMDB trending movies, audience favorites, Bayesian top-rated classics, or the latest releases."
      path="/popular"
      items={POPULAR_CATALOG.map((item) => ({
        href: `/popular/${item.slug}`,
        title: item.label,
        description: item.description,
        count: countBySlug.get(item.slug),
      }))}
    />
  );
}
