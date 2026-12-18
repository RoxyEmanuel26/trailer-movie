import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { RUNTIME_GUIDES, type RuntimeGuideSlug } from '@/lib/runtime-guides';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';

const ITEMS_PER_PAGE = 24;

const ALL_GUIDE_SWITCHER: Array<{ slug: RuntimeGuideSlug; label: string; href: string }> = [
  { slug: 'under-90-minutes', label: 'Under 90 min', href: '/movies/under-90-minutes' },
  { slug: 'under-2-hours', label: 'Under 2 hours', href: '/movies/under-2-hours' },
  { slug: 'over-150-minutes', label: 'Epics (2.5h+)', href: '/movies/over-150-minutes' },
  { slug: 'pg-13', label: 'PG-13', href: '/movies/pg-13' },
  { slug: 'r-rated', label: 'Rated R', href: '/movies/r-rated' },
  { slug: 'family-friendly', label: 'Family (G & PG)', href: '/movies/family-friendly' },
];

function fetchRuntimeGuidePage(slug: RuntimeGuideSlug, page: number) {
  const guide = RUNTIME_GUIDES[slug];
  return MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    minRuntimeMinutes: guide.minRuntimeMinutes,
    maxRuntimeMinutes: guide.maxRuntimeMinutes,
    mpaaRatings: guide.mpaaRatings,
    genreSlug: guide.genreSlug,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  });
}

export async function generateRuntimeGuideMetadata(
  slug: RuntimeGuideSlug,
  rawPage: string | string[] | undefined,
): Promise<Metadata> {
  const guide = RUNTIME_GUIDES[slug];
  const page = parseStrictPage(rawPage);
  if (!page) notFound();
  const { total } = await fetchRuntimeGuidePage(slug, page);
  if (isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();
  return SeoService.generateMetadata('Page', `movies-${guide.slug}`, {
    title: guide.metaTitle,
    description: guide.metaDescription,
    path: pagePath(guide.path, page),
    indexable: total >= 10,
  });
}

export async function renderRuntimeGuidePage(
  slug: RuntimeGuideSlug,
  rawPage: string | string[] | undefined,
) {
  const guide = RUNTIME_GUIDES[slug];
  const page = parseStrictPage(rawPage);
  if (!page) notFound();
  const [{ data, total }, dbLastModified] = await Promise.all([
    fetchRuntimeGuidePage(slug, page),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const highlights = data.slice(0, 5).map((movie) => movie.title);
  const quickAnswer =
    highlights.length > 0
      ? `MovieFlix tracks ${total.toLocaleString('en-US')} qualifying films in the ${guide.title.toLowerCase()} guide (${guide.runtimeLabel}), led by ${highlights.slice(0, 3).join(', ')}.`
      : `Browse ${total.toLocaleString('en-US')} qualifying movies (${guide.runtimeLabel}) with official YouTube trailers and licensed regional streaming guides.`;

  const headerControls = (
    <HorizontalScrollRail ariaLabel="Runtime and age-rating guides" className="w-full" trackClassName="gap-2 pb-1">
      {ALL_GUIDE_SWITCHER.map((item) => {
        const active = item.slug === slug;
        return (
          <Link
            key={item.slug}
            href={item.href}
            prefetch={false}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:min-h-10 sm:text-sm ${
              active
                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                : 'bg-card/60 text-foreground hover:border-primary/45 hover:text-primary'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </HorizontalScrollRail>
  );

  return (
    <CatalogPage
      eyebrow={guide.eyebrow}
      title={guide.title}
      description={guide.description}
      quickAnswer={quickAnswer}
      path={guide.path}
      movies={data}
      totalMovies={total}
      currentPage={page}
      itemsPerPage={ITEMS_PER_PAGE}
      breadcrumbs={[{ name: 'Movies', path: '/movies' }]}
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      headerControls={headerControls}
      facts={[
        { label: 'Scope', value: guide.runtimeLabel },
        { label: 'Ranking', value: 'Audience popularity' },
        { label: 'Filter', value: guide.filterLabel },
      ]}
      relatedHeading="Explore more movie guides"
      relatedLinks={guide.relatedLinks}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, data.length)} ${guide.title}`}
      faqs={guide.buildFaqs(total, highlights)}
    />
  );
}
