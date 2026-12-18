'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Bookmark,
  Building2,
  Calendar,
  CalendarClock,
  ChevronDown,
  Clapperboard,
  Clock,
  Compass,
  Film,
  Flame,
  Globe,
  Layers,
  Menu,
  Search,
  Sparkles,
  Trophy,
  Tv,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { MovieFlixMark } from '@/components/brand/MovieFlixLogo';
import { OPEN_SEARCH_EVENT } from './NavbarSearch';
import type { NavCatalogLink } from './BrowseNav';

interface NavbarMobileProps {
  genres: Array<{ id: string; name: string; slug: string }>;
  years: number[];
  popularItems: NavCatalogLink[];
  decadeItems: NavCatalogLink[];
  originItems: NavCatalogLink[];
  streamingItems: NavCatalogLink[];
}

const FEATURED_COUNTRY_GUIDES = [
  { href: '/streaming/netflix/in/us', label: 'Netflix US' },
  { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
  { href: '/streaming/prime-video/in/uk', label: 'Prime UK' },
  { href: '/streaming/disney-plus/in/us', label: 'Disney+ US' },
  { href: '/streaming/netflix/in/japan', label: 'Netflix JP' },
  { href: '/streaming/netflix/in/south-korea', label: 'Netflix KR' },
];

export function NavbarMobile({
  genres,
  years,
  popularItems,
  decadeItems,
  originItems,
  streamingItems,
}: NavbarMobileProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const pathname = usePathname();
  const closeMenu = () => setIsOpen(false);

  const openUnifiedSearch = () => {
    setIsOpen(false);
    setTimeout(() => {
      window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
    }, 60);
  };

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground md:h-10 md:w-10 lg:hidden"
        >
          <Menu className="h-5 w-5" />
          <span className="sr-only">Open navigation menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="flex h-dvh w-[min(90vw,24.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <SheetDescription className="sr-only">
          Browse MovieFlix featured charts, streaming guides, genres, studios, and search movies.
        </SheetDescription>

        {/* Drawer Header + Unified Search Trigger (opens Command Dialog with hubs + recent views, zero iOS zoom) */}
        <div className="shrink-0 border-b border-border/75 bg-background/95 px-4 pb-3.5 pt-[max(0.85rem,env(safe-area-inset-top))] backdrop-blur-xl sm:px-5">
          <Link href="/" className="flex min-h-10 items-center gap-2.5 pr-12" onClick={closeMenu}>
            <MovieFlixMark className="h-8 w-8 text-primary" />
            <SheetTitle className="text-[1.05rem] font-semibold tracking-[-0.03em]">MovieFlix</SheetTitle>
          </Link>

          <button
            type="button"
            onClick={openUnifiedSearch}
            className="mt-3.5 flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border/80 bg-card/85 px-3.5 text-left text-sm text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground"
          >
            <Search className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">Search movies, Netflix, Ghibli, A24…</span>
          </button>
        </div>

        {/* Scrollable Structured Navigation */}
        <nav
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 sm:px-5"
          aria-label="Mobile navigation"
        >
          {/* 1. Featured 2x2 Action Tiles */}
          <div>
            <p className="mb-2 px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Start exploring
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/popular/trending"
                prefetch={false}
                aria-current={pathname === '/popular/trending' ? 'page' : undefined}
                onClick={closeMenu}
                className={cn(
                  'group flex flex-col gap-1.5 rounded-2xl border p-3 transition-all active:scale-[0.98]',
                  pathname === '/popular/trending'
                    ? 'border-primary/50 bg-primary/12'
                    : 'border-primary/25 bg-primary/[0.06] hover:border-primary/45',
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Flame className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">Trending</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Live top chart</p>
                </div>
              </Link>

              <Link
                href="/tonight"
                prefetch={false}
                aria-current={pathname === '/tonight' ? 'page' : undefined}
                onClick={closeMenu}
                className={cn(
                  'group flex flex-col gap-1.5 rounded-2xl border p-3 transition-all active:scale-[0.98]',
                  pathname === '/tonight'
                    ? 'border-primary/50 bg-primary/12'
                    : 'border-primary/25 bg-primary/[0.06] hover:border-primary/45',
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">Movie Picker</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Solo or couple</p>
                </div>
              </Link>

              <Link
                href="/in-theaters"
                prefetch={false}
                aria-current={pathname === '/in-theaters' ? 'page' : undefined}
                onClick={closeMenu}
                className={cn(
                  'group flex flex-col gap-1.5 rounded-2xl border p-3 transition-all active:scale-[0.98]',
                  pathname === '/in-theaters'
                    ? 'border-primary/45 bg-muted'
                    : 'border-border/80 bg-card/70 hover:border-primary/35 hover:bg-card',
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-foreground">
                  <Clapperboard className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">In Theaters</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Now playing</p>
                </div>
              </Link>

              <Link
                href="/upcoming"
                prefetch={false}
                aria-current={pathname === '/upcoming' || pathname.startsWith('/upcoming/') ? 'page' : undefined}
                onClick={closeMenu}
                className={cn(
                  'group flex flex-col gap-1.5 rounded-2xl border p-3 transition-all active:scale-[0.98]',
                  pathname === '/upcoming' || pathname.startsWith('/upcoming/')
                    ? 'border-primary/45 bg-muted'
                    : 'border-border/80 bg-card/70 hover:border-primary/35 hover:bg-card',
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-foreground">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">Upcoming</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Release calendar</p>
                </div>
              </Link>
            </div>
          </div>

          {/* 2. Curated Discovery Pills */}
          <div>
            <p className="mb-2 px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Curated guides
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { href: '/movies', label: 'All Movies', icon: Film, active: pathname === '/movies' },
                {
                  href: '/collections',
                  label: 'Franchises',
                  icon: Layers,
                  active: pathname === '/collections' || pathname.startsWith('/collection/'),
                },
                {
                  href: '/movies/under-90-minutes',
                  label: 'Under 90 min',
                  icon: Clock,
                  active: pathname === '/movies/under-90-minutes',
                },
                {
                  href: '/movies/pg-13',
                  label: 'PG-13 & Family',
                  icon: Film,
                  active: pathname === '/movies/pg-13' || pathname === '/movies/family-friendly',
                },
                {
                  href: '/studios',
                  label: 'Film Studios',
                  icon: Building2,
                  active: pathname === '/studios' || pathname.startsWith('/studio/'),
                },
                {
                  href: '/themes',
                  label: 'Themes',
                  icon: Compass,
                  active: pathname === '/themes' || pathname.startsWith('/theme/'),
                },
                {
                  href: '/stats',
                  label: 'Cinema Stats',
                  icon: BarChart3,
                  active: pathname === '/stats',
                },
                {
                  href: '/watchlist',
                  label: 'My Watchlist',
                  icon: Bookmark,
                  active: pathname === '/watchlist',
                  nofollow: true,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    rel={item.nofollow ? 'nofollow' : undefined}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={closeMenu}
                    className={cn(
                      'flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors active:scale-[0.98]',
                      item.active
                        ? 'border-primary/45 bg-primary/10 text-primary'
                        : 'border-border/75 bg-card/55 text-foreground hover:bg-muted',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-primary/85" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* 3. Expandable Browse Directory (auto-opens active section) */}
          <div>
            <p className="mb-2 px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Browse directory
            </p>
            <div className="divide-y divide-border/65 overflow-hidden rounded-2xl border border-border/75 bg-card/45">
              <MobileNavSection
                label="Genres"
                icon={<Clapperboard className="h-4 w-4 text-primary" aria-hidden="true" />}
                active={pathname === '/genres' || pathname.startsWith('/genre/')}
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {genres.slice(0, 12).map((genre) => (
                    <Link
                      key={genre.id}
                      href={`/genre/${genre.slug}`}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-10 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === `/genre/${genre.slug}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="truncate">{genre.name}</span>
                    </Link>
                  ))}
                </div>
                <Link
                  href="/genres"
                  prefetch={false}
                  onClick={closeMenu}
                  className="mt-2.5 inline-flex min-h-9 items-center text-xs font-semibold text-primary hover:underline"
                >
                  View all genres →
                </Link>
              </MobileNavSection>

              <MobileNavSection
                label="Streaming & Regions"
                icon={<Tv className="h-4 w-4 text-primary" aria-hidden="true" />}
                active={pathname.startsWith('/streaming')}
              >
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Country guides
                </p>
                <div className="mb-3 grid grid-cols-2 gap-1.5">
                  {FEATURED_COUNTRY_GUIDES.map((guide) => (
                    <Link
                      key={guide.href}
                      href={guide.href}
                      prefetch={false}
                      onClick={closeMenu}
                      className="flex min-h-10 items-center rounded-lg border border-primary/25 bg-primary/[0.06] px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/12"
                    >
                      {guide.label}
                    </Link>
                  ))}
                </div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Licensed services
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {streamingItems.map((item) => (
                    <Link
                      key={item.slug}
                      href={item.href}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-10 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === item.href
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="truncate">{item.label}</span>
                    </Link>
                  ))}
                </div>
                <Link
                  href="/streaming"
                  prefetch={false}
                  onClick={closeMenu}
                  className="mt-2.5 inline-flex min-h-9 items-center text-xs font-semibold text-primary hover:underline"
                >
                  All streaming services →
                </Link>
              </MobileNavSection>

              <MobileNavSection
                label="Rankings"
                icon={<Trophy className="h-4 w-4 text-primary" aria-hidden="true" />}
                active={pathname.startsWith('/popular')}
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {popularItems.map((item) => (
                    <Link
                      key={item.slug}
                      href={item.href}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-10 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === item.href
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="truncate">{item.label}</span>
                    </Link>
                  ))}
                </div>
              </MobileNavSection>

              <MobileNavSection
                label="Countries"
                icon={<Globe className="h-4 w-4 text-primary" aria-hidden="true" />}
                active={pathname.startsWith('/origin/') || pathname === '/countries'}
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {originItems.map((item) => (
                    <Link
                      key={item.slug}
                      href={item.href}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-10 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === item.href
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="truncate">{item.label}</span>
                    </Link>
                  ))}
                </div>
                <Link
                  href="/countries"
                  prefetch={false}
                  onClick={closeMenu}
                  className="mt-2.5 inline-flex min-h-9 items-center text-xs font-semibold text-primary hover:underline"
                >
                  All countries &amp; languages →
                </Link>
              </MobileNavSection>

              <MobileNavSection
                label="Years & Decades"
                icon={<Calendar className="h-4 w-4 text-primary" aria-hidden="true" />}
                active={pathname.startsWith('/year/') || pathname.startsWith('/decade/') || pathname === '/years'}
              >
                <div className="mb-2 grid grid-cols-3 gap-1.5">
                  {decadeItems.map((decade) => (
                    <Link
                      key={decade.slug}
                      href={decade.href}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-10 items-center justify-center rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors',
                        pathname === decade.href
                          ? 'border-primary/45 bg-primary/15 text-primary'
                          : 'border-primary/25 bg-primary/[0.06] text-primary hover:bg-primary/12',
                      )}
                    >
                      {decade.label}
                    </Link>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {years.slice(0, 12).map((year) => (
                    <Link
                      key={year}
                      href={`/year/${year}`}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-10 items-center justify-center rounded-lg border px-2 py-1.5 text-xs font-medium tabular-nums transition-colors',
                        pathname === `/year/${year}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted',
                      )}
                    >
                      {year}
                    </Link>
                  ))}
                </div>
                <Link
                  href="/years"
                  prefetch={false}
                  onClick={closeMenu}
                  className="mt-2.5 inline-flex min-h-9 items-center text-xs font-semibold text-primary hover:underline"
                >
                  All release years →
                </Link>
              </MobileNavSection>
            </div>
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function MobileNavSection({
  label,
  icon,
  children,
  active = false,
}: {
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <details open={active} className="group/mobile">
      <summary
        className={cn(
          'flex min-h-12 cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted/65 active:bg-muted [&::-webkit-details-marker]:hidden',
          active && 'text-primary',
        )}
      >
        <span className="flex items-center gap-2.5">
          {icon}
          <span>
            {label}
            {active ? <span className="sr-only">, current section</span> : null}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-open/mobile:rotate-180" />
      </summary>
      <div className="border-t border-border/50 bg-background/40 px-3.5 pb-3.5 pt-3">{children}</div>
    </details>
  );
}
