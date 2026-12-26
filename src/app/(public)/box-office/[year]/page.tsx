import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DollarSign, TrendingUp, Trophy } from 'lucide-react';
import { MovieCard } from '@/components/public/MovieCard';
import { HorizontalScrollRail } from '@/components/public/HorizontalScrollRail';
import { AdSlot } from '@/components/monetization/AdSlot';
import { JsonLd } from '@/components/seo/JsonLd';
import { SeoService } from '@/lib/services/SeoService';
import { formatUsdShort, getAnnualBoxOfficeReport } from '@/lib/services/AnnualHubService';
import { listAnnualHubYears, parseAnnualHubYear } from '@/lib/tier1-hubs';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { buildFaqJsonLd } from '@/lib/movie-aeo';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { moviePath } from '@/lib/public-routes';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';

interface PageProps {
  params: Promise<{ year: string }>;
}

export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { year: rawYear } = await params;
  const year = parseAnnualHubYear(rawYear);
  if (!year) notFound();

  const report = await getAnnualBoxOfficeReport(year);
  if (report.movies.length < 3) notFound();

  const topTitle = report.topMovie?.title || '';
  const desc = topTitle
    ? `${year} worldwide box office chart: ${topTitle} leads ${report.totalTrackedMovies.toLocaleString('en-US')} tracked releases (${formatUsdShort(report.combinedGrossUsd)} gross) with budgets, ROI & trailers.`
    : `Explore the highest-grossing movies of ${year} ranked by worldwide theatrical box office revenue with budgets, ROI multiples, and official YouTube trailers.`;

  return SeoService.generateMetadata('BoxOfficeYear', String(year), {
    title: `${year} Worldwide Box Office: Top Grossing`,
    description: desc,
    path: `/box-office/${year}`,
    indexable: report.movies.length >= 5,
  });
}

export default async function AnnualBoxOfficePage({ params }: PageProps) {
  const { year: rawYear } = await params;
  const year = parseAnnualHubYear(rawYear);
  if (!year) notFound();

  const report = await getAnnualBoxOfficeReport(year);
  if (report.movies.length < 3) notFound();

  const canonicalPath = `/box-office/${year}`;
  const canonicalUrl = absoluteUrl(canonicalPath);
  const allYears = listAnnualHubYears();
  const top3 = report.movies.slice(0, 3).map((m) => m.title).join(', ');
  const quickAnswer = `Across ${report.totalTrackedMovies.toLocaleString('en-US')} tracked ${year} theatrical releases with reported revenue, combined worldwide box office reaches ${formatUsdShort(report.combinedGrossUsd)}, led by ${top3}${report.topMovie ? ` (#1 at ${formatUsdShort(report.topMovie.revenueUsd)})` : ''}.`;

  const faqs = [
    {
      question: `What is the highest-grossing movie of ${year} worldwide?`,
      answer: report.topMovie
        ? `${report.topMovie.title} leads the ${year} worldwide box office chart on MovieFlix with ${formatUsdShort(report.topMovie.revenueUsd)} in reported global theatrical gross.`
        : `This chart ranks ${year} releases by reported worldwide theatrical box office revenue.`,
    },
    ...(report.highestRoiMovie && report.highestRoiMovie.roiMultiple
      ? [
          {
            question: `Which ${year} movie achieved the highest box office return on budget (ROI)?`,
            answer: `Among top ${year} releases with reported production budgets, ${report.highestRoiMovie.title} achieved a ${report.highestRoiMovie.roiMultiple}x gross-to-budget multiple (${formatUsdShort(report.highestRoiMovie.revenueUsd)} gross on a ${formatUsdShort(report.highestRoiMovie.budgetUsd || 0)} budget).`,
          },
        ]
      : []),
    {
      question: `Are ${year} box office totals adjusted for inflation?`,
      answer: `Figures reflect nominal worldwide theatrical revenue in USD reported for ${year} releases without inflation adjustment, consistent with international box office charts.`,
    },
  ];

  const faqNode = buildFaqJsonLd(canonicalUrl, faqs);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `${year} Worldwide Box Office Leaders`,
        description: quickAnswer,
        inLanguage: 'en',
        dateModified: report.updatedAt,
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
        mainEntity: { '@id': `${canonicalUrl}#box-office` },
        speakable: buildSpeakableJsonLd(),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Box Office', item: absoluteUrl('/popular/highest-grossing') },
          { '@type': 'ListItem', position: 3, name: String(year), item: canonicalUrl },
        ],
      },
      {
        '@type': 'ItemList',
        '@id': `${canonicalUrl}#box-office`,
        name: `Top Grossing Movies of ${year}`,
        itemListOrder: 'https://schema.org/ItemListOrderDescending',
        numberOfItems: report.movies.length,
        itemListElement: report.movies.map((movie, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Movie',
            name: movie.title,
            url: absoluteUrl(moviePath(movie.slug)),
            ...(movie.releaseDate ? { datePublished: movie.releaseDate.toISOString().slice(0, 10) } : {}),
            ...(movie.posterUrl ? { image: getTmdbImageUrl(movie.posterUrl, 780) } : {}),
          },
        })),
      },
      ...(faqNode ? [faqNode] : []),
    ],
  };

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
        <Link href="/" className="hover:text-primary">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href="/popular/highest-grossing" prefetch={false} className="hover:text-primary">Box Office</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">{year}</span>
      </nav>

      <header className="mb-8 max-w-4xl">
        <p className="eyebrow mb-2.5 flex items-center gap-1.5">
          <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Worldwide Theatrical Revenue · {year}</span>
        </p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.03] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          {year} Worldwide Box Office Leaders
        </h1>
        <p data-speakable="summary" className="mt-4 rounded-xl border bg-card/60 px-4 py-3 text-sm leading-6 text-foreground/90 sm:text-base">
          {quickAnswer}
        </p>

        <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              <DollarSign className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Combined Tracked Gross
            </dt>
            <dd className="mt-1.5 text-2xl font-bold tabular-nums">{formatUsdShort(report.combinedGrossUsd)}</dd>
          </div>
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              #1 Worldwide Hit
            </dt>
            <dd className="mt-1.5 truncate text-lg font-bold">
              {report.topMovie ? `${report.topMovie.title} (${formatUsdShort(report.topMovie.revenueUsd)})` : '—'}
            </dd>
          </div>
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              <TrendingUp className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Highest Gross / Budget ROI
            </dt>
            <dd className="mt-1.5 truncate text-lg font-bold">
              {report.highestRoiMovie && report.highestRoiMovie.roiMultiple
                ? `${report.highestRoiMovie.title} (${report.highestRoiMovie.roiMultiple}x)`
                : '—'}
            </dd>
          </div>
        </dl>
      </header>

      <div className="mb-8">
        <HorizontalScrollRail ariaLabel="Switch box office year" trackClassName="gap-1.5 pb-1">
          {allYears.map((y) => (
            <Link
              key={y}
              href={`/box-office/${y}`}
              prefetch={false}
              aria-current={y === year ? 'page' : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                y === year
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card/70 text-foreground hover:border-primary/45 hover:text-primary'
              }`}
            >
              {y}
            </Link>
          ))}
        </HorizontalScrollRail>
      </div>

      <section aria-labelledby="box-office-cards-heading" className="mb-12">
        <h2 id="box-office-cards-heading" className="sr-only">Top {report.movies.length} Grossing Movies of {year}</h2>
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-6 lg:gap-y-8">
          {report.movies.map((movie, idx) => (
            <MovieCard
              key={movie.id}
              movie={movie}
              priority={idx === 0}
              headingLevel="h3"
              badge={`#${idx + 1} · ${formatUsdShort(movie.revenueUsd)}`}
            />
          ))}
        </div>
      </section>

      <AdSlot slot="catalog_mid" />

      <section aria-labelledby="box-office-table-heading" className="mt-10 overflow-hidden rounded-2xl border bg-card/55">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
          <h2 id="box-office-table-heading" className="text-lg font-semibold tracking-tight">
            Top {report.movies.length} Worldwide Box Office Chart ({year})
          </h2>
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            <Link href={`/best-movies/${year}`} prefetch={false} className="text-primary hover:underline">
              Top Rated {year} →
            </Link>
            <Link href={`/year/${year}`} prefetch={false} className="text-primary hover:underline">
              All {year} Movies →
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">
              Top {report.movies.length} highest-grossing movies of {year} with worldwide revenue, budget, ROI multiple, age rating, and audience score
            </caption>
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">#</th>
                <th scope="col" className="px-4 py-3 font-semibold">Movie</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Worldwide Gross</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Budget</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">ROI</th>
                <th scope="col" className="px-4 py-3 font-semibold">Age Rating</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {report.movies.map((movie, idx) => (
                <tr key={`bo-row-${movie.id}`} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{idx + 1}</td>
                  <td className="px-4 py-3 font-medium">
                    <Link href={moviePath(movie.slug)} prefetch={false} className="text-foreground hover:text-primary hover:underline">
                      {movie.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatUsdShort(movie.revenueUsd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                    {movie.budgetUsd ? formatUsdShort(movie.budgetUsd) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                    {movie.roiMultiple ? `${movie.roiMultiple}x` : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{movie.mpaaRating || 'NR'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {movie.voteAverage && movie.voteAverage > 0 ? `${movie.voteAverage.toFixed(1)}/10` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
