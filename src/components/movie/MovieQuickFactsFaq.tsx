import Link from 'next/link';
import { ChevronDown, Film, Sparkles, Tv } from 'lucide-react';
import type {
  MatchedStreamingPlatformLink,
  MovieFaqItem,
  RegionalStreamingSummaryRow,
} from '@/lib/movie-aeo';
import { matchStreamingCatalogSlug } from '@/lib/streaming-catalog';
import {
  getTier1StreamingTerritoryByCode,
  isTier1MultiCountryPlatform,
  streamingTerritoryPath,
} from '@/lib/tier1-geo';

function renderLinkedPlatformList(platforms: string[], countryCode: string) {
  const territory = getTier1StreamingTerritoryByCode(countryCode);
  return platforms.map((name, idx) => {
    const slug = matchStreamingCatalogSlug(name);
    const href = slug
      ? territory && isTier1MultiCountryPlatform(slug)
        ? streamingTerritoryPath(slug, territory.slug)
        : `/streaming/${slug}`
      : null;

    return (
      <span key={`${countryCode}-${name}`}>
        {idx > 0 ? ', ' : null}
        {href ? (
          <Link
            href={href}
            prefetch={false}
            className="font-medium text-foreground underline decoration-border underline-offset-2 transition-colors hover:text-primary hover:decoration-primary"
          >
            {name}
          </Link>
        ) : (
          <span>{name}</span>
        )}
      </span>
    );
  });
}

interface MovieQuickAnswerBoxProps {
  movieTitle: string;
  quickSummary: string;
  streamingHubLinks: MatchedStreamingPlatformLink[];
  regionalSummary?: RegionalStreamingSummaryRow[];
  postCreditsLabel?: string | null;
}

export function MovieQuickAnswerBox({
  movieTitle,
  quickSummary,
  streamingHubLinks,
  regionalSummary = [],
  postCreditsLabel = null,
}: MovieQuickAnswerBoxProps) {
  return (
    <section
      aria-labelledby="quick-facts-heading"
      className="rounded-2xl border bg-card/70 p-5 shadow-xs sm:p-6"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <h2 id="quick-facts-heading">{movieTitle}: Quick facts &amp; availability</h2>
        </div>
        {postCreditsLabel ? (
          <Link
            href="/theme/post-credits-scenes"
            prefetch={false}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary transition hover:border-primary hover:bg-primary/18"
          >
            <Film className="h-3 w-3" aria-hidden="true" />
            <span>{postCreditsLabel}</span>
          </Link>
        ) : null}
      </div>

      <p
        data-speakable="summary"
        className="max-w-[70ch] text-sm leading-6 text-foreground/90 sm:text-base sm:leading-7"
      >
        {quickSummary}
      </p>

      {regionalSummary.length > 0 ? (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground sm:hidden">
            <span>Regional streaming comparison</span>
            <span>Swipe table →</span>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-background/60">
            <table className="w-full min-w-[26rem] text-left text-xs sm:min-w-0 sm:text-sm">
              <caption className="sr-only">
                Licensed regional subscription streaming vs digital rental and purchase availability for {movieTitle}
              </caption>
              <thead className="border-b bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Region</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Subscription Stream</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Digital Rent / Buy</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {regionalSummary.map((row) => (
                  <tr key={row.countryCode}>
                    <td className="whitespace-nowrap px-3.5 py-2 font-semibold text-foreground">
                      {row.shortName}
                    </td>
                    <td className="px-3.5 py-2 text-muted-foreground">
                      {row.stream.length > 0
                        ? renderLinkedPlatformList(row.stream, row.countryCode)
                        : row.rentBuy.length > 0
                          ? 'Rent or buy only'
                          : 'Not listed'}
                    </td>
                    <td className="px-3.5 py-2 text-muted-foreground">
                      {row.rentBuy.length > 0
                        ? renderLinkedPlatformList(row.rentBuy, row.countryCode)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {streamingHubLinks.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
            <Tv className="h-3.5 w-3.5" aria-hidden="true" />
            More on these platforms:
          </span>
          {streamingHubLinks.slice(0, 6).map((hub) => (
            <Link
              key={hub.slug}
              href={`/streaming/${hub.slug}`}
              prefetch={false}
              className="inline-flex min-h-9 items-center rounded-full border bg-background px-3 py-1 font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              {hub.name} movies
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}

interface MovieFaqSectionProps {
  movieTitle: string;
  faqs: MovieFaqItem[];
}

export function MovieFaqSection({ movieTitle, faqs }: MovieFaqSectionProps) {
  if (faqs.length === 0) return null;

  return (
    <section aria-labelledby="movie-faq-heading" className="flex flex-col gap-3">
      <h2 id="movie-faq-heading" className="text-xl font-semibold tracking-[-0.025em]">
        Frequently asked questions about {movieTitle}
      </h2>
      <div className="divide-y overflow-hidden rounded-2xl border bg-card/50">
        {faqs.map((faq, index) => (
          <details
            key={faq.question}
            open={index === 0}
            className="group/faq px-5 py-3.5 transition-colors open:bg-card/90"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground sm:text-base [&::-webkit-details-marker]:hidden">
              <span>{faq.question}</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/faq:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="mt-2 max-w-[68ch] pb-1 text-sm leading-6 text-muted-foreground sm:leading-7">
              {faq.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

interface MovieQuickFactsFaqProps {
  movieTitle: string;
  quickSummary: string;
  faqs: MovieFaqItem[];
  streamingHubLinks: MatchedStreamingPlatformLink[];
  regionalSummary?: RegionalStreamingSummaryRow[];
  postCreditsLabel?: string | null;
}

export function MovieQuickFactsFaq({
  movieTitle,
  quickSummary,
  faqs,
  streamingHubLinks,
  regionalSummary = [],
  postCreditsLabel = null,
}: MovieQuickFactsFaqProps) {
  return (
    <div className="flex flex-col gap-6">
      <MovieQuickAnswerBox
        movieTitle={movieTitle}
        quickSummary={quickSummary}
        streamingHubLinks={streamingHubLinks}
        regionalSummary={regionalSummary}
        postCreditsLabel={postCreditsLabel}
      />
      <MovieFaqSection movieTitle={movieTitle} faqs={faqs} />
    </div>
  );
}
