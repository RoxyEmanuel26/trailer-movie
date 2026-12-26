import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Flame, Star } from 'lucide-react';
import { CatalogPage } from '@/components/public/CatalogPage';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import {
  buildDecadeFaqs,
  DECADE_CATALOG,
  getDecadeCatalogItem,
  getDecadeYears,
} from '@/lib/decade-catalog';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import type { RelatedGuideLink } from '@/lib/programmatic-guides';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[]; sort?: string | string[] }>;
}

export const revalidate = 3600;
const ITEMS_PER_PAGE = 24;

type DecadeSort = 'popular' | 'top-rated';

function parseDecadeSort(raw: string | string[] | undefined): DecadeSort {
  const val = (Array.isArray(raw) ? raw[0] : raw || '').trim().toLowerCase();
  return val === 'top-rated' ? 'top-rated' : 'popular';
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getDecadeCatalogItem(slug);
  if (!item) notFound();

  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const sort = parseDecadeSort(query.sort);

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    releaseYearFrom: item.startYear,
    releaseYearTo: item.endYear,
    ...(sort === 'top-rated'
      ? {
          minimumVotes: 50,
          orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }],
        }
      : {
          orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
        }),
  });
  if (total === 0 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const titleBase =
    sort === 'top-rated'
      ? `Top Rated ${item.label} (${item.startYear}–${item.endYear})`
      : `Best ${item.label} (${item.startYear}–${item.endYear})`;

  return SeoService.generateMetadata('Decade', slug, {
    title: titleBase,
    description: item.description,
    path: pagePath(`/decade/${item.slug}`, page),
    indexable: sort === 'popular' && total >= 3,
  });
}

export default async function DecadePage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getDecadeCatalogItem(slug);
  if (!item) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const sort = parseDecadeSort(query.sort);

  const [{ data: movies, total }, stats, yearStats] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      releaseYearFrom: item.startYear,
      releaseYearTo: item.endYear,
      ...(sort === 'top-rated'
        ? {
            minimumVotes: 50,
            orderBy: [{ voteAverage: 'desc' }, { voteCount: 'desc' }, { id: 'asc' }],
          }
        : {
            orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
          }),
    }),
    MovieService.getCatalogStats({
      releaseYearFrom: item.startYear,
      releaseYearTo: item.endYear,
      ...(sort === 'top-rated' ? { minimumVotes: 50 } : {}),
    }),
    MovieService.listPublishedReleaseYearStats().catch(() => []),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const populatedYears = new Set(yearStats.filter((r) => Number(r.count) >= 3).map((r) => r.year));
  const decadeCountMap = new Map<number, number>();
  for (const row of yearStats) {
    const d = Math.floor(row.year / 10) * 10;
    decadeCountMap.set(d, (decadeCountMap.get(d) || 0) + Number(row.count));
  }
  const decadeYears = getDecadeYears(item).filter(
    (y) => populatedYears.size === 0 || populatedYears.has(y),
  );
  const relatedLinks: RelatedGuideLink[] = [
    ...DECADE_CATALOG.filter(
      (other) => other.slug !== item.slug && (decadeCountMap.get(other.startYear) || 0) >= 3,
    )
      .slice(0, 4)
      .map((other) => ({
        href: `/decade/${other.slug}`,
        label: `Best ${other.label}`,
      })),
    {
      href: '/popular/trending',
      label: 'Trending Movies Today',
    },
    {
      href: '/popular/top-rated',
      label: 'Top Rated Movies',
    },
    {
      href: '/years',
      label: 'All Release Years',
    },
  ];

  const headerControls = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" role="navigation" aria-label="Decade ranking sort">
        <Link
          href={`/decade/${item.slug}`}
          prefetch={false}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
            sort === 'popular'
              ? 'border-primary bg-primary text-primary-foreground shadow-sm'
              : 'bg-card/60 text-foreground hover:border-primary/45 hover:text-primary'
          }`}
        >
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>Most Popular</span>
        </Link>
        <Link
          href={`/decade/${item.slug}?sort=top-rated`}
          rel="nofollow"
          prefetch={false}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
            sort === 'top-rated'
              ? 'border-primary bg-primary text-primary-foreground shadow-sm'
              : 'bg-card/60 text-foreground hover:border-primary/45 hover:text-primary'
          }`}
        >
          <Star className="h-4 w-4" aria-hidden="true" />
          <span>Top Rated (50+ Votes)</span>
        </Link>
      </div>

      {decadeYears.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label={`Browse ${item.shortLabel} by year`}>
          <span className="mr-1 text-xs font-medium text-muted-foreground">Jump to year:</span>
          {decadeYears.map((y) => (
            <Link
              key={y}
              href={`/year/${y}`}
              prefetch={false}
              className="rounded-lg border bg-card/50 px-2.5 py-1 text-xs font-medium tabular-nums text-foreground transition hover:border-primary/45 hover:text-primary"
            >
              {y}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );

  const insightFacts = catalogInsightFacts(
    stats,
    movies.slice(0, 3).map((m) => m.title),
  );

  const latestDecadeUpdated = yearStats
    .filter((row) => row.year >= item.startYear && row.year <= item.endYear && row.updatedAt)
    .reduce<Date | null>(
      (latest, row) => (!latest || row.updatedAt > latest ? row.updatedAt : latest),
      null,
    );

  const topTitles = movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `MovieFlix tracks ${total.toLocaleString('en-US')} ${item.label.toLowerCase()} (${item.startYear}–${item.endYear})${topTitles ? `, led by ${topTitles}` : ''}. Compare audience scores, runtimes, age ratings, official trailers, and licensed streaming options below.`;

  return (
    <CatalogPage
      eyebrow={`Cinema era · ${item.startYear}–${item.endYear}`}
      title={sort === 'top-rated' ? `Top rated ${item.label}` : `Best ${item.label}`}
      description={item.editorialIntro}
      quickAnswer={quickAnswer}
      path={`/decade/${item.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      paginationQuery={sort !== 'popular' ? { sort } : undefined}
      breadcrumbs={[{ name: 'Years & Decades', path: '/years' }]}
      dateModified={latestDecadeUpdated ? latestDecadeUpdated.toISOString() : null}
      itemListOrder="descending"
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} ${item.label} at a Glance`}
      headerControls={headerControls}
      facts={[
        { label: 'Era span', value: `${item.startYear}–${item.endYear}` },
        ...(sort === 'top-rated' ? [{ label: 'Eligibility', value: '50+ audience votes' }] : []),
        ...insightFacts,
      ]}
      relatedHeading="Explore more decades & rankings"
      relatedLinks={relatedLinks}
      faqs={buildDecadeFaqs(
        item,
        total,
        movies.map((m) => m.title),
      )}
    />
  );
}
