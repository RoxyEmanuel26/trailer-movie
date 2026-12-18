'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Bookmark,
  Check,
  Clock,
  Dices,
  Download,
  Film,
  History,
  Link2,
  Play,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  buildSharedWatchlistPath,
  MAX_WATCHLIST_ITEMS,
  readLocalWatchlist,
  WATCHLIST_EVENT_NAME,
  WATCHLIST_STORAGE_KEY,
  writeLocalWatchlist,
  type WatchlistEntry,
} from '@/lib/watchlist';
import {
  clearRecentlyViewed,
  readRecentlyViewed,
  RECENTLY_VIEWED_EVENT_NAME,
  RECENTLY_VIEWED_STORAGE_KEY,
  type RecentlyViewedMovie,
} from '@/lib/recently-viewed';
import { moviePath } from '@/lib/public-routes';
import { QuickTrailerButton } from './QuickTrailerButton';
import { WatchlistButton } from './WatchlistButton';

export interface SharedWatchlistMovie {
  id: string;
  tmdbId: number | null;
  slug: string;
  title: string;
  posterUrl: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  voteAverage: number | null;
  youtubeTrailerId?: string | null;
}

interface WatchlistClientProps {
  sharedMovies: SharedWatchlistMovie[];
  trendingFallback?: SharedWatchlistMovie[];
  isSharedView: boolean;
  siteUrl: string;
}

type WatchlistSortMode = 'recent' | 'rating' | 'shortest';

function formatTotalRuntime(items: Array<{ runtimeMinutes: number | null }>): string | null {
  const totalMinutes = items.reduce((acc, m) => acc + (m.runtimeMinutes || 0), 0);
  if (totalMinutes <= 0) return null;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function WatchlistClient({
  sharedMovies,
  trendingFallback = [],
  isSharedView,
  siteUrl,
}: WatchlistClientProps) {
  const [localItems, setLocalItems] = React.useState<WatchlistEntry[]>([]);
  const [recentItems, setRecentItems] = React.useState<RecentlyViewedMovie[]>([]);
  const [activeTab, setActiveTab] = React.useState<'saved' | 'recent'>('saved');
  const [sortMode, setSortMode] = React.useState<WatchlistSortMode>('recent');
  const [pickedTonightId, setPickedTonightId] = React.useState<string | null>(null);
  const [hydrated, setHydrated] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    const syncWatchlist = () => {
      setLocalItems(readLocalWatchlist());
      setHydrated(true);
    };
    const syncRecent = () => {
      setRecentItems(readRecentlyViewed());
    };
    syncWatchlist();
    syncRecent();

    const onWatchlistStorage = (event: StorageEvent) => {
      if (event.key === WATCHLIST_STORAGE_KEY) syncWatchlist();
      if (event.key === RECENTLY_VIEWED_STORAGE_KEY) syncRecent();
    };
    window.addEventListener(WATCHLIST_EVENT_NAME, syncWatchlist);
    window.addEventListener(RECENTLY_VIEWED_EVENT_NAME, syncRecent);
    window.addEventListener('storage', onWatchlistStorage);
    return () => {
      window.removeEventListener(WATCHLIST_EVENT_NAME, syncWatchlist);
      window.removeEventListener(RECENTLY_VIEWED_EVENT_NAME, syncRecent);
      window.removeEventListener('storage', onWatchlistStorage);
    };
  }, []);

  const rawDisplayedItems: Array<SharedWatchlistMovie & { savedAt?: number }> = isSharedView
    ? sharedMovies
    : localItems;

  const displayedItems = React.useMemo(() => {
    const copy = [...rawDisplayedItems];
    if (sortMode === 'rating') {
      copy.sort((a, b) => (b.voteAverage ?? 0) - (a.voteAverage ?? 0));
    } else if (sortMode === 'shortest') {
      copy.sort((a, b) => (a.runtimeMinutes ?? 9999) - (b.runtimeMinutes ?? 9999));
    }
    return copy;
  }, [rawDisplayedItems, sortMode]);

  const totalRuntimeLabel = formatTotalRuntime(displayedItems);
  const pickedTonightMovie = pickedTonightId
    ? displayedItems.find((item) => item.id === pickedTonightId) || null
    : null;

  const sharePath = buildSharedWatchlistPath(displayedItems);
  const shareUrl = React.useMemo(() => {
    if (!sharePath) return null;
    const base =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : siteUrl.replace(/\/+$/, '');
    return `${base}${sharePath}`;
  }, [sharePath, siteUrl]);

  const handleCopyShareUrl = async () => {
    if (!shareUrl) {
      toast.info('Save at least one movie to generate a shareable Watchlist link.');
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Shareable Watchlist link copied!');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleRemove = (id: string, title: string) => {
    const previous = localItems;
    const next = localItems.filter((item) => item.id !== id);
    writeLocalWatchlist(next);
    setLocalItems(next);
    if (pickedTonightId === id) setPickedTonightId(null);
    toast.info(`Removed "${title}" from your Watchlist`, {
      action: {
        label: 'Undo',
        onClick: () => {
          writeLocalWatchlist(previous);
          setLocalItems(previous);
        },
      },
    });
  };

  const handleClearAll = () => {
    const previous = localItems;
    if (previous.length === 0) return;
    writeLocalWatchlist([]);
    setLocalItems([]);
    setPickedTonightId(null);
    toast.info(`Cleared ${previous.length} ${previous.length === 1 ? 'movie' : 'movies'} from your Watchlist`, {
      action: {
        label: 'Undo',
        onClick: () => {
          writeLocalWatchlist(previous);
          setLocalItems(previous);
        },
      },
    });
  };

  const handlePickOneTonight = () => {
    if (displayedItems.length === 0) return;
    const pool =
      displayedItems.length > 1
        ? displayedItems.filter((item) => item.id !== pickedTonightId)
        : displayedItems;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    setPickedTonightId(chosen.id);
    toast.success(`Tonight's pick from your Watchlist: ${chosen.title}`);
  };

  const handleImportShared = () => {
    if (!sharedMovies.length) return;
    const current = readLocalWatchlist();
    const existingIds = new Set(current.map((item) => item.id));
    const additions: WatchlistEntry[] = sharedMovies
      .filter((movie) => !existingIds.has(movie.id))
      .map((movie) => ({
        ...movie,
        savedAt: Date.now(),
      }));
    const merged = [...additions, ...current].slice(0, MAX_WATCHLIST_ITEMS);
    writeLocalWatchlist(merged);
    setLocalItems(merged);
    toast.success(
      additions.length > 0
        ? `Imported ${additions.length} ${additions.length === 1 ? 'movie' : 'movies'} into your Watchlist!`
        : 'All movies from this shared list are already in your Watchlist.',
    );
  };

  return (
    <div className="space-y-7 sm:space-y-8">
      {/* Mode Tabs (Saved Watchlist vs Recently Viewed) */}
      {!isSharedView ? (
        <div className="flex flex-wrap items-center gap-2 border-b pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            aria-pressed={activeTab === 'saved'}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'saved'
                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                : 'bg-card text-foreground hover:border-primary/45 hover:text-primary'
            }`}
          >
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            <span>Saved Watchlist</span>
            {hydrated ? (
              <span className="rounded-full bg-black/15 px-2 py-0.5 text-xs tabular-nums">
                {localItems.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recent')}
            aria-pressed={activeTab === 'recent'}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'recent'
                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                : 'bg-card text-foreground hover:border-primary/45 hover:text-primary'
            }`}
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Recently Viewed</span>
            {hydrated && recentItems.length > 0 ? (
              <span className="rounded-full bg-black/15 px-2 py-0.5 text-xs tabular-nums">
                {recentItems.length}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}

      {/* Recently Viewed Tab */}
      {!isSharedView && activeTab === 'recent' ? (
        <div className="space-y-6">
          {recentItems.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/60 p-4">
                <p className="text-sm text-muted-foreground">
                  <strong className="font-semibold tabular-nums text-foreground">
                    {recentItems.length}
                  </strong>{' '}
                  recently viewed {recentItems.length === 1 ? 'movie' : 'movies'} stored privately in this browser.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentlyViewed();
                    setRecentItems([]);
                    toast.info('Cleared recently viewed history');
                  }}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-medium text-muted-foreground transition hover:border-destructive/50 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear history</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-6 lg:gap-y-8">
                {recentItems.map((movie) => (
                  <div key={`recent-${movie.id}`} className="group flex min-w-0 flex-col gap-2.5">
                    <Link
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      className="relative block aspect-[2/3] w-full overflow-hidden rounded-[0.9rem] bg-muted shadow-md ring-1 ring-black/5 sm:rounded-[1.1rem] dark:ring-white/10"
                    >
                      {movie.posterUrl ? (
                        <Image
                          src={movie.posterUrl}
                          alt={`${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ''} official movie poster`}
                          fill
                          sizes="(max-width: 640px) 46vw, (max-width: 1024px) 23vw, 220px"
                          className="object-cover transition duration-500 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          <Film className="h-8 w-8 opacity-40" />
                        </div>
                      )}
                      {movie.voteAverage ? (
                        <div className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {movie.voteAverage.toFixed(1)}
                        </div>
                      ) : null}
                    </Link>
                    <div className="min-w-0 space-y-1.5">
                      <Link
                        href={moviePath(movie.slug)}
                        prefetch={false}
                        className="line-clamp-2 text-sm font-semibold leading-snug tracking-[-0.02em] transition-colors hover:text-primary"
                      >
                        {movie.title}
                      </Link>
                      <WatchlistButton
                        variant="compact"
                        className="w-full justify-center"
                        movie={{
                          id: movie.id,
                          tmdbId: null,
                          slug: movie.slug,
                          title: movie.title,
                          posterUrl: movie.posterUrl,
                          releaseYear: movie.releaseYear,
                          runtimeMinutes: movie.runtimeMinutes ?? null,
                          voteAverage: movie.voteAverage ?? null,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="cinema-panel flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
              <History className="mb-4 h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <h2 className="text-lg font-semibold">No recently viewed movies yet</h2>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">
                Movies you open on MovieFlix appear here automatically so you can jump back to trailers or save them later.
              </p>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Shared Watchlist Banner */}
          {isSharedView ? (
            <div className="flex flex-col gap-4 rounded-2xl border border-primary/40 bg-primary/8 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  Shared Movie Watchlist
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  You are viewing a shared list of {sharedMovies.length}{' '}
                  {sharedMovies.length === 1 ? 'movie' : 'movies'}. Import them to your personal browser Watchlist in one click.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sharedMovies.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleImportShared}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Import All to My Watchlist</span>
                  </button>
                ) : null}
                <Link
                  href="/watchlist"
                  className="inline-flex min-h-11 items-center rounded-xl border bg-background px-4 py-2 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary"
                >
                  View My Watchlist
                </Link>
              </div>
            </div>
          ) : null}

          {/* Randomizer Spotlight */}
          {pickedTonightMovie ? (
            <div className="flex flex-col gap-4 rounded-2xl border-2 border-primary/50 bg-primary/8 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
                  <Dices className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                    Tonight&apos;s Random Watchlist Pick
                  </p>
                  <p className="text-base font-semibold text-foreground sm:text-lg">
                    {pickedTonightMovie.title}
                    {pickedTonightMovie.releaseYear ? ` (${pickedTonightMovie.releaseYear})` : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={moviePath(pickedTonightMovie.slug)}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Open Trailer &amp; Streaming</span>
                </Link>
                {displayedItems.length > 1 ? (
                  <button
                    type="button"
                    onClick={handlePickOneTonight}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/45"
                  >
                    <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Spin Again</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Summary + Sort + Share Toolbar */}
          {displayedItems.length > 0 ? (
            <div className="flex flex-col gap-4 rounded-2xl border bg-card/60 p-4 lg:flex-row lg:items-center lg:justify-between lg:p-5">
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground sm:gap-4">
                <span>
                  <strong className="font-semibold tabular-nums text-foreground">
                    {displayedItems.length}
                  </strong>{' '}
                  {displayedItems.length === 1 ? 'movie' : 'movies'}
                </span>
                {totalRuntimeLabel ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    <span>Total runtime: {totalRuntimeLabel}</span>
                  </span>
                ) : null}
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <span className="sr-only">Sort watchlist</span>
                  <select
                    value={sortMode}
                    onChange={(event) => setSortMode(event.target.value as WatchlistSortMode)}
                    className="h-10 rounded-xl border bg-background px-3 text-base font-medium text-foreground focus:border-primary focus:outline-none sm:text-xs"
                  >
                    <option value="recent">Recently Saved</option>
                    <option value="rating">Highest Rated</option>
                    <option value="shortest">Shortest Runtime</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePickOneTonight}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary/15"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pick One Tonight</span>
                </button>
                {shareUrl ? (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Link Copied!' : 'Share Link'}</span>
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`Check out my movie watchlist on MovieFlix (${displayedItems.length} films): ${shareUrl}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center rounded-xl border bg-background px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary/40 hover:text-primary"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={`https://x.com/intent/tweet?text=${encodeURIComponent(`My movie watchlist on MovieFlix (${displayedItems.length} picks):`)}&url=${encodeURIComponent(shareUrl)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center rounded-xl border bg-background px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary/40 hover:text-primary"
                    >
                      X / Twitter
                    </a>
                  </>
                ) : null}

                {!isSharedView ? (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border bg-background px-3 py-2 text-xs font-medium text-muted-foreground transition hover:border-destructive/50 hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear all</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Hydration-safe Loading Skeleton (prevents empty-state flash for returning users) */}
          {!isSharedView && !hydrated ? (
            <div className="grid min-h-[20rem] grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-6">
              {[1, 2, 3, 4, 5, 6].map((slot) => (
                <div key={slot} className="space-y-2.5 animate-pulse">
                  <div className="aspect-[2/3] w-full rounded-[1rem] bg-muted" />
                  <div className="h-4 w-3/4 rounded bg-muted" />
                  <div className="h-3 w-1/2 rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : displayedItems.length > 0 ? (
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-6 lg:gap-y-8">
              {displayedItems.map((movie) => (
                <div
                  key={movie.id}
                  className={`group flex min-w-0 flex-col gap-2.5 ${
                    pickedTonightId === movie.id ? 'rounded-2xl ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
                  }`}
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[0.9rem] bg-muted shadow-md ring-1 ring-black/5 sm:rounded-[1.1rem] dark:ring-white/10">
                    <Link href={moviePath(movie.slug)} prefetch={false} className="block h-full w-full">
                      {movie.posterUrl ? (
                        <Image
                          src={movie.posterUrl}
                          alt={`${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ''} official movie poster`}
                          fill
                          sizes="(max-width: 640px) 46vw, (max-width: 1024px) 23vw, 220px"
                          className="object-cover transition duration-500 group-hover:scale-[1.04] group-hover:brightness-75"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          <Film className="h-8 w-8 opacity-40" />
                        </div>
                      )}
                    </Link>

                    {movie.voteAverage ? (
                      <div className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {movie.voteAverage.toFixed(1)}
                      </div>
                    ) : null}

                    {!isSharedView ? (
                      <button
                        type="button"
                        onClick={() => handleRemove(movie.id, movie.title)}
                        aria-label={`Remove ${movie.title} from Watchlist`}
                        title="Remove from Watchlist"
                        className="absolute left-2 top-2 z-20 grid h-11 w-11 cursor-pointer place-items-center rounded-xl bg-black/75 text-white backdrop-blur-md transition hover:bg-destructive"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}

                    {movie.youtubeTrailerId ? (
                      <QuickTrailerButton
                        youtubeTrailerId={movie.youtubeTrailerId}
                        movie={{
                          id: movie.id,
                          slug: movie.slug,
                          title: movie.title,
                          posterUrl: movie.posterUrl,
                          releaseYear: movie.releaseYear,
                          runtimeMinutes: movie.runtimeMinutes,
                          voteAverage: movie.voteAverage,
                        }}
                      />
                    ) : null}
                  </div>

                  <div className="min-w-0">
                    <Link
                      href={moviePath(movie.slug)}
                      prefetch={false}
                      className="line-clamp-2 text-sm font-semibold leading-snug tracking-[-0.02em] transition-colors hover:text-primary sm:text-base"
                    >
                      {movie.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {movie.releaseYear || 'TBA'}
                      {movie.runtimeMinutes ? ` · ${movie.runtimeMinutes}m` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-10">
              <div className="cinema-panel flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center sm:py-16">
                <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-primary/15 text-primary">
                  <Bookmark className="h-6 w-6" aria-hidden="true" />
                </span>
                <h2 className="text-xl font-semibold">
                  {isSharedView ? 'No matching movies found for this shared link' : 'Your Watchlist is empty'}
                </h2>
                <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                  Tap &ldquo;Save to Watchlist&rdquo; on any movie page or swipe right in the Movie Night Picker to build a shareable list with no account needed.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    href="/tonight"
                    prefetch={false}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Try Movie Night Picker</span>
                  </Link>
                  <Link
                    href="/upcoming"
                    prefetch={false}
                    className="inline-flex min-h-11 items-center rounded-xl border bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary"
                  >
                    Browse Upcoming Trailers
                  </Link>
                </div>
              </div>

              {/* Instant Trending Suggestions so empty state is immediately actionable */}
              {trendingFallback.length > 0 ? (
                <section aria-labelledby="watchlist-trending-heading">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <div>
                      <p className="eyebrow mb-1">Start your list</p>
                      <h2 id="watchlist-trending-heading" className="text-xl font-semibold tracking-tight">
                        Trending movies to save right now
                      </h2>
                    </div>
                    <Link
                      href="/popular/trending"
                      prefetch={false}
                      className="text-xs font-semibold text-primary hover:underline sm:text-sm"
                    >
                      View all →
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-6">
                    {trendingFallback.map((movie) => (
                      <div key={`fallback-${movie.id}`} className="group flex min-w-0 flex-col gap-2">
                        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[0.9rem] bg-muted shadow-md ring-1 ring-black/5 sm:rounded-[1.1rem] dark:ring-white/10">
                          <Link href={moviePath(movie.slug)} prefetch={false} className="block h-full w-full">
                            {movie.posterUrl ? (
                              <Image
                                src={movie.posterUrl}
                                alt={`${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ''} official movie poster`}
                                fill
                                sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 220px"
                                className="object-cover transition duration-500 group-hover:scale-[1.04]"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center">
                                <Film className="h-8 w-8 opacity-40" />
                              </div>
                            )}
                          </Link>
                          {movie.youtubeTrailerId ? (
                            <QuickTrailerButton
                              youtubeTrailerId={movie.youtubeTrailerId}
                              movie={{
                                id: movie.id,
                                slug: movie.slug,
                                title: movie.title,
                                posterUrl: movie.posterUrl,
                                releaseYear: movie.releaseYear,
                                runtimeMinutes: movie.runtimeMinutes,
                                voteAverage: movie.voteAverage,
                              }}
                            />
                          ) : null}
                        </div>
                        <Link
                          href={moviePath(movie.slug)}
                          prefetch={false}
                          className="line-clamp-1 text-sm font-semibold hover:text-primary"
                        >
                          {movie.title}
                        </Link>
                        <WatchlistButton
                          variant="compact"
                          className="w-full justify-center"
                          movie={{
                            id: movie.id,
                            tmdbId: movie.tmdbId,
                            slug: movie.slug,
                            title: movie.title,
                            posterUrl: movie.posterUrl,
                            releaseYear: movie.releaseYear,
                            runtimeMinutes: movie.runtimeMinutes,
                            voteAverage: movie.voteAverage,
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
