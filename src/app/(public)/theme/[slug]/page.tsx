import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import {
  buildThemeFaqs,
  getThemeBySlug,
  getThemeCrossLinks,
  THEME_CATALOG,
  THEME_CATEGORY_LABELS,
} from '@/lib/theme-catalog';
import { MIN_INDEXABLE_GUIDE_MOVIES } from '@/lib/programmatic-guides';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;
const ITEMS_PER_PAGE = 24;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const theme = getThemeBySlug(slug);
  if (!theme) notFound();

  const page = parseStrictPage(query.page);
  if (!page) notFound();

  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: ITEMS_PER_PAGE,
    keywordTmdbIds: theme.keywordTmdbIds,
    orderBy: [{ popularity: 'desc' }, { voteAverage: 'desc' }, { id: 'asc' }],
  });
  if (total === 0 || isPageOutOfRange(page, total, ITEMS_PER_PAGE)) notFound();

  const year = new Date().getUTCFullYear();
  const datedTitle = `${theme.title} (${year})`;
  const metaTitle =
    datedTitle.length <= 48
      ? datedTitle
      : theme.title.length <= 37
        ? `${theme.title} & Trailers`
        : theme.title;

  return SeoService.generateMetadata('ThemeCatalog', theme.slug, {
    title: metaTitle,
    description: theme.description,
    path: pagePath(`/theme/${theme.slug}`, page),
    indexable: total >= MIN_INDEXABLE_GUIDE_MOVIES,
  });
}

export default async function ThemeDetailPage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const theme = getThemeBySlug(slug);
  if (!theme) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();

  const [{ data: movies, total }, stats, themeCounts, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage: ITEMS_PER_PAGE,
      keywordTmdbIds: theme.keywordTmdbIds,
      orderBy: [{ popularity: 'desc' }, { voteAverage: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({ keywordTmdbIds: theme.keywordTmdbIds }),
    MovieService.countThemeGroups(THEME_CATALOG),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, ITEMS_PER_PAGE)) notFound();

  const highlights = stats.highlights.length
    ? stats.highlights.map((h) => h.title)
    : movies.slice(0, 4).map((m) => m.title);

  const peerThemes = THEME_CATALOG.filter(
    (t) =>
      t.slug !== theme.slug &&
      t.category === theme.category &&
      (themeCounts.get(t.slug) || 0) >= MIN_INDEXABLE_GUIDE_MOVIES,
  )
    .slice(0, 8)
    .map((t) => ({
      href: `/theme/${t.slug}`,
      label: t.label,
      count: themeCounts.get(t.slug) || 0,
    }));

  const dynamicDescription = `${theme.description} Explore ${total.toLocaleString('en-US')} ${theme.label.toLowerCase()}${highlights.length > 0 ? `, led by ${highlights.slice(0, 3).join(', ')}` : ''}.`;
  const quickAnswer = `MovieFlix curates ${total.toLocaleString('en-US')} verified ${theme.label.toLowerCase()}${highlights.length > 0 ? `, led by ${highlights.slice(0, 3).join(', ')}` : ''}. Open any film to preview its official YouTube trailer, check runtime and age rating, and compare licensed streaming platforms.`;

  return (
    <CatalogPage
      eyebrow={THEME_CATEGORY_LABELS[theme.category]}
      title={theme.title}
      description={dynamicDescription}
      quickAnswer={quickAnswer}
      path={`/theme/${theme.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      itemsPerPage={ITEMS_PER_PAGE}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      breadcrumbs={[{ name: 'Movie Themes', path: '/themes' }]}
      facts={[
        { label: 'Theme', value: theme.label },
        { label: 'Ranking', value: 'Global popularity' },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} ${theme.label}`}
      relatedHeading="Explore related themes, genres & streaming guides"
      relatedLinks={[
        { href: '/themes', label: 'All movie themes' },
        ...peerThemes,
        ...getThemeCrossLinks(theme),
        { href: '/studios', label: 'Browse by film studio' },
        { href: '/tonight', label: 'Movie Night Picker' },
      ]}
      faqs={buildThemeFaqs({ theme, total, highlights })}
    />
  );
}
