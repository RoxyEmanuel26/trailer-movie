'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowRight, Compass, Film, Flame, Loader2, Search, Sparkles, Star, X } from 'lucide-react';
import { moviePath } from '@/lib/public-routes';
import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { DECADE_CATALOG } from '@/lib/decade-catalog';

export const OPEN_SEARCH_EVENT = 'movieflix:open-search';

interface QuickSearchMovie {
  id: string;
  title: string;
  slug: string;
  posterUrl: string | null;
  releaseDate: string | null;
  voteAverage: number | null;
  trendingRank?: number;
}

interface HubMatch {
  href: string;
  label: string;
  kind: 'Streaming' | 'Studio' | 'Theme' | 'Decade';
}

const STATIC_DISCOVERY_HUBS: HubMatch[] = [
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
  ...DECADE_CATALOG.filter((item) => item.startYear >= 2010).map((item) => ({
    href: `/decade/${item.slug}`,
    label: item.label,
    kind: 'Decade' as const,
  })),
];

const QUICK_EXPLORE_CHIPS = [
  { href: '/popular/trending', label: 'All Trending' },
  { href: '/upcoming', label: 'Upcoming' },
  { href: '/tonight', label: 'Movie Picker', highlight: true },
  { href: '/streaming/netflix/in/us', label: 'Netflix US' },
  { href: '/movies/under-90-minutes', label: 'Under 90m' },
  { href: '/decade/2010s', label: '2010s Best' },
];

function matchStaticHubs(query: string): HubMatch[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const prefixMatches: HubMatch[] = [];
  const containsMatches: HubMatch[] = [];
  for (const hub of STATIC_DISCOVERY_HUBS) {
    const lower = hub.label.toLowerCase();
    const slugLower = hub.href.toLowerCase();
    if (lower.startsWith(needle)) {
      prefixMatches.push(hub);
    } else if (lower.includes(needle) || slugLower.includes(needle)) {
      containsMatches.push(hub);
    }
    if (prefixMatches.length >= 4 && containsMatches.length >= 4) break;
  }
  return [...prefixMatches, ...containsMatches].slice(0, 4);
}

export function NavbarSearch() {
  const [isSearchOpen, setIsSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [results, setResults] = React.useState<QuickSearchMovie[]>([]);
  const [trendingPicks, setTrendingPicks] = React.useState<QuickSearchMovie[]>([]);
  const [trendingLoaded, setTrendingLoaded] = React.useState(false);
  const [totalResults, setTotalResults] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const router = useRouter();

  const trimmedQuery = searchQuery.trim();
  const hubMatches = React.useMemo(() => matchStaticHubs(trimmedQuery), [trimmedQuery]);

  const openSearch = React.useCallback(() => {
    setIsSearchOpen(true);
    setTimeout(() => inputRef.current?.focus(), 20);
  }, []);

  const closeSearch = React.useCallback(() => {
    setIsSearchOpen(false);
    setActiveIndex(-1);
  }, []);

  // Global Cmd+K / Ctrl+K, "/" shortcut, and cross-component open-search event (used by MobileBottomNav & NavbarMobile)
  React.useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      } else if (event.key === '/' && !isEditable && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        openSearch();
      }
    };
    const handleOpenEvent = () => openSearch();

    document.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener(OPEN_SEARCH_EVENT, handleOpenEvent);
    return () => {
      document.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener(OPEN_SEARCH_EVENT, handleOpenEvent);
    };
  }, [openSearch]);

  // Load live zero-query trending picks once per session when opened
  React.useEffect(() => {
    if (!isSearchOpen || trendingLoaded) return;
    let active = true;
    fetch('/api/trending?limit=5')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        const items: QuickSearchMovie[] = Array.isArray(json?.data) ? json.data : [];
        setTrendingPicks(items.slice(0, 5));
        setTrendingLoaded(true);
      })
      .catch(() => {
        if (active) setTrendingLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [isSearchOpen, trendingLoaded]);

  // Debounced movie search
  React.useEffect(() => {
    if (!isSearchOpen || trimmedQuery.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/search?query=${encodeURIComponent(trimmedQuery)}&page=1`, {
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
        setResults(items.slice(0, 6));
        setTotalResults(total);
        setActiveIndex(-1);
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
  }, [isSearchOpen, trimmedQuery]);

  const navTargets = React.useMemo(() => {
    if (trimmedQuery.length < 2) {
      return trendingPicks.map((movie) => moviePath(movie.slug));
    }
    return [...hubMatches.map((h) => h.href), ...results.map((movie) => moviePath(movie.slug))];
  }, [trimmedQuery, trendingPicks, hubMatches, results]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && navTargets[activeIndex]) {
      router.push(navTargets[activeIndex]);
      closeSearch();
      return;
    }
    if (trimmedQuery) {
      router.push(`/search?q=${encodeURIComponent(trimmedQuery)}`);
      closeSearch();
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && navTargets.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % navTargets.length);
    } else if (e.key === 'ArrowUp' && navTargets.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? navTargets.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      closeSearch();
    }
  };

  const showZeroQuery = trimmedQuery.length < 2;
  const hasSearchMatches = hubMatches.length > 0 || results.length > 0;

  return (
    <DialogPrimitive.Root open={isSearchOpen} onOpenChange={setIsSearchOpen}>
      {/* Phone icon button + Tablet/PC Search Pill trigger */}
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-10 items-center justify-center gap-2.5 rounded-xl border border-transparent px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:border-border/80 md:bg-card/75 md:px-3.5 md:hover:border-primary/45 md:hover:bg-card"
          aria-label="Search movies, studios, and streaming guides (Ctrl+K)"
        >
          <Search className="h-[1.1rem] w-[1.1rem] shrink-0 md:h-4 md:w-4" aria-hidden="true" />
          <span className="hidden text-[0.82rem] font-normal text-muted-foreground md:inline xl:hidden">
            Search…
          </span>
          <span className="hidden text-[0.82rem] font-normal text-muted-foreground xl:inline">
            Search movies, Netflix, A24…
          </span>
          <kbd className="hidden rounded-md border border-border/80 bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground md:inline-block">
            ⌘K
          </kbd>
        </button>
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/72 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex max-h-[min(84dvh,39rem)] w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-border/85 bg-popover/98 shadow-2xl backdrop-blur-xl focus:outline-none sm:top-[10vh]"
        >
          <DialogPrimitive.Title className="sr-only">
            Search MovieFlix catalog and discovery guides
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Search movies, actors, film studios, licensed streaming guides, themes, and cinema decades.
          </DialogPrimitive.Description>

          {/* Sticky Command Input */}
          <form onSubmit={handleSearch} className="flex shrink-0 items-center gap-2.5 border-b border-border/75 px-4 py-3">
            {isLoading ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <input
              ref={inputRef}
              type="search"
              placeholder="Search movies, Netflix, A24, 2010s…"
              className="h-8 w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-sm"
              value={searchQuery}
              onKeyDown={handleInputKeyDown}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                setActiveIndex(-1);
                if (next.trim().length < 2) {
                  setResults([]);
                  setTotalResults(0);
                  setIsLoading(false);
                }
              }}
            />
            {searchQuery.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setResults([]);
                  setTotalResults(0);
                  setActiveIndex(-1);
                  inputRef.current?.focus();
                }}
                className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                Clear
              </button>
            ) : null}
            <DialogPrimitive.Close
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Close search"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </form>

          {/* Scrollable Body */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {showZeroQuery ? (
              <div>
                <div className="flex items-center justify-between border-b border-border/60 px-4 py-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Trending today</span>
                  </p>
                  <Link
                    href="/popular/trending"
                    prefetch={false}
                    onClick={closeSearch}
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
                  >
                    Full chart
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>

                {trendingPicks.length > 0 ? (
                  <div className="divide-y divide-border/55">
                    {trendingPicks.map((movie, idx) => {
                      const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                      return (
                        <Link
                          key={movie.id}
                          href={moviePath(movie.slug)}
                          prefetch={false}
                          onClick={closeSearch}
                          className={`flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent/70 ${
                            activeIndex === idx ? 'bg-accent' : ''
                          }`}
                        >
                          <span className="w-6 text-center text-xs font-bold tabular-nums text-primary">
                            #{movie.trendingRank || idx + 1}
                          </span>
                          <div className="relative h-11 w-8 shrink-0 overflow-hidden rounded-md bg-muted">
                            {movie.posterUrl ? (
                              <Image src={movie.posterUrl} alt={movie.title} fill sizes="32px" className="object-cover" />
                            ) : (
                              <div className="flex h-full items-center justify-center text-muted-foreground">
                                <Film className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">{movie.title}</p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                              {year ? <span className="tabular-nums">{year}</span> : null}
                              {movie.voteAverage ? (
                                <span className="inline-flex items-center gap-0.5 font-medium text-amber-400">
                                  <Star className="h-3 w-3 fill-current" />
                                  {movie.voteAverage.toFixed(1)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <p className="px-4 py-5 text-sm text-muted-foreground">
                    Type a movie title, studio (A24, TOHO), platform (Netflix), theme, or decade (2010s).
                  </p>
                )}

                <div className="border-t border-border/60 bg-muted/35 px-4 py-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Quick shortcuts
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {QUICK_EXPLORE_CHIPS.map((chip) => (
                      <Link
                        key={chip.href}
                        href={chip.href}
                        prefetch={false}
                        onClick={closeSearch}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary"
                      >
                        {chip.highlight ? <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" /> : null}
                        {chip.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            ) : hasSearchMatches ? (
              <div>
                {hubMatches.length > 0 ? (
                  <div className="border-b border-border/60 bg-muted/25 p-2.5">
                    <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Discovery Guides
                    </p>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {hubMatches.map((hub, idx) => (
                        <Link
                          key={hub.href}
                          href={hub.href}
                          prefetch={false}
                          onClick={closeSearch}
                          className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-sm transition-colors hover:bg-accent ${
                            activeIndex === idx ? 'bg-accent' : ''
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                            <Compass className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                            <span className="truncate">{hub.label}</span>
                          </span>
                          <span className="ml-2 shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {hub.kind}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : null}

                {results.length > 0 ? (
                  <div className="divide-y divide-border/55">
                    {results.map((movie, idx) => {
                      const navIdx = hubMatches.length + idx;
                      const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                      return (
                        <Link
                          key={movie.id}
                          href={moviePath(movie.slug)}
                          prefetch={false}
                          onClick={closeSearch}
                          className={`flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent/70 ${
                            activeIndex === navIdx ? 'bg-accent' : ''
                          }`}
                        >
                          <div className="relative h-12 w-8 shrink-0 overflow-hidden rounded-md bg-muted">
                            {movie.posterUrl ? (
                              <Image
                                src={movie.posterUrl}
                                alt={movie.title}
                                fill
                                sizes="32px"
                                className="object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-muted-foreground">
                                <Film className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">{movie.title}</p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                              {year ? <span className="tabular-nums">{year}</span> : null}
                              {movie.voteAverage ? (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-400">
                                  <Star className="h-3 w-3 fill-current" />
                                  {movie.voteAverage.toFixed(1)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                        </Link>
                      );
                    })}
                  </div>
                ) : null}

                {results.length > 0 ? (
                  <Link
                    href={`/search?q=${encodeURIComponent(trimmedQuery)}`}
                    onClick={closeSearch}
                    className="flex items-center justify-center gap-1.5 border-t border-border/60 bg-muted/40 px-4 py-3 text-xs font-semibold text-primary transition-colors hover:bg-muted"
                  >
                    <span>
                      View all {totalResults.toLocaleString()} results for &ldquo;{trimmedQuery}&rdquo;
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            ) : isLoading ? (
              <div className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Searching catalog…</span>
              </div>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-foreground">No instant matches for &ldquo;{trimmedQuery}&rdquo;</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Press Enter to run a full catalog search across titles, cast, and keywords.
                </p>
                <Link
                  href={`/search?q=${encodeURIComponent(trimmedQuery)}`}
                  onClick={closeSearch}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90"
                >
                  Search full catalog
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          {/* Subtle Desktop Keyboard Legend */}
          <div className="hidden shrink-0 items-center justify-between border-t border-border/60 bg-muted/30 px-4 py-2 text-[11px] text-muted-foreground sm:flex">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border bg-background px-1 py-0.5 font-mono text-[10px]">↑↓</kbd>
                Navigate
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border bg-background px-1 py-0.5 font-mono text-[10px]">↵</kbd>
                Open
              </span>
            </div>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border bg-background px-1 py-0.5 font-mono text-[10px]">Esc</kbd>
              Close
            </span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
