import type { Metadata } from 'next';
import { CatalogHub } from '@/components/public/CatalogHub';
import { POPULAR_CATALOG, type PopularMode } from '@/lib/public-catalog';
import { SeoService } from '@/lib/services/SeoService';
import { MovieService } from '@/lib/services/MovieService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import type { HubTagTone } from '@/components/public/EditorialHubCard';

export const dynamic = 'force-dynamic';

const POPULAR_TAG_META: Record<PopularMode, { label: string; tone: HubTagTone; index: string }> = {
  trending: { label: 'Live Chart', tone: 'warm', index: '01' },
  'most-popular': { label: 'Most Watched', tone: 'amber', index: '02' },
  'top-rated': { label: 'Bayesian Score', tone: 'green', index: '03' },
  'latest-releases': { label: 'Fresh Releases', tone: 'blue', index: '04' },
  'highest-grossing': { label: 'Box Office', tone: 'neutral', index: '05' },
};

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'popular', {
    title: 'Popular & Trending Movie Rankings',
    description:
      'Explore live TMDB trending charts, audience favorites, Bayesian top-rated movies, and the latest theatrical and streaming releases.',
    path: '/popular',
  });
}

export default async function PopularHubPage() {
  const [counts, liveTrending] = await Promise.all([
    MovieService.getPopularHubCounts(),
    MovieService.getLiveTrendingCatalog('day', 40).catch(() => ({ total: 0, movies: [] })),
  ]);
  const visuals = await HubVisualService.getPopularVisuals(liveTrending.movies || []);

  const countBySlug = new Map<PopularMode, number>([
    ['trending', liveTrending.total],
    ['most-popular', counts.mostPopular],
    ['top-rated', counts.topRated],
    ['latest-releases', counts.latestReleases],
    ['highest-grossing', counts.highestGrossing],
  ]);

  return (
    <CatalogHub
      eyebrow="Movie rankings"
      title="Popular & trending ways to discover movies"
      description="Choose how you want to explore: live daily TMDB trending movies, audience favorites, Bayesian top-rated classics, latest releases, or worldwide box office leaders."
      path="/popular"
      layout="bento-5"
      items={POPULAR_CATALOG.map((item) => {
        const visual = visuals.get(item.slug);
        const meta = POPULAR_TAG_META[item.slug];
        return {
          href: `/popular/${item.slug}`,
          title: item.label,
          description: item.description,
          count: countBySlug.get(item.slug),
          backdropUrl: visual?.backdropUrl ?? null,
          posterStrip: visual?.posterStrip ?? [],
          featuredTitle: visual?.featuredTitle ?? null,
          indexBadge: meta?.index,
          tag: meta ? { label: meta.label, tone: meta.tone } : undefined,
        };
      })}
    />
  );
}
