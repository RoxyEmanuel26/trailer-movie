import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { CatalogHub } from '@/components/public/CatalogHub';
import { DECADE_CATALOG } from '@/lib/decade-catalog';
import { MovieService } from '@/lib/services/MovieService';
import { HubVisualService } from '@/lib/services/HubVisualService';
import { SeoService } from '@/lib/services/SeoService';
import type { HubTagTone } from '@/components/public/EditorialHubCard';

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

function yearEraTag(year: number, currentYear: number): { label: string; tone: HubTagTone } {
  if (year > currentYear) return { label: 'Upcoming', tone: 'warm' };
  if (year === currentYear) return { label: 'Current Year', tone: 'green' };
  if (year >= currentYear - 2) return { label: 'Recent', tone: 'blue' };
  return { label: 'Archive', tone: 'neutral' };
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

  const decadeCountMap = new Map<number, number>();
  for (const item of allYears) {
    const decadeStart = Math.floor(item.year / 10) * 10;
    decadeCountMap.set(decadeStart, (decadeCountMap.get(decadeStart) || 0) + Number(item.count));
  }
  const activeDecades = DECADE_CATALOG.map((decade) => ({
    ...decade,
    count: decadeCountMap.get(decade.startYear) || 0,
  })).filter((decade) => decade.count >= 3);

  const { byYear, byDecade } = await HubVisualService.getYearAndDecadeVisuals(
    years.map((y) => y.year),
    activeDecades.map((d) => ({ slug: d.slug, startYear: d.startYear, endYear: d.endYear })),
  );

  const items = years.map((item) => {
    const count = Number(item.count);
    const visual = byYear.get(item.year);
    return {
      href: `/year/${item.year}`,
      title: `${item.year} Movies`,
      description: describeReleaseYear(item.year, count, currentYear),
      count,
      backdropUrl: visual?.backdropUrl ?? null,
      featuredTitle: visual?.featuredTitle ?? null,
      watermarkText: String(item.year),
      tag: yearEraTag(item.year, currentYear),
    };
  });

  const hubDescription =
    newestYear && oldestYear
      ? `Navigate ${totalMovies.toLocaleString('en-US')} published films and trailers across ${years.length} release years (${oldestYear}–${newestYear}), organized chronologically with verified cast and streaming metadata.`
      : 'Move through the MovieFlix timeline and discover published films grouped by their original release year.';

  const decadeSection =
    activeDecades.length > 0 ? (
      <section aria-labelledby="browse-by-decade-heading">
        <div className="rounded-xl border border-border/80 bg-card/65 p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow mb-2">Cinema decades</p>
              <h2 id="browse-by-decade-heading" className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">
                Browse movies by decade
              </h2>
              <p className="mt-1.5 max-w-[65ch] text-sm leading-6 text-muted-foreground">
                Jump straight into curated cinema eras with official trailers, audience rankings, and licensed streaming guides.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeDecades.map((decade) => {
              const decVisual = byDecade.get(decade.slug);
              const posters = decVisual?.posterStrip || [];
              return (
                <Link
                  key={decade.slug}
                  href={`/decade/${decade.slug}`}
                  prefetch={false}
                  className="hub-card group flex items-center justify-between gap-4 p-4 sm:p-5"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-2xl font-semibold tracking-[-0.04em] text-foreground transition-colors group-hover:text-primary">
                      {decade.shortLabel}
                    </span>
                    <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                      {decade.startYear}–{decade.endYear} · {decade.count.toLocaleString('en-US')} films
                    </p>
                  </div>
                  {posters.length > 0 ? (
                    <div className="flex shrink-0 items-center -space-x-2" aria-hidden="true">
                      {posters.slice(0, 3).map((poster, idx) => (
                        <div
                          key={`${decade.slug}-p-${idx}`}
                          className="relative h-14 w-9 overflow-hidden rounded-md border border-border/80 bg-muted shadow-xs transition-transform duration-200 group-hover:-translate-y-0.5"
                          style={{ zIndex: 3 - idx }}
                        >
                          <Image src={poster} alt="" fill sizes="36px" className="object-cover" />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Link>
              );
            })}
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
