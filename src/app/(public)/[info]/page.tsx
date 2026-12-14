import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { notFound } from 'next/navigation';
import { SeoService } from '@/lib/services/SeoService';
import { SeoRepository } from '@/lib/repositories/SeoRepository';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildOrganizationJsonLd, buildSpeakableJsonLd } from '@/lib/seo-metadata';
import { STUDIO_CATALOG } from '@/lib/studio-catalog';
import { THEME_CATALOG } from '@/lib/theme-catalog';
import { TIER1_COUNTRIES } from '@/lib/tier1-geo';
import { absoluteUrl, isValidContactEmail, organizationSchemaId, siteConfig, websiteSchemaId } from '@/lib/site-config';

export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

const POLICY_LAST_UPDATED_ISO = '2026-12-14';

const pages = {
  about: {
    eyebrow: 'About MovieFlix',
    title: 'A clearer way to discover movies',
    metaTitle: 'About MovieFlix — Movie Database & Guide',
    metaDescription:
      'Learn how MovieFlix organizes official YouTube movie trailers, cast credits, audience ratings, and licensed regional streaming guides.',
    intro:
      'MovieFlix is an independent movie discovery catalog for exploring trailers, cast and crew, ratings, and viewing options in one place.',
    sections: [
      ['What we do', 'MovieFlix organizes movie information into accessible discovery pages that help viewers understand a title before choosing what to watch. Each eligible film page brings together its official trailer, synopsis, release year, runtime, genres, production origins, spoken languages, cast, crew, ratings, and locally stored viewing-provider information. The catalog is designed for exploration rather than playback, so the emphasis remains on clear facts, useful connections, and direct paths to related movies and people.'],
      ['How the catalog works', 'Movie records enter MovieFlix through authenticated administrative imports and persistent background jobs. Each record is validated, connected to its related catalog entities, and checked against a publication quality gate before it can appear publicly. MovieFlix serves browsing pages from its own catalog database, which keeps discovery fast, consistent, and independent from live third-party requests.'],
      ['What gets published', 'A newly imported movie is eligible for publication when it has a title, release date, synopsis, poster, genre, and active official trailer—covering both released titles and verified upcoming theatrical releases with official trailers. Records that do not meet those requirements remain drafts for administrative review. Person pages use a separate search-index quality rule based on a usable headshot and meaningful biography or filmography. These rules do not claim that every record is complete; they prevent obviously incomplete pages from being promoted as finished discovery destinations.'],
      ['How discovery is organized', 'Visitors can browse the catalog by genre, release year, production country, spoken language, popularity, and rating. Country and language pages deliberately use an inclusive rule: a Japanese production spoken in English can appear in both the Japan group and the English group. Popularity and audience ratings are kept distinct, and the top-rated list requires a meaningful vote threshold before a title can qualify. Related links connect movies with their directors, actors, genres, origins, years, and recommendations.'],
      ['Our independence', 'MovieFlix is an independent discovery catalog. It is not a streaming platform, does not host feature films, and does not sell access to third-party services. Trailer players load only after a visitor chooses to play them, while viewing-provider links lead to destinations operated under their own terms. MovieFlix controls its own discovery experience, publication rules, navigation, and presentation.'],
      ['Accuracy and corrections', 'Release information, credits, ratings, trailers, and streaming availability can change over time. MovieFlix reflects the latest successful catalog update, which may not include subsequent changes at a viewing service. When a record appears incorrect, visitors can send the exact MovieFlix URL, identify the field in question, and provide a reliable supporting source. Corrections are reviewed rather than copied automatically into the public catalog.'],
      ['Privacy and performance', 'The public website is designed to work without an account and optional analytics remains off until a visitor accepts it. With consent, MovieFlix records limited anonymous events such as page views, searches, qualified movie views, trailer plays, and sampled Core Web Vitals so the catalog can be improved. Search text is normalized and obvious email addresses or phone numbers are redacted before analytics storage. Heavy video players are not loaded before interaction, and responsive image sizes are used to reduce bandwidth and layout movement.'],
      ['Data attribution', 'This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability data is attributed to JustWatch where it is displayed. These source acknowledgements do not imply sponsorship of, control over, or ownership of MovieFlix.'],
    ],
  },
  methodology: {
    eyebrow: 'How MovieFlix works',
    title: 'Catalog and rating methodology',
    metaTitle: 'Catalog & Rating Methodology',
    metaDescription:
      'Transparent publication quality gates, Bayesian top-rated formula (m=50), and Tier-1 regional streaming attribution rules on MovieFlix.',
    intro:
      'We use transparent quality rules to decide which movie and person pages are ready for public discovery and search indexing.',
    sections: [
      ['Catalog sources', 'MovieFlix combines accepted catalog information, credits, artwork, classifications, recommendations, and viewing-provider records in its own database. Source data is requested only by authenticated administrative or background processes. A public visit never starts a source refresh, and an incomplete source response does not silently erase previously valid catalog relationships.'],
      ['Import and synchronization', 'Each movie import is handled as a persistent job with recorded stages, progress, attempts, heartbeat, completion state, and errors. Core movie data and detailed person enrichment run as separate stages so the same actor or crew profile does not require repeated work for every movie. Retryable network or service failures are deferred with controlled retries; permanent validation, authentication, and not-found failures remain visible for administrative review.'],
      ['Publishing quality', 'A new movie must have a verified release or upcoming theatrical production status, a non-empty title, release date, synopsis, poster, at least one genre, and an effective active official trailer before automatic publication. Movies that fail the full rule remain drafts with explicit quality issues. Existing published movies are re-evaluated when essential poster or trailer media disappears.'],
      ['Person and catalog indexing', 'Publication and search indexing are separate decisions. A person profile can remain accessible to users but receives noindex when it lacks a headshot or enough substantive information. To enter the person sitemap, a profile needs a headshot, at least one relationship to a published movie, and either a biography of at least 160 characters or three published movie credits. Genre, origin, year, and similar catalog pages need at least three published movies and suitable introductory information before indexing.'],
      ['Top-rated ranking', 'The Top Rated list requires at least 50 recorded audience votes. Eligible movies are ordered with a Bayesian weighted rating that combines each movie’s vote average, vote count, the minimum-vote parameter, and the mean rating across the eligible catalog. This dampens small-sample extremes without replacing the displayed audience rating. Popularity and latest-release lists use their own explicit ordering rules and should not be interpreted as editorial endorsements.'],
      ['Dates, availability, and trailers', 'Latest Releases excludes dates later than the current day, while year pages use an inclusive start-of-year and exclusive start-of-next-year range. Provider availability is informational and may vary by country, account, subscription, or time. MovieFlix does not create price Offer schema when a specific destination, currency, price, and availability cannot be verified. Trailer schema uses the stored video identifier, thumbnail, and publication date when available.'],
      ['Corrections and freshness', 'Catalog updates follow administrative scheduling; MovieFlix does not promise real-time availability or a fixed daily refresh. Where a region selector is available, viewing options are grouped by the selected country rather than combined across countries. Confirm availability, pricing, and subscription requirements with the provider before purchasing. Correction requests should include the exact MovieFlix URL, the disputed field, the proposed value, and a reliable primary or authoritative source. Requests are reviewed before protected or manually edited fields are changed.'],
    ],
  },
  contact: {
    eyebrow: 'Contact MovieFlix',
    title: 'Corrections, rights, and general questions',
    metaTitle: 'Contact MovieFlix — Corrections & Rights',
    metaDescription:
      'Contact MovieFlix to report movie metadata inaccuracies, broken trailers, privacy questions, or DMCA rights inquiries.',
    intro:
      'Contact the MovieFlix administrator with the exact page URL and enough detail for us to investigate your request.',
    sections: [
      ['Catalog corrections', 'Include the movie or person URL, the field that appears incorrect, and a reliable source showing the correct information.'],
      ['Rights notices', 'For copyright or rights-related requests, use the requirements described on our DMCA page so the notice can be reviewed efficiently.'],
      ['Privacy questions', 'For questions about analytics or account information, describe the request without sending passwords, authentication tokens, or other sensitive credentials.'],
    ],
  },
  privacy: {
    eyebrow: 'Your data',
    title: 'Privacy policy',
    metaTitle: 'Privacy Policy',
    metaDescription:
      'MovieFlix requires no login and disables optional analytics until accepted. Read what anonymous metrics are stored and how to opt out.',
    intro:
      'MovieFlix keeps its public browsing experience intentionally lightweight. This page explains what the site records and why.',
    sections: [
      [
        'Information we collect',
        'Optional analytics remains disabled until you choose Accept analytics. If accepted, MovieFlix may record anonymous page views, searches, qualified movie views, trailer plays, sampled Core Web Vitals, and basic technical diagnostics. Account information is stored only when you create or administer an account.',
      ],
      [
        'How we use it',
        'Consented usage data helps us improve discovery, diagnose errors, protect the service, and understand which catalog features are useful. A qualified movie view requires at least eight seconds on an active page and is counted once per browser, movie, and UTC day. Raw anonymous analytics events are retained for 90 days while aggregated daily totals may be kept longer. We do not sell personal information.',
      ],
      [
        'Third-party services',
        'Trailer playback and external watch links can take you to a video host or viewing provider. Their own privacy terms apply once you leave MovieFlix.',
      ],
      [
        'Your choices',
        'You can browse the public catalog without an account or optional analytics. Use Privacy choices in the footer at any time to accept or decline analytics. The necessary preference cookie lasts up to 12 months so the site can remember your decision. For questions about stored account information, contact the site administrator.',
      ],
    ],
  },
  terms: {
    eyebrow: 'Using MovieFlix',
    title: 'Terms of service',
    metaTitle: 'Terms of Service',
    metaDescription:
      'Terms governing use of the MovieFlix informational movie database, embedded YouTube trailers, and licensed third-party viewing links.',
    intro:
      'By using MovieFlix, you agree to use the catalog and discovery features lawfully and responsibly.',
    sections: [
      [
        'Catalog information',
        'Movie metadata, availability, ratings, and release information can change. We aim for accuracy but cannot guarantee that every listing is current in every region.',
      ],
      [
        'Acceptable use',
        'Do not attempt to disrupt the service, bypass access controls, scrape at harmful rates, or use the site in a way that infringes another party’s rights.',
      ],
      [
        'External destinations',
        'MovieFlix links to third-party video and streaming services. Purchases, subscriptions, and playback on those services are governed by their terms.',
      ],
      [
        'Changes',
        'We may update these terms as the service evolves. Continued use after an update means you accept the revised terms.',
      ],
    ],
  },
  dmca: {
    eyebrow: 'Rights, Compliance & Anti-Piracy Verification',
    title: 'DMCA and Copyright Compliance Notice',
    metaTitle: 'DMCA & Non-Hosting Copyright Policy',
    metaDescription:
      'MovieFlix does NOT host, upload, or stream full-length movies. Official trailers play via YouTube and links point only to licensed services.',
    intro:
      'MovieFlix is a strictly legal, informational movie database and official trailer guide (similar to IMDb, TMDB, and JustWatch). We do NOT host, upload, store, transcode, or link to unauthorized full-length movies or pirated streams.',
    sections: [
      [
        'Notice to Rights Holders & Anti-Piracy Agencies',
        'If you represent a film studio, distributor, or automated anti-piracy enforcement vendor (such as DigiGuardians, MUSO, Corsearch, MarkMonitor, or Link-Busters), please note that MovieFlix contains ZERO pirated media or unauthorized playback links. Every movie page on www.movieflix.site displays only: (1) factual film metadata and promotional artwork sourced via the official TMDB API, (2) official promotional trailer embeds served directly from YouTube (governed by YouTube Terms of Service and Content ID—disabling embedding or removing a trailer on YouTube removes it from MovieFlix automatically), and (3) outbound links exclusively to licensed subscription, rental, and purchase services powered by JustWatch (Netflix, Apple TV, Prime Video, Disney+, Google Play, etc.). To add www.movieflix.site to your authorized informational/directory whitelist, please contact us directly below.',
      ],
      [
        'Submitting a DMCA Notice (17 U.S.C. § 512(c)(3))',
        'If you are a copyright owner or authorized agent and still believe specific metadata, promotional artwork, or an embedded trailer on a particular page should be restricted (for example, an unreleased festival title), please email our designated contact with: (1) identification of the copyrighted work, (2) the exact MovieFlix URL(s) in question, (3) your name, organization, and verifiable contact details, (4) a good-faith statement that the disputed material is not authorized, and (5) a statement under penalty of perjury that your notice is accurate and you are authorized to act on behalf of the rights holder.',
      ],
      [
        'Expedited Review & Removal SLA',
        'We review complete rights notices promptly—typically within 24 to 48 business hours—and will restrict or unpublish legitimately disputed pages or trailers upon verification while documenting the request for compliance records.',
      ],
      [
        'False-Positive Notices & Counter-Notifications',
        'Because MovieFlix hosts no infringing full-length films and directs viewers strictly to licensed services, automated takedown notices targeting our informational pages are logged as misidentifications. Where appropriate, we contact the reporting agency for domain whitelisting and submit formal DMCA Counter-Notifications under 17 U.S.C. § 512(g) to restore mistakenly de-indexed catalog pages.',
      ],
      [
        'Metadata, Artwork & Trailer Attribution',
        'This product uses the TMDB API but is not endorsed or certified by TMDB. Regional streaming availability data is attributed to JustWatch. Official trailers are embedded via YouTube and remain subject to the rights and terms of their respective copyright holders.',
      ],
    ],
  },
} as const;

type InfoPage = keyof typeof pages;

function resolveInfoPage(info: string) {
  return Object.hasOwn(pages, info) ? pages[info as InfoPage] : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ info: string }>;
}): Promise<Metadata> {
  const { info } = await params;
  const page = resolveInfoPage(info);
  const requiresContact = info === 'contact' || info === 'dmca';
  return page
    ? SeoService.generateMetadata('Page', info, {
        title: page.metaTitle,
        description: page.metaDescription,
        path: `/${info}`,
        indexable: !requiresContact || isValidContactEmail(siteConfig.contactEmail),
      })
    : { title: 'Page not found', robots: { index: false, follow: false } };
}

export default async function InfoPage({ params }: { params: Promise<{ info: string }> }) {
  const { info } = await params;
  const page = resolveInfoPage(info);
  if (!page) notFound();
  const pageUrl = absoluteUrl(`/${info}`);
  const breadcrumbId = `${pageUrl}#breadcrumb`;
  const schemaType = info === 'about' ? 'AboutPage' : info === 'contact' ? 'ContactPage' : 'WebPage';
  const showContact = (info === 'contact' || info === 'dmca') && isValidContactEmail(siteConfig.contactEmail);
  const showLiveMetrics = info === 'about' || info === 'methodology';

  const [liveCounts, dbLastModified] = showLiveMetrics
    ? await Promise.all([
        Promise.all([
          SeoRepository.countTotalPublishedReadyMovies().catch(() => null),
          SeoRepository.countIndexableMovies().catch(() => null),
        ]),
        SeoRepository.getHomepageLastModified().catch(() => null),
      ])
    : [[null, null], null];

  const [totalPublishedCount, priorityIndexedCount] = liveCounts;
  const lastUpdatedIso =
    showLiveMetrics && dbLastModified
      ? dbLastModified.toISOString().slice(0, 10)
      : POLICY_LAST_UPDATED_ISO;
  const formattedLastUpdated = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${lastUpdatedIso}T00:00:00Z`));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': schemaType,
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: page.title,
        description: page.metaDescription,
        inLanguage: 'en',
        dateModified: lastUpdatedIso,
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        about: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': breadcrumbId },
        speakable: buildSpeakableJsonLd(),
      },
      buildOrganizationJsonLd(),
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumbId,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
          { '@type': 'ListItem', position: 2, name: page.title, item: pageUrl },
        ],
      },
    ],
  };

  return (
    <article className="mx-auto max-w-4xl px-4 py-9 sm:px-6 sm:py-14 lg:px-8 lg:py-20">
      <JsonLd data={jsonLd} />
      <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Link href="/" className="transition-colors hover:text-primary">Home</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">{page.title}</span>
      </nav>
      <Link
        href="/"
        className="mb-10 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to home
      </Link>
      <header className="mb-10 max-w-3xl sm:mb-14">
        <p className="eyebrow mb-4">{page.eyebrow}</p>
        <h1 className="break-words text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.055em] sm:text-5xl lg:text-7xl">
          {page.title}
        </h1>
        <p
          data-speakable="summary"
          className="mt-5 max-w-[62ch] text-pretty text-base leading-7 text-muted-foreground sm:mt-6 sm:text-lg sm:leading-8"
        >
          {page.intro}
        </p>
      </header>
      {showLiveMetrics ? (
        <section
          aria-labelledby="live-catalog-snapshot-heading"
          className="mb-10 rounded-2xl border bg-card/55 p-5 sm:p-6"
        >
          <h2 id="live-catalog-snapshot-heading" className="text-base font-semibold tracking-tight">
            Live Catalog &amp; Verification Snapshot
          </h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Published Films</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {typeof totalPublishedCount === 'number' && totalPublishedCount > 0
                  ? totalPublishedCount.toLocaleString('en-US')
                  : '80,000+'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tier-A Search Index</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {typeof priorityIndexedCount === 'number' && priorityIndexedCount > 0
                  ? priorityIndexedCount.toLocaleString('en-US')
                  : '12,000+'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tier-1 Markets</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {TIER1_COUNTRIES.length} countries
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Curated Guides</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {STUDIO_CATALOG.length} studios · {THEME_CATALOG.length} themes
              </dd>
            </div>
          </dl>
          {info === 'methodology' ? (
            <p className="mt-4 rounded-xl border bg-background/80 px-4 py-3 font-mono text-xs leading-5 text-foreground">
              Bayesian Weighted Rating: WR = (v / (v + m)) × R + (m / (v + m)) × C &nbsp;(minimum vote threshold m = 50)
            </p>
          ) : null}
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            Primary reference sources:{' '}
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary hover:underline"
            >
              The Movie Database (TMDB)
            </a>
            {' · '}
            <a
              href="https://www.justwatch.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary hover:underline"
            >
              JustWatch
            </a>
            {' · '}
            <a
              href="https://www.youtube.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary hover:underline"
            >
              YouTube Official Trailers
            </a>
          </p>
        </section>
      ) : null}
      <div className="divide-y border-y">
        {page.sections.map(([title, body]) => (
          <section
            key={title}
            id={title === 'Data attribution' ? 'data-attribution' : undefined}
            className="grid gap-3 py-6 sm:grid-cols-[12rem_1fr] sm:gap-6 sm:py-8 lg:grid-cols-[14rem_1fr]"
          >
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            <div className="max-w-[65ch]">
              <p className="break-words leading-7 text-muted-foreground">{body}</p>
              {title === 'Data attribution' ? (
                <div className="mt-5 flex flex-wrap items-center gap-4">
                  <Image
                    src="/brand/tmdb-logo.svg"
                    alt="The Movie Database (TMDB) attribution logo"
                    width="74"
                    height="54"
                    className="h-auto w-14 opacity-80"
                  />
                  <div className="flex flex-wrap gap-3 text-xs font-semibold">
                    <a
                      href="https://www.themoviedb.org/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      TMDB.org ↗
                    </a>
                    <a
                      href="https://www.justwatch.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      JustWatch.com ↗
                    </a>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        ))}
      </div>
      {showContact ? (
        <p className="mt-8 rounded-xl border bg-card p-5 text-sm leading-6">
          Contact MovieFlix at{' '}
          <a className="font-semibold text-primary hover:underline" href={`mailto:${siteConfig.contactEmail}`}>
            {siteConfig.contactEmail}
          </a>
          . Please include the exact MovieFlix URL in correction or rights-related requests.
        </p>
      ) : null}
      {(info === 'contact' || info === 'dmca') && !showContact ? (
        <p className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm leading-6">
          The public contact channel is being configured before launch. This page will remain excluded from search indexing until it is available.
        </p>
      ) : null}
      <p className="mt-8 text-sm text-muted-foreground">
        Last updated <time dateTime={lastUpdatedIso}>{formattedLastUpdated}</time>.
      </p>
    </article>
  );
}
