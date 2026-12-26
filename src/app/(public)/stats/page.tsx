import type { Metadata } from 'next';
import Link from 'next/link';
import { BarChart3, Globe2, Clock, Film, Calendar, ArrowUpRight, Database } from 'lucide-react';
import { StatsReportService } from '@/lib/services/StatsReportService';
import { SeoService } from '@/lib/services/SeoService';
import { JsonLd } from '@/components/seo/JsonLd';
import { StatsCitationBox } from '@/components/public/StatsCitationBox';
import { absoluteUrl, organizationSchemaId, websiteSchemaId } from '@/lib/site-config';
import { buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { buildFaqJsonLd, type MovieFaqItem } from '@/lib/movie-aeo';
import { streamingTerritoryPath } from '@/lib/tier1-geo';
import { formatUpcomingMonthName, upcomingMonthPath } from '@/lib/upcoming-guides';
import { moviePath } from '@/lib/public-routes';

export const dynamic = 'force-dynamic';

function formatUsdCompact(amount: number): string {
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${Math.round(amount / 1_000_000).toLocaleString('en-US')}M`;
  return `$${amount.toLocaleString('en-US')}`;
}

export async function generateMetadata(): Promise<Metadata> {
  const year = new Date().getUTCFullYear();
  return SeoService.generateMetadata('Page', 'stats', {
    title: `Global Streaming & Cinema Statistics (${year})`,
    description: `Live ${year} cinema data: compare Netflix, Prime Video & Disney+ across 8 Tier-1 markets, runtime trends since 1950 & box office leaders.`,
    path: '/stats',
  });
}

export default async function GlobalCinemaStatsPage() {
  const report = await StatsReportService.getGlobalCinemaStatsReport();
  const year = new Date().getUTCFullYear();
  const canonical = absoluteUrl('/stats');
  const updatedLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(report.generatedAt));

  const runtime2020s = report.decadeRuntimes.find((d) => d.decadeSlug === '2020s');
  const runtime1980s = report.decadeRuntimes.find((d) => d.decadeSlug === '1980s');
  const runtimeDeltaText =
    runtime2020s && runtime1980s
      ? `Feature films in the 2020s average ${runtime2020s.avgRuntimeMinutes.toFixed(1)} minutes compared with ${runtime1980s.avgRuntimeMinutes.toFixed(1)} minutes in the 1980s.`
      : 'Average feature runtime is calculated across verified films running 60 to 300 minutes by release decade.';

  const usRow = report.territoryMatrix.find((r) => r.countryCode === 'US');
  const ukRow = report.territoryMatrix.find((r) => r.countryCode === 'GB');

  const faqs: MovieFaqItem[] = [
    {
      question: `How large are licensed movie streaming catalogs across major countries in ${year}?`,
      answer:
        usRow && ukRow
          ? `Across tracked MovieFlix titles, Netflix lists ${usRow.netflix.toLocaleString('en-US')} films in the United States and ${ukRow.netflix.toLocaleString('en-US')} films in the United Kingdom, while Amazon Prime Video tracks ${usRow.primeVideo.toLocaleString('en-US')} US titles and ${ukRow.primeVideo.toLocaleString('en-US')} UK titles.`
          : 'Streaming catalog sizes vary substantially by territory due to regional distribution agreements across North America, Europe, Oceania, and Asia.',
    },
    {
      question: 'Are movies actually getting longer over time?',
      answer: `${runtimeDeltaText} MovieFlix computes decade averages directly from verified feature-length films (60 to 300 minutes) in our catalog so short films do not skew the trend.`,
    },
    {
      question: 'How often is this cinema and streaming statistics dataset refreshed?',
      answer: `All tables on this page compute live aggregates from MovieFlix's ${report.totalCatalogMovies.toLocaleString('en-US')}-film catalog (with TMDB metadata and JustWatch regional streaming attribution) and refresh automatically every 6 hours.`,
    },
  ];

  const faqSchema = buildFaqJsonLd(canonical, faqs);

  const datasetApiUrl = absoluteUrl('/api/stats/dataset');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${canonical}#webpage`,
        url: canonical,
        name: `Global Streaming & Cinema Statistics Report (${year})`,
        description: `Live dataset comparing licensed streaming catalogs across major markets, decade runtime evolution since the 1950s, box office leaders, and upcoming theatrical release volume.`,
        inLanguage: 'en',
        dateModified: report.generatedAt,
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': `${canonical}#breadcrumb` },
        speakable: buildSpeakableJsonLd(),
        mainEntity: { '@id': `${canonical}#dataset` },
      },
      {
        '@type': 'Dataset',
        '@id': `${canonical}#dataset`,
        name: `MovieFlix Global Cinema & Streaming Catalog Dataset (${year})`,
        description: `Structured statistical analysis of ${report.totalCatalogMovies.toLocaleString('en-US')} verified feature films across ${report.trackedTier1Markets} tracked markets, including streaming catalog counts, runtime trends by decade, genre distribution, and upcoming theatrical release counts.`,
        url: canonical,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        temporalCoverage: '1950/..',
        spatialCoverage: report.territoryMatrix.map((row) => ({
          '@type': 'Place',
          name: row.countryName,
        })),
        measurementTechnique:
          'Automated SQL aggregation over quality-verified MovieFlix catalog records sourced from TMDB API metadata and JustWatch regional streaming attribution, filtered to feature-length films (60–300 minutes) for runtime benchmarks.',
        creator: { '@id': organizationSchemaId() },
        author: { '@id': organizationSchemaId() },
        dateModified: report.generatedAt,
        isAccessibleForFree: true,
        inLanguage: 'en',
        distribution: [
          {
            '@type': 'DataDownload',
            encodingFormat: 'application/json',
            contentUrl: datasetApiUrl,
          },
        ],
        keywords: [
          'streaming catalog size by country',
          'average movie runtime by decade',
          'Netflix US vs UK movie count',
          'global theatrical release calendar statistics',
          'highest grossing box office movies',
        ],
        variableMeasured: [
          'Licensed movies per streaming service by country',
          'Average feature movie runtime in minutes by decade',
          'Top film genre counts per streaming platform',
          'Worldwide theatrical box office revenue',
          'Monthly upcoming theatrical release volume',
        ],
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonical}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Global Cinema & Streaming Report', item: canonical },
        ],
      },
      ...(faqSchema ? [faqSchema] : []),
    ],
  };

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <JsonLd data={jsonLd} />

      <nav
        aria-label="Breadcrumb"
        className="mb-7 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground"
      >
        <Link href="/" className="transition-colors hover:text-primary">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">
          Cinema &amp; Streaming Report
        </span>
      </nav>

      <header className="mb-10 max-w-4xl">
        <p className="eyebrow mb-3 flex items-center gap-2">
          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Live Data Report · Updated {updatedLabel}</span>
        </p>
        <h1 className="text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
          Global Streaming &amp; Cinema Statistics ({year})
        </h1>
        <p
          data-speakable="summary"
          className="mt-4 max-w-[70ch] text-base leading-7 text-muted-foreground sm:text-lg"
        >
          Original catalog benchmarks computed directly from{' '}
          <strong className="font-semibold text-foreground">
            {report.totalCatalogMovies.toLocaleString('en-US')}
          </strong>{' '}
          verified films across {report.trackedTier1Markets} major international markets. Compare
          licensed streaming libraries across the US, UK, Canada, Australia, Germany, France, Japan,
          and South Korea alongside seven decades of runtime trends and upcoming theatrical volume.
        </p>

        {/* Key KPI Cards */}
        <dl className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Verified Catalog
            </dt>
            <dd className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">
              {report.totalCatalogMovies.toLocaleString('en-US')}
            </dd>
          </div>
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Featured Film Profiles
            </dt>
            <dd className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">
              {report.featuredIndexMovies.toLocaleString('en-US')}
            </dd>
          </div>
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Tracked Markets
            </dt>
            <dd className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">
              {report.trackedTier1Markets}
            </dd>
          </div>
          <div className="rounded-2xl border bg-card/65 p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              2020s Avg Runtime
            </dt>
            <dd className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">
              {runtime2020s ? `${runtime2020s.avgRuntimeMinutes.toFixed(0)}m` : '108m'}
            </dd>
          </div>
        </dl>
      </header>

      <div className="space-y-14">
        {/* Table 1: Global Streaming Catalog Size by Country */}
        <section aria-labelledby="streaming-country-heading">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow mb-1.5 flex items-center gap-1.5">
                <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Regional Availability Benchmark</span>
              </p>
              <h2
                id="streaming-country-heading"
                className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
              >
                1. Licensed Streaming Catalog Size by Country ({year})
              </h2>
            </div>
            <Link
              href="/streaming"
              prefetch={false}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline sm:text-sm"
            >
              <span>Browse all streaming platforms</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <p className="mb-4 max-w-[75ch] text-sm leading-6 text-muted-foreground">
            Number of verified movies tracked on each global streaming service by territory (powered
            by JustWatch regional availability). Click any count to inspect that country&apos;s live
            catalog.
          </p>
          <div className="overflow-x-auto rounded-2xl border bg-card/55">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Verified movie counts per major streaming platform across 8 major international markets
              </caption>
              <thead>
                <tr className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                  <th scope="col" className="px-4 py-3">Market</th>
                  <th scope="col" className="px-4 py-3 text-right">Netflix</th>
                  <th scope="col" className="px-4 py-3 text-right">Prime Video</th>
                  <th scope="col" className="px-4 py-3 text-right">Disney+</th>
                  <th scope="col" className="px-4 py-3 text-right">Apple TV</th>
                  <th scope="col" className="px-4 py-3 text-right">Max</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.territoryMatrix.map((row) => (
                  <tr key={row.countryCode} className="transition-colors hover:bg-muted/25">
                    <th scope="row" className="px-4 py-3 font-semibold text-foreground">
                      {row.countryName}
                    </th>
                    {(
                      [
                        ['netflix', row.netflix],
                        ['prime-video', row.primeVideo],
                        ['disney-plus', row.disneyPlus],
                        ['apple-tv', row.appleTv],
                        ['max', row.max],
                      ] as const
                    ).map(([platformSlug, count]) => (
                      <td key={platformSlug} className="px-4 py-3 text-right tabular-nums">
                        {count >= 40 ? (
                          <Link
                            href={streamingTerritoryPath(platformSlug, row.countrySlug)}
                            prefetch={false}
                            className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                          >
                            {count.toLocaleString('en-US')}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">
                            {count > 0 ? count.toLocaleString('en-US') : '—'}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground sm:hidden">
            Swipe horizontally to view all streaming platforms →
          </p>
        </section>

        {/* Table 2: Movie Runtime Evolution by Decade */}
        {report.decadeRuntimes.length > 0 ? (
          <section aria-labelledby="runtime-decade-heading">
            <div className="mb-4">
              <p className="eyebrow mb-1.5 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Historical Cinema Trends</span>
              </p>
              <h2
                id="runtime-decade-heading"
                className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
              >
                2. Are Movies Getting Longer? Average Runtime by Decade
              </h2>
              <p className="mt-2 max-w-[75ch] text-sm leading-6 text-muted-foreground">
                {runtimeDeltaText} Computed across feature films between 60 and 300 minutes long.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border bg-card/55">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <caption className="sr-only">
                  Average movie runtime and audience rating by cinema decade from the 1950s to 2020s
                </caption>
                <thead>
                  <tr className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Decade</th>
                    <th scope="col" className="px-4 py-3 text-right">Verified Features</th>
                    <th scope="col" className="px-4 py-3 text-right">Avg Runtime</th>
                    <th scope="col" className="px-4 py-3 text-right">Avg Audience Score</th>
                    <th scope="col" className="px-4 py-3 text-right">Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.decadeRuntimes.map((row) => (
                    <tr key={row.decadeSlug} className="transition-colors hover:bg-muted/25">
                      <th scope="row" className="px-4 py-3 font-semibold text-foreground">
                        {row.decadeLabel}
                      </th>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {row.movieCount.toLocaleString('en-US')}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {row.avgRuntimeMinutes.toFixed(1)} min
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {row.avgRating > 0 ? `${row.avgRating.toFixed(2)} / 10` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/decade/${row.decadeSlug}`}
                          prefetch={false}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Browse {row.decadeSlug} →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* Table 3: Genre Depth Across Major Streaming Services */}
        {report.platformGenreDepth.length > 0 ? (
          <section aria-labelledby="platform-genre-heading">
            <div className="mb-4">
              <p className="eyebrow mb-1.5 flex items-center gap-1.5">
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Genre Specialization</span>
              </p>
              <h2
                id="platform-genre-heading"
                className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
              >
                3. Deepest Movie Genres by Streaming Service
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {report.platformGenreDepth.map((platform) => (
                <article
                  key={platform.streamingSlug}
                  className="rounded-2xl border bg-card/55 p-5"
                >
                  <div className="flex items-center justify-between gap-2 border-b pb-3">
                    <h3 className="text-lg font-semibold">
                      <Link
                        href={`/streaming/${platform.streamingSlug}`}
                        prefetch={false}
                        className="transition-colors hover:text-primary"
                      >
                        {platform.streamingLabel}
                      </Link>
                    </h3>
                    <Link
                      href={`/streaming/${platform.streamingSlug}`}
                      prefetch={false}
                      className="text-xs font-medium text-muted-foreground hover:text-primary"
                    >
                      All titles →
                    </Link>
                  </div>
                  <ul className="mt-3 space-y-2 text-sm">
                    {platform.topGenres.map((genre) => (
                      <li key={genre.slug} className="flex items-center justify-between gap-2">
                        <Link
                          href={`/streaming/${platform.streamingSlug}/${genre.slug}`}
                          prefetch={false}
                          className="capitalize text-foreground transition-colors hover:text-primary"
                        >
                          {genre.slug.replace(/-/g, ' ')}
                        </Link>
                        <span className="font-semibold tabular-nums text-muted-foreground">
                          {genre.count.toLocaleString('en-US')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {/* Table 4: Highest-Grossing Box Office & Top Studios */}
        <section aria-labelledby="box-office-studios-heading" className="grid gap-8 lg:grid-cols-2">
          <div>
            <div className="mb-4 flex items-end justify-between gap-2">
              <h2
                id="box-office-studios-heading"
                className="text-2xl font-semibold tracking-[-0.03em]"
              >
                4. Highest-Grossing Movies Tracked
              </h2>
              <Link
                href="/popular/highest-grossing"
                prefetch={false}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Full chart →
              </Link>
            </div>
            <div className="overflow-x-auto rounded-2xl border bg-card/55">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">
                  Top 10 highest-grossing theatrical movies tracked in the MovieFlix catalog
                </caption>
                <thead>
                  <tr className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Movie</th>
                    <th scope="col" className="px-4 py-3 text-right">Worldwide Box Office</th>
                    <th scope="col" className="px-4 py-3 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.topBoxOffice.map((movie) => (
                    <tr key={movie.slug} className="hover:bg-muted/25">
                      <th scope="row" className="px-4 py-3 font-medium">
                        <Link
                          href={moviePath(movie.slug)}
                          prefetch={false}
                          className="text-foreground transition-colors hover:text-primary"
                        >
                          {movie.title}
                          {movie.releaseYear ? (
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              ({movie.releaseYear})
                            </span>
                          ) : null}
                        </Link>
                      </th>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatUsdCompact(movie.revenueUsd)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {movie.voteAverage ? `${movie.voteAverage.toFixed(1)}/10` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="mb-4 flex items-end justify-between gap-2">
              <h2 className="text-2xl font-semibold tracking-[-0.03em]">
                5. Largest Tracked Film Studios
              </h2>
              <Link
                href="/studios"
                prefetch={false}
                className="text-xs font-semibold text-primary hover:underline"
              >
                All studios →
              </Link>
            </div>
            <div className="overflow-x-auto rounded-2xl border bg-card/55">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">
                  Production studios with the most tracked feature films on MovieFlix
                </caption>
                <thead>
                  <tr className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Studio</th>
                    <th scope="col" className="px-4 py-3">Region</th>
                    <th scope="col" className="px-4 py-3 text-right">Tracked Films</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.topStudios.map((studio) => (
                    <tr key={studio.slug} className="hover:bg-muted/25">
                      <th scope="row" className="px-4 py-3 font-medium">
                        <Link
                          href={`/studio/${studio.slug}`}
                          prefetch={false}
                          className="text-foreground transition-colors hover:text-primary"
                        >
                          {studio.name}
                        </Link>
                      </th>
                      <td className="px-4 py-3 text-muted-foreground">{studio.countryLabel}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {studio.count.toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Table 5: Upcoming Theatrical Release Volume Forecast */}
        {report.upcomingMonths.length > 0 ? (
          <section aria-labelledby="upcoming-forecast-heading">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow mb-1.5 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Theatrical Pipeline</span>
                </p>
                <h2
                  id="upcoming-forecast-heading"
                  className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
                >
                  6. Confirmed Upcoming Release Volume by Month
                </h2>
              </div>
              <Link
                href="/upcoming"
                prefetch={false}
                className="text-xs font-semibold text-primary hover:underline sm:text-sm"
              >
                Open full upcoming calendar →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {report.upcomingMonths.map((entry) => (
                <Link
                  key={`${entry.year}-${entry.month}`}
                  href={upcomingMonthPath(entry.year, entry.month)}
                  prefetch={false}
                  className="group rounded-2xl border bg-card/55 p-4 transition-colors hover:border-primary/45 hover:bg-card"
                >
                  <p className="text-xs font-medium text-muted-foreground">{entry.year}</p>
                  <p className="mt-0.5 text-base font-semibold transition-colors group-hover:text-primary">
                    {formatUpcomingMonthName(entry.month)}
                  </p>
                  <p className="mt-2 text-xs font-semibold tabular-nums text-foreground">
                    {entry.count.toLocaleString('en-US')} releases
                  </p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Open Data Citation & Embed Magnet */}
        <StatsCitationBox
          year={year}
          statsUrl={canonical}
          datasetApiUrl={datasetApiUrl}
          totalCatalogMovies={report.totalCatalogMovies}
        />

        {/* Methodology Attribution & FAQs */}
        <section className="rounded-2xl border bg-card/55 p-6 sm:p-8" aria-labelledby="stats-faq-heading">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 id="stats-faq-heading" className="text-xl font-semibold tracking-[-0.02em]">
                Dataset Methodology &amp; Frequently Asked Questions
              </h2>
            </div>
            <Link
              href="/methodology"
              prefetch={false}
              className="text-xs font-semibold text-primary hover:underline"
            >
              Read full methodology →
            </Link>
          </div>
          <div className="space-y-3">
            {faqs.map((faq, index) => (
              <details
                key={faq.question}
                open={index === 0}
                className="group rounded-xl border bg-background/70 px-4 py-3.5"
              >
                <summary className="cursor-pointer list-none font-medium text-foreground">
                  {faq.question}
                </summary>
                <p className="mt-2.5 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
