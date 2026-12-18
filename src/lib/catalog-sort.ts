import type { CatalogFilterPill } from '@/components/public/CatalogFilterBar';

export type CatalogSortKey = 'popular' | 'top-rated' | 'newest';

export function parseCatalogSort(
  raw: string | string[] | undefined,
  defaultSort: CatalogSortKey = 'popular',
): CatalogSortKey {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const clean = (value || '').trim().toLowerCase();
  if (clean === 'popular' || clean === 'top-rated' || clean === 'newest') {
    return clean;
  }
  return defaultSort;
}

export function getCatalogSortOrderBy(sort: CatalogSortKey) {
  if (sort === 'top-rated') {
    return [
      { voteAverage: { sort: 'desc' as const, nulls: 'last' as const } },
      { voteCount: { sort: 'desc' as const, nulls: 'last' as const } },
      { id: 'asc' as const },
    ];
  }
  if (sort === 'newest') {
    return [
      { releaseDate: { sort: 'desc' as const, nulls: 'last' as const } },
      { popularity: 'desc' as const },
      { createdAt: 'desc' as const },
      { id: 'asc' as const },
    ];
  }
  return [
    { popularity: 'desc' as const },
    { releaseDate: 'desc' as const },
    { id: 'asc' as const },
  ];
}

export function buildCatalogSortPills(
  basePath: string,
  activeSort: CatalogSortKey,
  defaultSort: CatalogSortKey = 'popular',
): CatalogFilterPill[] {
  const options: Array<{ key: CatalogSortKey; label: string }> = [
    { key: 'popular', label: 'Popular' },
    { key: 'top-rated', label: 'Top Rated' },
    { key: 'newest', label: 'Newest' },
  ];

  return options.map((opt) => {
    const isDefault = opt.key === defaultSort;
    return {
      href: isDefault ? basePath : `${basePath}?sort=${opt.key}`,
      label: opt.label,
      active: activeSort === opt.key,
      nofollow: !isDefault,
    };
  });
}
