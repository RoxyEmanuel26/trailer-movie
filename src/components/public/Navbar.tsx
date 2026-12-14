import * as React from 'react';
import Link from 'next/link';
import { Bookmark } from 'lucide-react';
import { NavbarSearch } from './NavbarSearch';
import { NavbarThemeToggle } from './NavbarThemeToggle';
import { NavbarMobile } from './NavbarMobile';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { BrowseNav } from './BrowseNav';
import { MovieFlixLogo } from '@/components/brand/MovieFlixLogo';
import { unstable_cache } from 'next/cache';
import { HOMEPAGE_CATALOG_TAG } from '@/lib/homepage-cache';
import { isTransientDatabaseError } from '@/lib/database-errors';
import { logger } from '@/lib/logger';
import { loadPublicDataWithSnapshot } from '@/lib/public-catalog-snapshot';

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
        <div className="flex min-w-0 items-center gap-5 lg:gap-8">
          <Link href="/" className="group flex shrink-0 items-center gap-2.5" aria-label="MovieFlix home">
            <MovieFlixLogo
              markClassName="transition-transform duration-200 group-hover:-rotate-3 group-active:scale-95"
              wordmarkClassName="text-[1.02rem] sm:text-[1.08rem]"
            />
          </Link>

          {/* Tablet quick-nav so 768px–1023px screens never have an empty middle bar */}
          <nav aria-label="Tablet quick navigation" className="hidden items-center gap-0.5 md:flex lg:hidden">
            <Link href="/popular/trending" prefetch={false} className="nav-link">
              Trending
            </Link>
            <Link href="/movies" prefetch={false} className="nav-link">
              Movies
            </Link>
            <Link href="/upcoming" prefetch={false} className="nav-link">
              Upcoming
            </Link>
            <Link href="/tonight" prefetch={false} className="nav-link">
              Picker
            </Link>
          </nav>

          {/* Desktop 6-item streamlined navigation with curated mega-menus */}
          <BrowseNav genres={genres} years={years} />
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <NavbarSearch />
          <Link
            href="/watchlist"
            prefetch={false}
            aria-label="My Watchlist"
            title="My Watchlist"
            className="hidden h-10 w-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
          >
            <Bookmark className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
          </Link>
          <NavbarThemeToggle />
          <NavbarMobile genres={genres} years={years} />
        </div>
      </div>
    </header>
  );
}
