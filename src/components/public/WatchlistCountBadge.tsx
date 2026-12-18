'use client';

import * as React from 'react';
import { readLocalWatchlist, WATCHLIST_EVENT_NAME } from '@/lib/watchlist';
import { cn } from '@/lib/utils';

export function WatchlistCountBadge({ className }: { className?: string }) {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    const sync = () => setCount(readLocalWatchlist().length);
    sync();
    window.addEventListener(WATCHLIST_EVENT_NAME, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(WATCHLIST_EVENT_NAME, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (count <= 0) return null;

  return (
    <span
      aria-label={`${count} saved movies`}
      className={cn(
        'pointer-events-none absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none tabular-nums text-primary-foreground shadow-sm ring-2 ring-background',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
