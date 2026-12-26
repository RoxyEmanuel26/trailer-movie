import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/public/CatalogPage';
import { GenreService } from '@/lib/services/GenreService';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { getOriginCatalogItem } from '@/lib/public-catalog';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { catalogInsightFacts } from '@/lib/catalog-insights';
import { getOriginAdjective, getRelatedGuidesForOrigin } from '@/lib/programmatic-guides';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;

const ORIGIN_REGIONAL_BRIDGES: Record<string, Array<{ href: string; label: string }>> = {
  'united-states-english': [
    { href: '/streaming/netflix/in/us', label: 'Netflix US' },
    { href: '/streaming/prime-video/in/us', label: 'Prime Video US' },
    { href: '/streaming/disney-plus/in/us', label: 'Disney+ US' },
    { href: '/streaming/max/in/us', label: 'Max US' },
    { href: '/studio/a24', label: 'A24 Studio' },
    { href: '/studio/pixar', label: 'Pixar Studio' },
  ],
  'united-kingdom': [
    { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
    { href: '/streaming/prime-video/in/uk', label: 'Prime Video UK' },
    { href: '/streaming/bbc-iplayer', label: 'BBC iPlayer (UK)' },
    { href: '/streaming/itvx', label: 'ITVX (UK)' },
    { href: '/studio/bbc-film', label: 'BBC Film' },
    { href: '/studio/film4', label: 'Film4 Productions' },
    { href: '/studio/working-title', label: 'Working Title' },
  ],
  canada: [
    { href: '/streaming/netflix/in/canada', label: 'Netflix Canada' },
    { href: '/streaming/prime-video/in/canada', label: 'Prime Video Canada' },
    { href: '/streaming/crave', label: 'Crave Canada' },
  ],
  australia: [
    { href: '/streaming/netflix/in/australia', label: 'Netflix Australia' },
    { href: '/streaming/stan', label: 'Stan Australia' },
    { href: '/streaming/sbs-on-demand', label: 'SBS On Demand' },
  ],
  'japan-japanese': [
    { href: '/streaming/netflix/in/japan', label: 'Netflix Japan' },
    { href: '/streaming/u-next', label: 'U-NEXT Japan' },
    { href: '/studio/studio-ghibli', label: 'Studio Ghibli' },
    { href: '/studio/toho', label: 'TOHO' },
    { href: '/studio/mappa', label: 'MAPPA' },
  ],
  'south-korea-korean': [
    { href: '/streaming/netflix/in/south-korea', label: 'Netflix South Korea' },
    { href: '/streaming/watcha', label: 'Watcha Korea' },
    { href: '/streaming/tving', label: 'TVING Korea' },
    { href: '/studio/cj-enm', label: 'CJ ENM' },
  ],
  'france-french': [
    { href: '/streaming/netflix/in/france', label: 'Netflix France' },
    { href: '/streaming/canal-plus', label: 'CANAL+ France' },
    { href: '/studio/studiocanal', label: 'StudioCanal' },
  ],
  'germany-german': [
    { href: '/streaming/netflix/in/germany', label: 'Netflix Germany' },
    { href: '/streaming/prime-video/in/germany', label: 'Prime Video Germany' },
    { href: '/streaming/sky', label: 'Sky & NOW' },
  ],
  'spain-spanish': [
    { href: '/streaming/netflix/in/spain', label: 'Netflix Spain' },
    { href: '/streaming/filmin', label: 'Filmin Spain' },
    { href: '/streaming/movistar-plus', label: 'Movistar Plus+' },
  ],
  'italy-italian': [
    { href: '/streaming/netflix/in/italy', label: 'Netflix Italy' },
    { href: '/streaming/sky', label: 'Sky & NOW' },
    { href: '/streaming/mubi', label: 'MUBI Arthouse' },
  ],
  nordic: [
    { href: '/streaming/viaplay', label: 'Viaplay Nordic' },
    { href: '/streaming/netflix/in/sweden', label: 'Netflix Sweden' },
    { href: '/streaming/mubi', label: 'MUBI Nordic Picks' },
  ],
};

function buildOriginMetaTitle(adjective: string, year: number): string {
  const full = `Best ${adjective} Movies (${year}) & Trailers`;
  if (full.length <= 48) return full;
  const dated = `Best ${adjective} Movies (${year})`;
  if (dated.length <= 48) return dated;
  return `Best ${adjective} Movies`;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getOriginCatalogItem(slug);
  if (!item) notFound();
  const page = parseStrictPage(query.page);
  if (!page) notFound();
  const { total } = await MovieService.getPublicCatalogPage({
    page,
    itemsPerPage: 24,
    countryCodes: item.countryCodes,
    languageCodes: item.languageCodes,
    orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
  });
  if (total === 0 || isPageOutOfRange(page, total, 24)) notFound();
  const adjective = getOriginAdjective(item);
  const year = new Date().getUTCFullYear();
  const description = `Browse ${total.toLocaleString('en-US')} ${adjective} movies (${year}) with official YouTube trailers, cast credits, audience scores & licensed streaming guides.`;
  return SeoService.generateMetadata('OriginCatalog', slug, {
    title: buildOriginMetaTitle(adjective, year),
    description,
    path: pagePath(`/origin/${item.slug}`, page),
    indexable: total >= 3,
  });
}

export default async function OriginPage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const item = getOriginCatalogItem(slug);
  if (!item) notFound();

  const currentPage = parseStrictPage(query.page);
  if (!currentPage) notFound();
  const itemsPerPage = 24;
  const [{ data: movies, total }, stats, genres, facetGuides, dbLastModified] = await Promise.all([
    MovieService.getPublicCatalogPage({
      page: currentPage,
      itemsPerPage,
      countryCodes: item.countryCodes,
      languageCodes: item.languageCodes,
      orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
    }),
    MovieService.getCatalogStats({
      countryCodes: item.countryCodes,
      languageCodes: item.languageCodes,
    }),
    GenreService.listGenres(),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    SeoRepository.getHomepageLastModified().catch(() => null),
  ]);
  if (total === 0 || isPageOutOfRange(currentPage, total, itemsPerPage)) notFound();
  const adjective = getOriginAdjective(item);
  const year = new Date().getUTCFullYear();
  const description = `Explore ${total.toLocaleString('en-US')} ${adjective} films connected to ${item.label} through production country or spoken language, complete with official YouTube trailers and licensed streaming guides.`;
  const genreLinks = facetGuides
    ? getRelatedGuidesForOrigin(item, facetGuides, new Map(genres.map((g) => [g.slug, g])))
    : [];
  const regionalBridges = ORIGIN_REGIONAL_BRIDGES[item.slug] || [];
  const relatedLinks = [...regionalBridges, ...genreLinks];

  const highlights = (stats.highlights.length > 0 ? stats.highlights : movies.slice(0, 4))
    .map((m) => m.title)
    .slice(0, 4)
    .join(', ');
  const quickAnswer = `MovieFlix tracks ${total.toLocaleString('en-US')} ${adjective} movies (${year})${highlights ? `, led by ${highlights}` : ''}. Every film page pairs an official YouTube trailer with cast credits, age ratings, and licensed regional streaming options.`;
  const originFaqs = [
    {
      question: `How many ${adjective} movies are listed on MovieFlix?`,
      answer: `MovieFlix currently indexes ${total.toLocaleString('en-US')} films connected to ${item.label} through production country or spoken dialogue.`,
    },
    ...(highlights
      ? [
          {
            question: `What are the most popular ${adjective} movies right now?`,
            answer: `Popular ${adjective} titles in our catalog include ${highlights}. Open any movie page to preview its official YouTube trailer, read the synopsis, and compare regional licensed streaming options.`,
          },
        ]
      : []),
    {
      question: `How does MovieFlix classify ${item.label} cinema?`,
      answer: `MovieFlix includes films produced in or featuring spoken dialogue from ${item.label}, allowing international co-productions to be discovered easily across both country and language hubs.`,
    },
  ];

  return (
    <CatalogPage
      eyebrow="Country and language"
      title={`Best ${adjective} movies`}
      description={description}
      quickAnswer={quickAnswer}
      path={`/origin/${item.slug}`}
      movies={movies}
      totalMovies={total}
      currentPage={currentPage}
      nofollowDeepPages
      dateModified={dbLastModified ? dbLastModified.toISOString() : null}
      breadcrumbs={[{ name: 'Countries', path: '/countries' }]}
      facts={[
        { label: 'Matching rule', value: 'Production country or spoken language' },
        ...catalogInsightFacts(stats),
      ]}
      showSummaryTable
      summaryTableTitle={`Top ${Math.min(10, movies.length)} ${adjective} Movies`}
      relatedHeading={`Explore ${adjective} streaming, studios & genres`}
      relatedLinks={relatedLinks}
      faqs={originFaqs}
    />
  );
}
