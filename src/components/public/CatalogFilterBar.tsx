import Link from 'next/link';
import { HorizontalScrollRail } from './HorizontalScrollRail';

export interface CatalogFilterPill {
  href: string;
  label: string;
  active?: boolean;
  count?: number;
  nofollow?: boolean;
}

export interface CatalogFilterRow {
  label: string;
  ariaLabel: string;
  items: CatalogFilterPill[];
}

interface CatalogFilterBarProps {
  rows: CatalogFilterRow[];
}

export function CatalogFilterBar({ rows }: CatalogFilterBarProps) {
  const nonEmptyRows = rows.filter((row) => row.items.length > 0);
  if (nonEmptyRows.length === 0) return null;

  return (
    <div className="space-y-3 rounded-2xl border border-border/75 bg-card/45 p-3 sm:p-4">
      {nonEmptyRows.map((row) => (
        <div
          key={row.label}
          className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3"
        >
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground sm:min-w-[5.75rem]">
            {row.label}
          </span>
          <HorizontalScrollRail
            tone="surface"
            ariaLabel={row.ariaLabel}
            wheelToHorizontal
            className="min-w-0 flex-1"
            trackClassName="gap-1.5 py-0.5"
          >
            {row.items.map((item) => (
              <Link
                key={`${row.label}:${item.href}`}
                href={item.href}
                prefetch={false}
                rel={item.nofollow ? 'nofollow' : undefined}
                aria-current={item.active ? 'page' : undefined}
                className={
                  item.active
                    ? 'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-primary bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm sm:text-sm'
                    : 'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border/80 bg-background/85 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:text-primary sm:text-sm'
                }
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' ? (
                  <span
                    className={
                      item.active
                        ? 'text-[11px] tabular-nums text-primary-foreground/80'
                        : 'text-[11px] tabular-nums text-muted-foreground'
                    }
                  >
                    {item.count.toLocaleString('en-US')}
                  </span>
                ) : null}
              </Link>
            ))}
          </HorizontalScrollRail>
        </div>
      ))}
    </div>
  );
}
