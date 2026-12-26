import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';

type PageItem = number | 'ellipsis';

export interface PaginationProps {
  totalItems: number;
  itemsPerPage: number;
  currentPage: number;
  /** Canonical path (e.g. `/movies`, `/genre/action`). Required for zero-JS SSR links. */
  basePath: string;
  /** Allowlisted query parameters preserved across pages (never echoes UTM/fbclid garbage). */
  query?: Record<string, string | undefined>;
  /** Adds rel="nofollow" to deep pagination links (`page > 3`) on secondary facet hubs. */
  nofollowDeepPages?: boolean;
  className?: string;
}

export function Pagination({
  totalItems,
  itemsPerPage,
  currentPage,
  basePath,
  query,
  nofollowDeepPages = false,
  className = '',
}: PaginationProps) {
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  if (totalPages <= 1) return null;

  const allowlistedEntries = Object.entries(query || {}).filter(
    ([, val]) => typeof val === 'string' && val.trim().length > 0,
  ) as Array<[string, string]>;
  const hasFilterQuery = allowlistedEntries.some(([k]) => k !== 'q');

  const createPageUrl = (pageNumber: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of allowlistedEntries) {
      params.set(key, value);
    }
    if (pageNumber > 1) {
      params.set('page', pageNumber.toString());
    }
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const relForPage = (pageNumber: number, baseRel?: 'prev' | 'next'): string | undefined => {
    const tokens: string[] = [];
    if (baseRel) tokens.push(baseRel);
    if (hasFilterQuery || (nofollowDeepPages && pageNumber > 3)) {
      tokens.push('nofollow');
    }
    return tokens.length > 0 ? tokens.join(' ') : undefined;
  };

  // Avoid emitting direct Page-1 jump links to deep OFFSET pages (?page=25..3300);
  // keep compact nearby links (`1, 2, 3`) + Next/Previous to conserve crawl budget.
  const getPageNumbers = (): PageItem[] => {
    if (totalPages <= 4) {
      return Array.from({ length: totalPages }, (_, idx) => idx + 1);
    }
    if (currentPage <= 2) {
      return [1, 2, 3, 'ellipsis'];
    }
    if (currentPage >= totalPages - 1) {
      return [1, 'ellipsis', totalPages - 2, totalPages - 1, totalPages];
    }
    const items: PageItem[] = [1];
    if (currentPage - 1 > 2) items.push('ellipsis');
    items.push(currentPage - 1, currentPage, currentPage + 1);
    if (currentPage + 1 < totalPages) items.push('ellipsis');
    return items;
  };

  const getMobilePageNumbers = () => {
    if (totalPages <= 3) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    const start = Math.min(Math.max(currentPage - 1, 1), totalPages - 2);
    return [start, start + 1, start + 2];
  };

  const previousButton = currentPage <= 1 ? (
    <Button
      variant="ghost"
      disabled
      aria-label="Previous page"
      className="h-11 min-w-11 gap-1.5 rounded-xl px-0 sm:px-3"
    >
      <ChevronLeft className="h-4 w-4" />
      <span className="hidden sm:inline">Previous</span>
    </Button>
  ) : (
    <Button variant="ghost" asChild className="h-11 min-w-11 gap-1.5 rounded-xl px-0 sm:px-3">
      <Link
        href={createPageUrl(Math.max(1, currentPage - 1))}
        rel={relForPage(Math.max(1, currentPage - 1), 'prev')}
        prefetch={false}
        aria-label="Previous page"
      >
        <ChevronLeft className="h-4 w-4" />
        <span className="hidden sm:inline">Previous</span>
      </Link>
    </Button>
  );

  const nextButton = currentPage >= totalPages ? (
    <Button
      variant="ghost"
      disabled
      aria-label="Next page"
      className="h-11 min-w-11 gap-1.5 rounded-xl px-0 sm:px-3"
    >
      <span className="hidden sm:inline">Next</span>
      <ChevronRight className="h-4 w-4" />
    </Button>
  ) : (
    <Button variant="ghost" asChild className="h-11 min-w-11 gap-1.5 rounded-xl px-0 sm:px-3">
      <Link
        href={createPageUrl(Math.min(totalPages, currentPage + 1))}
        rel={relForPage(Math.min(totalPages, currentPage + 1), 'next')}
        prefetch={false}
        aria-label="Next page"
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronRight className="h-4 w-4" />
      </Link>
    </Button>
  );

  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <p className="text-xs font-medium tabular-nums text-muted-foreground sm:text-sm">
        Page <span className="font-semibold text-foreground">{currentPage}</span> of{' '}
        <span className="font-semibold text-foreground">{totalPages}</span>
      </p>

      <div className="inline-flex max-w-full items-center gap-1 rounded-2xl border bg-card/90 p-1.5 shadow-sm">
        {previousButton}

        <div className="flex items-center gap-1 sm:hidden">
          {currentPage > 2 && totalPages > 3 ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-10 rounded-xl tabular-nums"
                asChild
              >
                <Link href={createPageUrl(1)} rel={relForPage(1)} prefetch={false} aria-label="First page">
                  1
                </Link>
              </Button>
              <span className="px-0.5 text-xs text-muted-foreground" aria-hidden="true">
                …
              </span>
            </>
          ) : null}
          {getMobilePageNumbers().map((page) => {
            const isCurrent = page === currentPage;
            return (
              <Button
                key={`mobile-page-${page}`}
                variant={isCurrent ? 'default' : 'ghost'}
                size="icon"
                className="h-11 w-11 rounded-xl tabular-nums"
                asChild
              >
                <Link
                  href={createPageUrl(page)}
                  rel={relForPage(page)}
                  prefetch={false}
                  aria-label={`Page ${page}`}
                  aria-current={isCurrent ? 'page' : undefined}
                >
                  {page}
                </Link>
              </Button>
            );
          })}
        </div>

        <div className="hidden items-center gap-1 sm:flex">
          {getPageNumbers().map((page, index) => {
            if (page === 'ellipsis') {
              return (
                <span
                  key={`ellipsis-${index}`}
                  className="flex h-11 w-8 items-center justify-center text-muted-foreground"
                  aria-hidden="true"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </span>
              );
            }

            const isCurrent = page === currentPage;
            return (
              <Button
                key={`page-${page}`}
                variant={isCurrent ? 'default' : 'ghost'}
                size="icon"
                className="h-11 w-11 rounded-xl tabular-nums"
                asChild
              >
                <Link
                  href={createPageUrl(page)}
                  rel={relForPage(page)}
                  prefetch={false}
                  aria-label={`Page ${page}`}
                  aria-current={isCurrent ? 'page' : undefined}
                >
                  {page}
                </Link>
              </Button>
            );
          })}
        </div>

        {nextButton}
      </div>
    </nav>
  );
}
