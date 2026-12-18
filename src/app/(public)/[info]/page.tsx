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
    metaTitle: 'About: Independent Movie & Trailer Guide',
    metaDescription:
      'How MovieFlix verifies 80,000+ official YouTube trailers, cast credits, Bayesian ratings, and licensed regional streaming data across 26 markets.',
    intro:
      'MovieFlix is an independent movie discovery guide built by our Editorial & Catalog Team to organize official trailers, cast credits, audience ratings, and licensed viewing options in one fast place.',
    sections: [
      ['What we do', 'MovieFlix organizes movie information into accessible discovery pages that help viewers understand a title before choosing what to watch. Each eligible film page brings together its official YouTube trailer, synopsis, release year, runtime, genres, production origins, spoken languages, cast, crew, ratings, and regional viewing-provider information. The catalog is designed strictly for discovery rather than video hosting, keeping the focus on verified facts and direct paths to related films and people.'],
      ['Editorial curation and verification', 'Every film entry passes an automated multi-step verification pipeline overseen by the MovieFlix Editorial & Catalog Team before appearing publicly. We validate core metadata, connect directors, cast, studios, franchises, and regional streaming rights, and serve every public page from our own indexed catalog so discovery stays fast and consistent.'],
      ['What gets listed', 'A newly added film qualifies for public listing when it carries a verified title, release date, synopsis, poster, genre, and active official trailer, covering both released films and confirmed upcoming theatrical titles. Incomplete placeholders remain unpublished until studios confirm media. Person profiles follow dedicated completeness standards requiring a portrait and substantive biography or filmography.'],
      ['How discovery is organized', 'Visitors can browse by genre, release year, production country, spoken language, streaming service, studio, story theme, age rating, and runtime. Country and language pages use an inclusive rule so a Japanese production spoken in English appears in both groups. Popularity and Bayesian Top Rated rankings remain distinct so small-sample outliers never distort leaderboards.'],
      ['Our independence', 'MovieFlix is an independent discovery catalog. It is not a streaming platform, does not host feature films, and does not sell subscriptions to third-party services. Trailer embeds load from YouTube only after you click play, and streaming links route directly to licensed services operated under their own terms.'],
      ['Accuracy and corrections', 'Release dates, cast credits, trailers, and regional streaming rights change over time. MovieFlix reflects the latest verified catalog sync. If a listing appears outdated, send the exact MovieFlix URL, the field in question, and a reliable supporting source via our Contact page for editorial review.'],
      ['Privacy and performance', 'MovieFlix requires zero login and keeps optional analytics disabled until you opt in. With consent, we record limited anonymous metrics (page views, searches, trailer plays, and sampled Core Web Vitals) with obvious personal emails or phone numbers redacted. Trailer iframes never load before interaction, keeping mobile and desktop pages fast.'],
      ['Data attribution', 'This product uses the TMDB API but is not endorsed or certified by TMDB. Regional streaming availability data is attributed to JustWatch where displayed. These attributions do not imply sponsorship of, control over, or ownership of MovieFlix.'],
    ],
  },
  methodology: {
    eyebrow: 'How MovieFlix works',
    title: 'Catalog and rating methodology',
    metaTitle: 'Catalog, Bayesian Rating & Data Methodology',
    metaDescription:
      'See how MovieFlix verifies movie pages, computes Bayesian Top Rated scores (m=50), and separates licensed streaming data across 26 countries.',
    intro:
      'We publish transparent quality standards explaining how MovieFlix verifies film entries, ranks top-rated movies, and separates regional streaming catalogs.',
    sections: [
      ['Catalog sources', 'MovieFlix maintains an independent database combining verified film metadata, credits, artwork, age classifications, recommendations, and regional streaming provider links. Updates run on scheduled background syncs so public browsing never stalls on third-party APIs and partial upstream responses never overwrite existing valid records.'],
      ['Data integrity and enrichment', 'Film records and cast/crew profiles are enriched in separate verification passes so shared filmographies stay consistent across thousands of titles. Transient upstream errors retry automatically while permanent validation issues are flagged for editorial review.'],
      ['Publication quality standards', 'A movie must carry a verified released or confirmed upcoming theatrical status, non-empty title, release date, synopsis, poster, at least one genre, and an active official YouTube trailer before publication. Existing entries are automatically re-checked whenever essential poster or trailer media becomes unavailable.'],
      ['Profile completeness and search indexing', 'User accessibility and search indexing are evaluated independently. Thin film stubs without audience votes or notable momentum remain readable to visitors (HTTP 200) while carrying noindex to protect overall search quality. Notable cast and crew profiles enter search sitemaps when they include a verified headshot, a biography of at least 160 characters, notable audience popularity, and published film credits. Catalog and regional guides require clear editorial framing and strict minimum movie counts before indexing.'],
      ['Bayesian Top Rated ranking', 'The Top Rated leaderboard requires at least 50 recorded audience votes. Eligible movies are ordered with a Bayesian weighted rating combining each film’s vote average, vote count, minimum-vote weight (m = 50), and the catalog mean rating. This prevents small-sample extremes from distorting rankings without altering displayed audience scores.'],
      ['Dates, availability, and trailers', 'Latest Releases excludes future dates, while year and monthly calendars use exact UTC boundaries. Streaming availability is strictly informational and separated by country code across 26 tracked markets. Because regional pricing changes frequently, MovieFlix never invents unverified price Offer schema. Trailer schema embeds official YouTube identifiers, high-resolution thumbnails, and studio publication dates when available.'],
      ['Corrections and freshness', 'Catalog syncs run automatically every day alongside 6-hour trending and theatrical chart refreshes. Always confirm current pricing and subscription tiers directly with the licensed provider before purchasing. To submit a correction, include the exact MovieFlix URL, disputed field, proposed correction, and authoritative reference source.'],
    ],
  },
  contact: {
    eyebrow: 'Contact MovieFlix',
    title: 'Corrections, rights, and general questions',
    metaTitle: 'Contact Us: Corrections, Press & Rights',
    metaDescription:
      'Contact the MovieFlix team to report movie metadata inaccuracies, broken trailers, press inquiries, privacy questions, or DMCA rights notices.',
    intro:
      'Contact the MovieFlix editorial and compliance team with the exact page URL and enough detail for us to investigate your request promptly.',
    sections: [
      ['Catalog corrections', 'Include the movie or person URL, the field that appears incorrect, and a reliable source showing the accurate information.'],
      ['Rights notices', 'For copyright or rights-related requests, follow the checklist on our DMCA Compliance page so your notice can be reviewed quickly.'],
      ['Privacy questions', 'For questions about optional analytics or account information, describe the request without sending passwords or authentication tokens.'],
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
      'MovieFlix hosts zero full-length movies or pirated streams. Official trailers embed via YouTube and links point strictly to licensed streaming services.',
    intro:
      'MovieFlix is a strictly legal, informational movie database and official trailer guide (similar to IMDb, TMDB, and JustWatch). We host zero full-length movie files and never link to unauthorized or pirated streams.',
    sections: [
      [
        'Notice to Rights Holders & Anti-Piracy Agencies',
        'If you represent a film studio, distributor, or automated anti-piracy enforcement vendor (such as DigiGuardians, MUSO, Corsearch, MarkMonitor, or Link-Busters), please note that MovieFlix contains zero pirated media or unauthorized playback links. Every movie page on www.movieflix.site displays only: (1) factual film metadata and promotional artwork sourced via the official TMDB API, (2) official promotional trailer embeds served directly from YouTube (governed by YouTube Terms of Service and Content ID, so disabling embedding or removing a trailer on YouTube removes it from MovieFlix automatically), and (3) outbound links exclusively to licensed subscription, rental, and purchase services powered by JustWatch (Netflix, Apple TV, Prime Video, Disney+, Google Play, and regional broadcasters). To add www.movieflix.site to your authorized informational directory whitelist, contact us directly below.',
      ],
      [
        'Submitting a DMCA Notice (17 U.S.C. § 512(c)(3))',
        'If you are a copyright owner or authorized agent and still believe specific metadata, promotional artwork, or an embedded trailer on a particular page should be restricted (for example, an unreleased festival title), please email our designated contact with: (1) identification of the copyrighted work, (2) the exact MovieFlix URL(s) in question, (3) your name, organization, and verifiable contact details, (4) a good-faith statement that the disputed material is not authorized, and (5) a statement under penalty of perjury that your notice is accurate and you are authorized to act on behalf of the rights holder.',
      ],
      [
        'Expedited Review & Removal SLA',
        'We review complete rights notices promptly, typically within 24 to 48 business hours, and restrict or unpublish legitimately disputed pages or trailers upon verification while documenting the request for compliance records.',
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
      {info === 'dmca' ? (
        <section
          aria-labelledby="dmca-glance-heading"
          className="mb-10 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:p-6"
        >
          <h2 id="dmca-glance-heading" className="text-base font-semibold tracking-tight text-foreground">
            Compliance At-a-Glance
          </h2>
          <ul className="mt-3 grid gap-2.5 text-sm leading-6 text-muted-foreground sm:grid-cols-3">
            <li className="rounded-xl border bg-background/75 p-3.5">
              <strong className="block font-semibold text-foreground">Zero Hosted Movies</strong>
              Informational metadata database only. Zero full-length video files or unauthorized streams.
            </li>
            <li className="rounded-xl border bg-background/75 p-3.5">
              <strong className="block font-semibold text-foreground">Official YouTube Embeds</strong>
              Promotional trailers play via official YouTube iframes governed by YouTube Content ID.
            </li>
            <li className="rounded-xl border bg-background/75 p-3.5">
              <strong className="block font-semibold text-foreground">Licensed Links Only</strong>
              Regional streaming links point exclusively to verified services attributed to JustWatch.
            </li>
          </ul>
        </section>
      ) : null}
      {showLiveMetrics ? (
        <section
          aria-labelledby="live-catalog-snapshot-heading"
          className="mb-10 rounded-2xl border bg-card/55 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="live-catalog-snapshot-heading" className="text-base font-semibold tracking-tight">
              Live Catalog &amp; Verification Snapshot
            </h2>
            <Link href="/stats" prefetch={false} className="text-xs font-semibold text-primary hover:underline">
              View live data report →
            </Link>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Verified Films</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {typeof totalPublishedCount === 'number' && totalPublishedCount > 0
                  ? totalPublishedCount.toLocaleString('en-US')
                  : '80,000+'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Featured Film Profiles</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {typeof priorityIndexedCount === 'number' && priorityIndexedCount > 0
                  ? priorityIndexedCount.toLocaleString('en-US')
                  : '12,000+'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tracked Streaming Markets</dt>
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
