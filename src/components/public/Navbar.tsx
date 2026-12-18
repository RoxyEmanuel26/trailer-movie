import * as React from 'react';
import Link from 'next/link';
import { Bookmark } from 'lucide-react';
import { NavbarSearch, type NavHubSearchItem } from './NavbarSearch';
import { NavbarThemeToggle } from './NavbarThemeToggle';
import { NavbarMobile } from './NavbarMobile';
import { WatchlistCountBadge } from './WatchlistCountBadge';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { BrowseNav, TabletQuickNav, type NavCatalogLink } from './BrowseNav';
import { MovieFlixLogo } from '@/components/brand/MovieFlixLogo';
import { unstable_cache } from 'next/cache';
import { HOMEPAGE_CATALOG_TAG } from '@/lib/homepage-cache';
import { isTransientDatabaseError } from '@/lib/database-errors';
import { logger } from '@/lib/logger';
import { loadPublicDataWithSnapshot } from '@/lib/public-catalog-snapshot';
import { ORIGIN_CATALOG, POPULAR_CATALOG } from '@/lib/public-catalog';
import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { DECADE_CATALOG } from '@/lib/decade-catalog';

type BrowseNavigationData = {
  genres: Array<{ id: string; name: string; slug: string }>;
  years: number[];
};

function isBrowseNavigationData(value: unknown): value is BrowseNavigationData {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  return Array.isArray(data.genres)
    && data.genres.every((genre) => genre && typeof genre.id === 'string'
      && typeof genre.name === 'string' && typeof genre.slug === 'string')
    && Array.isArray(data.years)
    && data.years.every((year) => Number.isSafeInteger(year));
}
let lastNavigationWarningAt = 0;

function warnNavigationFallback(message: string) {
  if (Date.now() - lastNavigationWarningAt < 60_000) return;
  lastNavigationWarningAt = Date.now();
  logger.warn(message);
}

// Compute ultra-lightweight label/href projections on the server so ~1,650 lines
// of editorial descriptions, FAQs, and keyword IDs never enter the global client JS bundle.
const NAV_POPULAR_ITEMS: NavCatalogLink[] = POPULAR_CATALOG.map((item) => ({
  slug: item.slug,
  label: item.label,
  href: `/popular/${item.slug}`,
}));

const NAV_DECADE_ITEMS: NavCatalogLink[] = DECADE_CATALOG.slice(0, 6).map((item) => ({
  slug: item.slug,
  label: item.shortLabel,
  href: `/decade/${item.slug}`,
}));

const NAV_ORIGIN_ITEMS: NavCatalogLink[] = ORIGIN_CATALOG.slice(0, 10).map((item) => ({
  slug: item.slug,
  label: item.label.split(' / ')[0],
  href: `/origin/${item.slug}`,
}));

const NAV_STREAMING_ITEMS: NavCatalogLink[] = STREAMING_CATALOG.slice(0, 12).map((item) => ({
  slug: item.slug,
  label: item.label,
  href: `/streaming/${item.slug}`,
}));

const NAV_SEARCH_HUBS: NavHubSearchItem[] = [
  { href: '/in-theaters', label: 'Now Playing in Theaters', kind: 'Guide' },
  { href: '/stats', label: 'Global Streaming & Cinema Statistics', kind: 'Guide' },
  { href: '/popular/highest-grossing', label: 'Highest-Grossing Box Office', kind: 'Guide' },
  { href: '/movies/pg-13', label: 'Best PG-13 Movies', kind: 'Guide' },
  { href: '/movies/r-rated', label: 'Best R-Rated Movies', kind: 'Guide' },
  { href: '/movies/family-friendly', label: 'Best Family-Friendly Movies', kind: 'Guide' },
  ...STREAMING_CATALOG.map((item) => ({
    href: `/streaming/${item.slug}`,
    label: item.label,
    kind: 'Streaming' as const,
  })),
  ...STUDIO_CATALOG.map((item) => ({
    href: `/studio/${item.slug}`,
    label: item.name,
    kind: 'Studio' as const,
  })),
  ...THEME_CATALOG.map((item) => ({
    href: `/theme/${item.slug}`,
    label: item.label,
    kind: 'Theme' as const,
  })),
  ...DECADE_CATALOG.filter((item) => item.startYear >= 2000).map((item) => ({
    href: `/decade/${item.slug}`,
    label: item.label,
    kind: 'Decade' as const,
  })),
];

const getBrowseNavigation = unstable_cache(
  () => loadPublicDataWithSnapshot('browse-navigation-v1', async () => {
    const [genres, yearStats] = await Promise.all([
      GenreService.listGenres(),
      MovieService.listPublishedReleaseYearStats(),
    ]);
    const indexableYears = yearStats
      .filter((item) => Number(item.count) >= 3)
      .map((item) => item.year);
    const years = indexableYears.length > 0 ? indexableYears : yearStats.map((item) => item.year);
    return { genres, years };
  }, isBrowseNavigationData),
  ['public-browse-navigation-v3'],
  { revalidate: 3600, tags: [HOMEPAGE_CATALOG_TAG] },
);

export async function Navbar() {
  let navigation: BrowseNavigationData;
  try {
    const result = await getBrowseNavigation();
    if (result.source === 'snapshot') warnNavigationFallback('Browse navigation is using the last valid catalog snapshot');
    navigation = result.data;
  } catch (error) {
    if (!isTransientDatabaseError(error)) throw error;
    warnNavigationFallback('Browse navigation database unavailable and no recent snapshot exists');
    navigation = { genres: [], years: [] };
  }
  const { genres, years } = navigation;

  return (
    <header className="glass-header sticky top-0 z-50 w-full">
      <div className="mx-auto flex h-16 max-w-[90rem] items-center justify-between gap-3 px-4 sm:px-6 lg:h-[4.25rem] lg:px-8">
        <div className="flex min-w-0 items-center gap-4 lg:gap-7">
          <Link href="/" className="group flex shrink-0 items-center gap-2.5" aria-label="MovieFlix home">
            <MovieFlixLogo
              markClassName="transition-transform duration-200 group-hover:-rotate-3 group-active:scale-95"
              wordmarkClassName="text-[1.02rem] sm:text-[1.08rem]"
            />
          </Link>

          {/* Tablet quick-nav with active state highlighting (768px–1023px) */}
          <TabletQuickNav />

          {/* Desktop streamlined navigation with curated mega-menus */}
          <BrowseNav
            genres={genres}
            years={years}
            popularItems={NAV_POPULAR_ITEMS}
            decadeItems={NAV_DECADE_ITEMS}
            originItems={NAV_ORIGIN_ITEMS.slice(0, 9)}
            streamingItems={NAV_STREAMING_ITEMS}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <NavbarSearch discoveryHubs={NAV_SEARCH_HUBS} />
          <Link
            href="/watchlist"
            prefetch={false}
            rel="nofollow"
            aria-label="My Watchlist"
            title="My Watchlist"
            className="relative hidden h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex md:h-10 md:w-10"
          >
            <Bookmark className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
            <WatchlistCountBadge />
          </Link>
          <NavbarThemeToggle />
          <NavbarMobile
            genres={genres}
            years={years}
            popularItems={NAV_POPULAR_ITEMS}
            decadeItems={NAV_DECADE_ITEMS}
            originItems={NAV_ORIGIN_ITEMS}
            streamingItems={NAV_STREAMING_ITEMS.slice(0, 10)}
          />
        </div>
      </div>
    </header>
  );
}
