'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Compass, Film, Flame, Loader2, Search, Sparkles, Star, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { moviePath } from '@/lib/public-routes';
import { STREAMING_CATALOG } from '@/lib/streaming-catalog';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { DECADE_CATALOG } from '@/lib/decade-catalog';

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
  const containerRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const router = useRouter();

  const trimmedQuery = searchQuery.trim();
  const hubMatches = React.useMemo(() => matchStaticHubs(trimmedQuery), [trimmedQuery]);

  // Global Cmd+K / Ctrl+K and "/" keyboard shortcut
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
        setIsSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 10);
      } else if (event.key === '/' && !isEditable && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setIsSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 10);
      } else if (event.key === 'Escape' && isSearchOpen) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isSearchOpen]);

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
    if (trimmedQuery.length < 2) {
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
  }, [trimmedQuery]);

  React.useEffect(() => {
    if (!isSearchOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isSearchOpen]);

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
      setIsSearchOpen(false);
      return;
    }
    if (trimmedQuery) {
      router.push(`/search?q=${encodeURIComponent(trimmedQuery)}`);
      setIsSearchOpen(false);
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
      setIsSearchOpen(false);
    }
  };

  if (isSearchOpen) {
    const showZeroQuery = trimmedQuery.length < 2;
    const showSearchDropdown = trimmedQuery.length >= 2 && (hubMatches.length > 0 || results.length > 0);

    return (
      <div ref={containerRef} className="relative hidden md:block">
        <form onSubmit={handleSearch} className="relative flex items-center">
          <Input
            ref={inputRef}
            type="search"
            placeholder="Search movies, studios, themes, 2010s..."
            className="w-72 pr-8 lg:w-80"
            autoFocus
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
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-0 h-full px-2"
            onClick={() => {
              setIsSearchOpen(false);
              setSearchQuery('');
              setResults([]);
              setTotalResults(0);
              setIsLoading(false);
              setActiveIndex(-1);
            }}
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
          </Button>
        </form>

        {showZeroQuery ? (
          <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border bg-background/95 shadow-2xl backdrop-blur-xl lg:w-96">
            <div className="border-b px-3.5 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Trending today</span>
              </p>
            </div>
            {trendingPicks.length > 0 ? (
              <div className="divide-y">
                {trendingPicks.map((movie, idx) => {
                  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                  return (
                    <Link
                      key={movie.id}
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      onClick={() => setIsSearchOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2 transition-colors hover:bg-accent ${
                        activeIndex === idx ? 'bg-accent' : ''
                      }`}
                    >
                      <span className="w-5 text-center text-xs font-bold tabular-nums text-primary">
                        #{movie.trendingRank || idx + 1}
                      </span>
                      <div className="relative h-10 w-7 shrink-0 overflow-hidden rounded bg-muted">
                        {movie.posterUrl ? (
                          <Image src={movie.posterUrl} alt={movie.title} fill sizes="28px" className="object-cover" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-muted-foreground">
                            <Film className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{movie.title}</p>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {year ? <span>{year}</span> : null}
                          {movie.voteAverage ? (
                            <span className="inline-flex items-center gap-0.5 text-amber-400">
                              <Star className="h-3 w-3 fill-current" />
                              {movie.voteAverage.toFixed(1)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="px-4 py-3 text-xs text-muted-foreground">
                Type a movie title, studio (A24, TOHO), platform (Netflix), theme, or decade (2010s).
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1.5 border-t bg-muted/40 px-3 py-2.5 text-xs">
              <Link
                href="/popular/trending"
                prefetch={false}
                onClick={() => setIsSearchOpen(false)}
                className="rounded-lg border bg-background px-2.5 py-1 font-medium hover:border-primary/45 hover:text-primary"
              >
                All Trending
              </Link>
              <Link
                href="/upcoming"
                prefetch={false}
                onClick={() => setIsSearchOpen(false)}
                className="rounded-lg border bg-background px-2.5 py-1 font-medium hover:border-primary/45 hover:text-primary"
              >
                Upcoming
              </Link>
              <Link
                href="/tonight"
                prefetch={false}
                onClick={() => setIsSearchOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 font-medium hover:border-primary/45 hover:text-primary"
              >
                <Sparkles className="h-3 w-3 text-primary" />
                Movie Picker
              </Link>
              <Link
                href="/decade/2010s"
                prefetch={false}
                onClick={() => setIsSearchOpen(false)}
                className="rounded-lg border bg-background px-2.5 py-1 font-medium hover:border-primary/45 hover:text-primary"
              >
                2010s Best
              </Link>
            </div>
          </div>
        ) : showSearchDropdown ? (
          <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border bg-background/95 shadow-2xl backdrop-blur-xl lg:w-96">
            {hubMatches.length > 0 ? (
              <div className="border-b bg-muted/25 p-2">
                <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Discovery Guides
                </p>
                <div className="grid grid-cols-1 gap-0.5">
                  {hubMatches.map((hub, idx) => (
                    <Link
                      key={hub.href}
                      href={hub.href}
                      prefetch={false}
                      onClick={() => setIsSearchOpen(false)}
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition-colors hover:bg-accent ${
                        activeIndex === idx ? 'bg-accent' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {hub.label}
                      </span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {hub.kind}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            {results.length > 0 ? (
              <div className="divide-y">
                {results.map((movie, idx) => {
                  const navIdx = hubMatches.length + idx;
                  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
                  return (
                    <Link
                      key={movie.id}
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      onClick={() => setIsSearchOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-accent ${
                        activeIndex === navIdx ? 'bg-accent' : ''
                      }`}
                    >
                      <div className="relative h-12 w-8 shrink-0 overflow-hidden rounded bg-muted">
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
                          {year ? <span>{year}</span> : null}
                          {movie.voteAverage ? (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <Star className="h-3 w-3 fill-current" />
                              {movie.voteAverage.toFixed(1)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : null}

            {results.length > 0 ? (
              <Link
                href={`/search?q=${encodeURIComponent(trimmedQuery)}`}
                onClick={() => setIsSearchOpen(false)}
                className="block border-t bg-muted/40 px-4 py-2.5 text-center text-xs font-semibold text-primary transition-colors hover:bg-muted"
              >
                View all {totalResults.toLocaleString()} results for &ldquo;{trimmedQuery}&rdquo;
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setIsSearchOpen(true)}
      className="hidden h-10 items-center gap-2 rounded-xl border border-transparent px-2.5 text-muted-foreground hover:border-border hover:text-foreground md:inline-flex"
      aria-label="Search movies and guides (Ctrl+K)"
    >
      <Search className="h-4 w-4" />
      <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground xl:inline-block">
        ⌘K
      </kbd>
    </Button>
  );
}
