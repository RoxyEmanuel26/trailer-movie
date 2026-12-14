'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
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
  Loader2,
  Menu,
  Search,
  Sparkles,
  Star,
  Trophy,
  Tv,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { ORIGIN_CATALOG, POPULAR_CATALOG } from '@/lib/public-catalog';
import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { DECADE_CATALOG } from '@/lib/decade-catalog';
import { MovieFlixMark } from '@/components/brand/MovieFlixLogo';
import { moviePath } from '@/lib/public-routes';

interface NavbarMobileProps {
  genres: Array<{ id: string; name: string; slug: string }>;
  years: number[];
}

interface QuickSearchMovie {
  id: string;
  title: string;
  slug: string;
  posterUrl: string | null;
  releaseDate: string | null;
  voteAverage: number | null;
}

const FEATURED_COUNTRY_GUIDES = [
  { href: '/streaming/netflix/in/us', label: 'Netflix US' },
  { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
  { href: '/streaming/prime-video/in/uk', label: 'Prime UK' },
  { href: '/streaming/disney-plus/in/us', label: 'Disney+ US' },
  { href: '/streaming/netflix/in/japan', label: 'Netflix JP' },
  { href: '/streaming/netflix/in/south-korea', label: 'Netflix KR' },
];

export function NavbarMobile({ genres, years }: NavbarMobileProps) {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [isOpen, setIsOpen] = React.useState(false);
  const [results, setResults] = React.useState<QuickSearchMovie[]>([]);
  const [totalResults, setTotalResults] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(false);
  const router = useRouter();
  const pathname = usePathname();

  React.useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!isOpen || trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/search?query=${encodeURIComponent(trimmed)}&page=1`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          setResults([]);
          setTotalResults(0);
          return;
        }
        const json = await res.json();
        const items: QuickSearchMovie[] = Array.isArray(json?.data?.data) ? json.data.data : [];
        const total = typeof json?.data?.total === 'number' ? json.data.total : items.length;
        setResults(items.slice(0, 5));
        setTotalResults(total);
      } catch {
        if (!controller.signal.aborted) {
          setResults([]);
          setTotalResults(0);
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, isOpen]);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (!open) {
      setResults([]);
      setTotalResults(0);
      setIsLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      handleOpenChange(false);
    }
  };

  const closeMenu = () => handleOpenChange(false);

  return (
    <Sheet open={isOpen} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-10 w-10 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" />
          <span className="sr-only">Open navigation menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="flex h-dvh w-[min(90vw,24.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <SheetDescription className="sr-only">
          Browse MovieFlix featured charts, streaming guides, genres, studios, and search movies.
        </SheetDescription>

        {/* Drawer Header + Inline Search */}
        <div className="shrink-0 border-b border-border/75 bg-background/95 px-4 pb-3.5 pt-[max(0.85rem,env(safe-area-inset-top))] backdrop-blur-xl sm:px-5">
          <Link href="/" className="flex min-h-10 items-center gap-2.5 pr-12" onClick={closeMenu}>
            <MovieFlixMark className="h-8 w-8 text-primary" />
            <SheetTitle className="text-[1.05rem] font-semibold tracking-[-0.03em]">MovieFlix</SheetTitle>
          </Link>

          <form onSubmit={handleSearch} className="mt-3.5 flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                placeholder="Search movies, Netflix, A24…"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchQuery(next);
                  if (next.trim().length < 2) {
                    setResults([]);
                    setTotalResults(0);
                    setIsLoading(false);
                  }
                }}
                className="h-10 rounded-xl bg-card/85 pl-9 text-sm"
              />
            </div>
            <Button type="submit" size="icon" className="h-10 w-10 shrink-0 rounded-xl">
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span className="sr-only">Search</span>
            </Button>
          </form>

          {searchQuery.trim().length >= 2 && results.length > 0 ? (
            <div className="mt-2 overflow-hidden rounded-xl border border-border/80 bg-card shadow-lg">
              <div className="divide-y divide-border/60">
                {results.map((movie) => {
                  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                  return (
                    <Link
                      key={movie.id}
                      href={moviePath(movie.slug)}
                      onClick={closeMenu}
                      className="flex items-center gap-3 px-3 py-2 transition-colors hover:bg-accent"
                    >
                      <div className="relative h-10 w-7 shrink-0 overflow-hidden rounded bg-muted">
                        {movie.posterUrl ? (
                          <Image
                            src={movie.posterUrl}
                            alt={movie.title}
                            fill
                            sizes="28px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-muted-foreground">
                            <Film className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-foreground">{movie.title}</p>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                          {year ? <span className="tabular-nums">{year}</span> : null}
                          {movie.voteAverage ? (
                            <span className="inline-flex items-center gap-0.5 text-amber-400">
                              <Star className="h-2.5 w-2.5 fill-current" />
                              {movie.voteAverage.toFixed(1)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
              <Link
                href={`/search?q=${encodeURIComponent(searchQuery.trim())}`}
                onClick={closeMenu}
                className="block border-t border-border/60 bg-muted/40 px-3 py-2 text-center text-xs font-semibold text-primary"
              >
                View all {totalResults.toLocaleString()} results
              </Link>
            </div>
          ) : null}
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
                    : 'border-primary/25 bg-primary/[0.06] hover:border-primary/45'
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
                    : 'border-primary/25 bg-primary/[0.06] hover:border-primary/45'
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">Movie Picker</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Match your mood</p>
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
                    : 'border-border/80 bg-card/70 hover:border-primary/35 hover:bg-card'
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-foreground">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">Upcoming</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">New trailers</p>
                </div>
              </Link>

              <Link
                href="/watchlist"
                prefetch={false}
                aria-current={pathname === '/watchlist' ? 'page' : undefined}
                onClick={closeMenu}
                className={cn(
                  'group flex flex-col gap-1.5 rounded-2xl border p-3 transition-all active:scale-[0.98]',
                  pathname === '/watchlist'
                    ? 'border-primary/45 bg-muted'
                    : 'border-border/80 bg-card/70 hover:border-primary/35 hover:bg-card'
                )}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-foreground">
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight text-foreground">Watchlist</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Saved movies</p>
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
                  href: '/movies/under-2-hours',
                  label: 'Under 2 hours',
                  icon: Clock,
                  active: pathname === '/movies/under-2-hours',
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
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={closeMenu}
                    className={cn(
                      'flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors active:scale-[0.98]',
                      item.active
                        ? 'border-primary/45 bg-primary/10 text-primary'
                        : 'border-border/75 bg-card/55 text-foreground hover:bg-muted'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-primary/85" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* 3. Expandable Browse Directory */}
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
                        'flex min-h-9 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === `/genre/${genre.slug}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted'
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
                  className="mt-2 inline-flex text-xs font-semibold text-primary hover:underline"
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
                      className="flex min-h-9 items-center rounded-lg border border-primary/25 bg-primary/[0.06] px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/12"
                    >
                      {guide.label}
                    </Link>
                  ))}
                </div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Licensed services
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {STREAMING_CATALOG.slice(0, 10).map((item) => (
                    <Link
                      key={item.slug}
                      href={`/streaming/${item.slug}`}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-9 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === `/streaming/${item.slug}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted'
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
                  className="mt-2 inline-flex text-xs font-semibold text-primary hover:underline"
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
                  {POPULAR_CATALOG.map((item) => (
                    <Link
                      key={item.slug}
                      href={`/popular/${item.slug}`}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-9 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === `/popular/${item.slug}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted'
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
                  {ORIGIN_CATALOG.slice(0, 10).map((item) => (
                    <Link
                      key={item.slug}
                      href={`/origin/${item.slug}`}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-9 items-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        pathname === `/origin/${item.slug}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted'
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
                  className="mt-2 inline-flex text-xs font-semibold text-primary hover:underline"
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
                  {DECADE_CATALOG.slice(0, 6).map((decade) => (
                    <Link
                      key={decade.slug}
                      href={`/decade/${decade.slug}`}
                      prefetch={false}
                      onClick={closeMenu}
                      className={cn(
                        'flex min-h-9 items-center justify-center rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors',
                        pathname === `/decade/${decade.slug}`
                          ? 'border-primary/45 bg-primary/15 text-primary'
                          : 'border-primary/25 bg-primary/[0.06] text-primary hover:bg-primary/12'
                      )}
                    >
                      {decade.shortLabel}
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
                        'flex min-h-9 items-center justify-center rounded-lg border px-2 py-1.5 text-xs font-medium tabular-nums transition-colors',
                        pathname === `/year/${year}`
                          ? 'border-primary/45 bg-primary/10 text-primary'
                          : 'border-border/70 bg-background/80 text-foreground hover:bg-muted'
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
                  className="mt-2 inline-flex text-xs font-semibold text-primary hover:underline"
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
    <details className="group/mobile">
      <summary
        className={cn(
          'flex min-h-12 cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted/65 active:bg-muted [&::-webkit-details-marker]:hidden',
          active && 'text-primary'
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
