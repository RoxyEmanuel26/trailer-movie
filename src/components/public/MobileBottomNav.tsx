'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bookmark, Flame, Home, Search, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { OPEN_SEARCH_EVENT } from './NavbarSearch';
import { WatchlistCountBadge } from './WatchlistCountBadge';

export function MobileBottomNav() {
  const pathname = usePathname();

  const isHome = pathname === '/';
  const isTrending = pathname === '/popular/trending' || pathname.startsWith('/popular');
  const isPicker = pathname === '/tonight';
  const isSaved = pathname === '/watchlist';

  const triggerSearch = () => {
    window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
  };

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="glass-bottom-nav fixed inset-x-0 bottom-0 z-40 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-1.5">
        <Link
          href="/"
          aria-current={isHome ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors active:scale-95',
            isHome ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <span
            className={cn(
              'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
              isHome && 'bg-primary/15'
            )}
          >
            <Home className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
          </span>
          <span>Home</span>
        </Link>

        <Link
          href="/popular/trending"
          prefetch={false}
          aria-current={isTrending ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors active:scale-95',
            isTrending ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <span
            className={cn(
              'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
              isTrending && 'bg-primary/15'
            )}
          >
            <Flame className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
          </span>
          <span>Trending</span>
        </Link>

        <button
          type="button"
          onClick={triggerSearch}
          className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground active:scale-95"
        >
          <span className="flex h-7 w-11 items-center justify-center rounded-full bg-muted/75 text-foreground">
            <Search className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
          </span>
          <span>Search</span>
        </button>

        <Link
          href="/tonight"
          prefetch={false}
          aria-current={isPicker ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors active:scale-95',
            isPicker ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <span
            className={cn(
              'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
              isPicker && 'bg-primary/15'
            )}
          >
            <Sparkles className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
          </span>
          <span>Picker</span>
        </Link>

        <Link
          href="/watchlist"
          prefetch={false}
          rel="nofollow"
          aria-current={isSaved ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors active:scale-95',
            isSaved ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <span
            className={cn(
              'relative flex h-7 w-11 items-center justify-center rounded-full transition-colors',
              isSaved && 'bg-primary/15'
            )}
          >
            <Bookmark className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
            <WatchlistCountBadge className="right-1 top-0" />
          </span>
          <span>Saved</span>
        </Link>
      </div>
    </nav>
  );
}
