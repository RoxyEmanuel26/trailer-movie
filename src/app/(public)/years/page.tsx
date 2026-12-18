import type { Metadata } from 'next';
import Link from 'next/link';
import { CatalogHub } from '@/components/public/CatalogHub';
import { DECADE_CATALOG } from '@/lib/decade-catalog';
import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';

export const dynamic = 'force-dynamic';

function describeReleaseYear(year: number, count: number, currentYear: number): string {
  const formattedCount = count.toLocaleString('en-US');
  if (year > currentYear) {
    return `Preview ${formattedCount} upcoming ${year} theatrical and streaming titles with official trailers, early cast lineups, and release schedules.`;
  }
  if (year === currentYear) {
    return `Preview official trailers for ${formattedCount} new ${year} movie releases, complete with cast credits, ratings, and licensed streaming availability.`;
  }
  if (year === currentYear - 1) {
    return `Catch up on ${formattedCount} recent ${year} films across action, drama, horror, animation, and international cinema with verified streaming links.`;
  }
  if (year >= 2020) {
    return `Browse ${formattedCount} feature films from ${year}—compare audience scores, directors, lead actors, and current streaming or digital rental options.`;
  }
  return `Explore ${formattedCount} notable ${year} releases in the MovieFlix archive with theatrical trailers, full cast lists, and genre classifications.`;
}

export async function generateMetadata(): Promise<Metadata> {
  return SeoService.generateMetadata('Page', 'years', {
    title: 'Movies by Release Year & Decade',
    description:
      'Browse movies and official trailers by release year and decade on MovieFlix. Compare cast, ratings, and licensed streaming availability across every era.',
    path: '/years',
  });
}

export default async function YearsPage() {
  const allYears = await MovieService.listPublishedReleaseYearStats();
  const indexableYears = allYears.filter((item) => Number(item.count) >= 3);
  const years = indexableYears.length > 0 ? indexableYears : allYears;
  const currentYear = new Date().getUTCFullYear();
  const totalMovies = years.reduce((sum, item) => sum + Number(item.count), 0);
  const newestYear = years[0]?.year;
  const oldestYear = years[years.length - 1]?.year;

  const items = years.map((item) => {
    const count = Number(item.count);
    return {
      href: `/year/${item.year}`,
      title: `${item.year} Movies`,
      description: describeReleaseYear(item.year, count, currentYear),
      count,
    };
  });

  const hubDescription =
    newestYear && oldestYear
      ? `Navigate ${totalMovies.toLocaleString('en-US')} published films and trailers across ${years.length} release years (${oldestYear}–${newestYear}), organized chronologically with verified cast and streaming metadata.`
      : 'Move through the MovieFlix timeline and discover published films grouped by their original release year.';

  const decadeCountMap = new Map<number, number>();
  for (const item of allYears) {
    const decadeStart = Math.floor(item.year / 10) * 10;
    decadeCountMap.set(decadeStart, (decadeCountMap.get(decadeStart) || 0) + Number(item.count));
  }
  const activeDecades = DECADE_CATALOG.map((decade) => ({
    ...decade,
    count: decadeCountMap.get(decade.startYear) || 0,
  })).filter((decade) => decade.count >= 3);

  const decadeSection =
    activeDecades.length > 0 ? (
      <section aria-labelledby="browse-by-decade-heading">
        <div className="rounded-2xl border bg-card/55 p-5 sm:p-7">
          <p className="eyebrow mb-2">Cinema decades</p>
          <h2 id="browse-by-decade-heading" className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">
            Browse movies by decade
          </h2>
          <p className="mt-2 max-w-[65ch] text-sm leading-6 text-muted-foreground">
            Jump straight into curated cinema eras with official trailers, audience rankings, and licensed streaming guides.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {activeDecades.map((decade) => (
              <Link
                key={decade.slug}
                href={`/decade/${decade.slug}`}
                prefetch={false}
                className="group flex flex-col rounded-xl border bg-background/80 px-3.5 py-3 transition hover:border-primary/45 hover:bg-background"
              >
                <span className="text-base font-semibold tracking-tight text-foreground group-hover:text-primary">
                  {decade.shortLabel}
                </span>
                <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                  {decade.startYear}–{decade.endYear} · {decade.count.toLocaleString('en-US')} films
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    ) : null;

  return (
    <CatalogHub
      eyebrow="Browse the timeline"
      title="Movies by release year"
      description={hubDescription}
      path="/years"
      items={items}
      beforeGridSlot={decadeSection}
      extraListItems={activeDecades.map((decade) => ({
        href: `/decade/${decade.slug}`,
        title: `${decade.shortLabel} Movies`,
        description: decade.description,
        count: decade.count,
      }))}
    />
  );
}
