import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildOrganizationJsonLd,
  buildSpeakableJsonLd,
  buildWatchMetaTitle,
  extractCatalogPageNumber,
  paginatedMetadataDescription,
} from '../src/lib/seo-metadata';
import { normalizeMetaDescription } from '../src/lib/site-config';
import {
  buildFaqJsonLd,
  buildMovieQuickFactsAndFaq,
  buildRegionalStreamingSummary,
  detectPostCreditsSignals,
} from '../src/lib/movie-aeo';
import { buildFranchiseWatchGuide } from '../src/lib/franchise-guides';
import { analyzeMovieSimilarity, buildMoviesLikeGuideContent } from '../src/lib/movies-like';
import {
  buildGenreYearGuide,
  buildOriginGenreGuide,
  buildStreamingGenreGuide,
  buildStreamingTerritoryGuide,
} from '../src/lib/programmatic-guides';
import { RUNTIME_GUIDES } from '../src/lib/runtime-guides';
import { THEME_CATALOG } from '../src/lib/theme-catalog';
import { STREAMING_CATALOG } from '../src/lib/streaming-catalog';
import { STUDIO_CATALOG } from '../src/lib/studio-catalog';
import { TIER1_STREAMING_TERRITORIES } from '../src/lib/tier1-geo';
import { AI_SEARCH_CRAWLERS, BLOCKED_SCRAPER_BOTS } from '../src/app/robots';
import { SeoService } from '../src/lib/services/SeoService';

const ROOT = process.cwd();
const BRAND_SUFFIX_LEN = ' | MovieFlix'.length; // 12 chars

function assertValidTitleBudget(rawTitle: string, context: string) {
  const fullLen = rawTitle.includes('MovieFlix') ? rawTitle.length : rawTitle.length + BRAND_SUFFIX_LEN;
  assert.ok(
    fullLen <= 62,
    `${context}: title too long (${fullLen} chars with brand): "${rawTitle}"`,
  );
}

test('Title generators stay within SERP character budget across short and long inputs', () => {
  assertValidTitleBudget(buildWatchMetaTitle('Dune', 2021), 'short movie');
  assertValidTitleBudget(buildWatchMetaTitle('Inception', 2010), 'medium movie');
  const longLotrTitle = buildWatchMetaTitle('The Lord of the Rings: The Return of the King', 2003);
  assertValidTitleBudget(longLotrTitle, 'long movie title');
  assert.ok(longLotrTitle.length <= 48, `Expected <= 48 chars, got ${longLotrTitle.length}: "${longLotrTitle}"`);
  assert.ok(longLotrTitle.includes('Trailer'), `Expected long movie title to preserve Trailer CTR signal: "${longLotrTitle}"`);
  assertValidTitleBudget(
    buildWatchMetaTitle('Avengers: Doomsday', 2026, { isUpcoming: true }),
    'upcoming movie',
  );

  for (const slug of ['under-90-minutes', 'under-2-hours'] as const) {
    assertValidTitleBudget(RUNTIME_GUIDES[slug].metaTitle, `runtime guide ${slug}`);
    assert.ok(
      RUNTIME_GUIDES[slug].metaDescription.length <= 160,
      `runtime guide ${slug} metaDescription > 160`,
    );
  }

  // Verify Territory Streaming titles stay tight
  const netflix = STREAMING_CATALOG.find((s) => s.slug === 'netflix')!;
  const prime = STREAMING_CATALOG.find((s) => s.slug === 'prime-video')!;
  const uk = TIER1_STREAMING_TERRITORIES.find((t) => t.slug === 'uk')!;
  const kr = TIER1_STREAMING_TERRITORIES.find((t) => t.slug === 'south-korea')!;
  const emptyStats = { total: 500, earliestYear: 2010, latestYear: 2026, dominantGenres: [], highlights: [] };

  const nfUk = buildStreamingTerritoryGuide(netflix, uk, emptyStats, 500, 1);
  const pvKr = buildStreamingTerritoryGuide(prime, kr, emptyStats, 400, 2);
  assertValidTitleBudget(nfUk.metaTitle, 'Netflix UK');
  assertValidTitleBudget(pvKr.metaTitle, 'Prime Video South Korea');
  assert.ok(!pvKr.metaTitle.includes('Page 2'), 'Territory title must not inject mid-string Page suffix');

  const sg = buildStreamingGenreGuide(netflix, { name: 'Action', slug: 'action' }, emptyStats, 200, 2);
  assertValidTitleBudget(sg.metaTitle, 'StreamingGenre');
  assert.ok(!sg.metaTitle.includes('Page 2'));

  const gy = buildGenreYearGuide({ name: 'Horror', slug: 'horror' }, 2026, emptyStats, 80, 2);
  assertValidTitleBudget(gy.metaTitle, 'GenreYear');
  assert.ok(!gy.metaTitle.includes('Page 2'));

  const og = buildOriginGenreGuide(
    { slug: 'south-korea-korean', label: 'South Korea', countryCodes: ['KR'], languageCodes: ['ko'] },
    { name: 'Thriller', slug: 'thriller' },
    emptyStats,
    120,
    2,
  );
  assertValidTitleBudget(og.metaTitle, 'OriginGenre');
  assert.ok(!og.metaTitle.includes('Page 2'));

  // Christmas theme must not duplicate "Trailers" or contain hardcoded stale counts
  const christmas = THEME_CATALOG.find((t) => t.slug === 'christmas')!;
  assert.ok(!/trailers/i.test(christmas.title), 'Christmas theme title should not contain Trailers');
  for (const theme of THEME_CATALOG) {
    assert.ok(
      !/over\s+(1,000|a thousand)/i.test(theme.description),
      `Theme ${theme.slug} should not hardcode stale counts`,
    );
  }

  // Streaming catalog descriptions stay concise
  for (const item of STREAMING_CATALOG) {
    assert.ok(
      item.description.length <= 165,
      `Streaming item ${item.slug} description too long (${item.description.length} chars)`,
    );
  }
});

test('normalizeMetaDescription truncates at word boundary without dangling punctuation', () => {
  const input =
    'A sprawling science fiction thriller exploring humanity, artificial intelligence, interstellar exploration, and unforgettable storytelling across multiple generations of pioneering astronauts.';
  const result = normalizeMetaDescription(input, 'Fallback');
  assert.ok(result.length <= 160, `Expected <= 160 chars, got ${result.length}`);
  assert.ok(result.endsWith('...'), 'Should end with ellipsis when truncated');
  const beforeEllipsis = result.slice(0, -3);
  assert.ok(!/[,;:\-\s]$/.test(beforeEllipsis), 'Should not leave dangling punctuation before ellipsis');
  // Ensure the last word before ellipsis is a complete word from the input
  const lastWord = beforeEllipsis.split(/\s+/).pop() || '';
  assert.ok(
    new RegExp(`\\b${lastWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(input),
    `Truncated mid-word: "${lastWord}" in "${result}"`,
  );
});

test('Pagination helpers detect page numbers and produce unique subpage descriptions', () => {
  assert.equal(extractCatalogPageNumber('/movies'), 1);
  assert.equal(extractCatalogPageNumber('/movies?page=1'), 1);
  assert.equal(extractCatalogPageNumber('/movies?page=4'), 4);
  assert.equal(extractCatalogPageNumber('/streaming/netflix/in/uk?page=2'), 2);

  const baseDesc = 'Browse movies on Netflix in the United Kingdom with official trailers and ratings.';
  assert.equal(paginatedMetadataDescription(baseDesc, '/movies'), baseDesc);
  const page3Desc = paginatedMetadataDescription(baseDesc, '/movies?page=3');
  assert.notEqual(page3Desc, baseDesc);
  assert.ok(page3Desc.startsWith('Page 3: '));
  assert.ok(page3Desc.length <= 160);
});

test('E-E-A-T Organization, SpeakableSpecification, and Person Place JSON-LD helpers are valid', () => {
  const org = buildOrganizationJsonLd();
  assert.equal(org['@type'], 'Organization');
  assert.ok(org.publishingPrinciples.endsWith('/methodology'));
  assert.ok(org.correctionsPolicy.endsWith('/contact'));
  assert.ok(org.actionableFeedbackPolicy.endsWith('/dmca'));
  assert.ok(Array.isArray(org.knowsAbout) && org.knowsAbout.length >= 3);
  assert.equal(org.logo['@type'], 'ImageObject');

  const speakable = buildSpeakableJsonLd();
  assert.equal(speakable['@type'], 'SpeakableSpecification');
  assert.deepEqual(speakable.cssSelector, ['h1', '[data-speakable="summary"]']);

  const personLd = SeoService.generateStructuredData('Person', {
    path: '/person/christopher-nolan',
    name: 'Christopher Nolan',
    birthPlace: 'London, England, UK',
  }) as Record<string, any>;
  assert.deepEqual(personLd.birthPlace, {
    '@type': 'Place',
    name: 'London, England, UK',
  });
});

test('robots.ts allows all key AI search/live-fetch crawlers and blocks non-citation scrapers', () => {
  const requiredAllowed = [
    'OAI-SearchBot',
    'ChatGPT-User',
    'GPTBot',
    'PerplexityBot',
    'Perplexity-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'anthropic-ai',
    'Amazonbot',
    'Meta-ExternalAgent',
    'Meta-ExternalFetcher',
    'MistralAI-User',
    'Google-Extended',
    'Applebot-Extended',
    'DuckAssistBot',
  ];
  for (const bot of requiredAllowed) {
    assert.ok(AI_SEARCH_CRAWLERS.includes(bot), `Missing AI crawler in robots.ts: ${bot}`);
  }
  assert.ok(BLOCKED_SCRAPER_BOTS.includes('CCBot'));
  assert.ok(BLOCKED_SCRAPER_BOTS.includes('Bytespider'));
});

test('movie-aeo.ts splits Stream vs Rent/Buy per country and wires factual Query Fan-Out cleanly', () => {
  const links = [
    { countryCode: 'US', accessType: 'FLATRATE', provider: { name: 'Netflix Standard with Ads' } },
    { countryCode: 'US', accessType: 'RENT', provider: { name: 'Apple TV' } },
    { countryCode: 'US', accessType: 'BUY', provider: { name: 'Amazon Video' } },
    { countryCode: 'GB', accessType: 'FLATRATE', provider: { name: 'Disney Plus' } },
    { countryCode: 'CA', accessType: 'BUY', provider: { name: 'Google Play Movies' } },
  ];
  const regionalSummary = buildRegionalStreamingSummary(links);
  assert.equal(regionalSummary.length, 3);
  assert.equal(regionalSummary[0].countryCode, 'US');
  assert.deepEqual(regionalSummary[0].stream, ['Netflix']);
  assert.deepEqual(regionalSummary[0].rentBuy, ['Apple TV', 'Prime Video']);
  assert.equal(regionalSummary[1].countryCode, 'GB');
  assert.deepEqual(regionalSummary[1].stream, ['Disney+']);

  // Post-credits detection: positive only
  assert.deepEqual(detectPostCreditsSignals(['aftercreditsstinger', 'superhero']), {
    hasAfterCredits: true,
    hasDuringCredits: false,
  });
  assert.deepEqual(detectPostCreditsSignals(['drama', 'biopic']), {
    hasAfterCredits: false,
    hasDuringCredits: false,
  });

  const withFanOut = buildMovieQuickFactsAndFaq({
    title: 'Dune: Part Two',
    year: 2024,
    releaseDate: new Date('2024-03-01T00:00:00Z'),
    runtimeMinutes: 166,
    ageRating: 'PG-13',
    mpaaRating: 'PG-13',
    voteAverage: 8.2,
    voteCount: 6500,
    genres: ['Science Fiction', 'Adventure'],
    directors: ['Denis Villeneuve'],
    cast: [{ name: 'Timothée Chalamet', characterName: 'Paul Atreides' }],
    countries: ['United States'],
    languages: ['English'],
    hasActiveTrailer: true,
    providerNames: ['Netflix', 'Apple TV', 'Prime Video'],
    keywords: ['aftercreditsstinger', 'desert'],
    franchises: [{ name: 'Dune', slug: 'dune-collection' }],
    relatedTitles: ['Dune', 'Blade Runner 2049', 'Arrival'],
    budget: 190_000_000,
    revenue: 714_000_000,
    regionalSummary,
  });

  assert.equal(withFanOut.postCreditsLabel, 'Post-credits scene');
  assert.ok(withFanOut.faqs.some((f) => /post-credits scene/i.test(f.question)));
  assert.ok(withFanOut.faqs.some((f) => /part of a movie franchise/i.test(f.question)));
  assert.ok(withFanOut.faqs.some((f) => /similar to Dune: Part Two/i.test(f.question)));
  assert.ok(withFanOut.quickSummary.includes('$714M'));

  // Without stinger keywords, must NOT fabricate a post-credits FAQ
  const withoutStinger = buildMovieQuickFactsAndFaq({
    title: 'Past Lives',
    year: 2023,
    releaseDate: new Date('2023-06-02T00:00:00Z'),
    runtimeMinutes: 106,
    ageRating: 'PG-13',
    mpaaRating: 'PG-13',
    voteAverage: 7.8,
    voteCount: 2200,
    genres: ['Drama', 'Romance'],
    directors: ['Celine Song'],
    cast: [{ name: 'Greta Lee', characterName: 'Nora' }],
    countries: ['United States'],
    languages: ['English', 'Korean'],
    hasActiveTrailer: true,
    providerNames: [],
    keywords: ['childhood friends'],
  });
  assert.equal(withoutStinger.postCreditsLabel, null);
  assert.ok(!withoutStinger.faqs.some((f) => /post-credits/i.test(f.question)));

  const faqLd = buildFaqJsonLd('https://www.movieflix.site/movie/dune-part-two', withFanOut.faqs);
  assert.equal(faqLd?.inLanguage, 'en');
});

test('Franchise watch guide preserves chronological order, marathon totals, and upcoming FAQ', () => {
  const futureDate = new Date(Date.now() + 180 * 86_400_000).toISOString();
  const guide = buildFranchiseWatchGuide({
    title: 'Dune Collection',
    totalMovies: 3,
    movies: [
      {
        id: '3',
        title: 'Dune: Messiah',
        slug: 'dune-messiah',
        posterUrl: null,
        releaseDate: futureDate,
        runtimeMinutes: 150,
        voteAverage: null,
        mpaaRating: null,
      },
      {
        id: '2',
        title: 'Dune: Part Two',
        slug: 'dune-part-two',
        posterUrl: null,
        releaseDate: '2024-03-01',
        runtimeMinutes: 166,
        voteAverage: 8.2,
        mpaaRating: 'PG-13',
      },
      {
        id: '1',
        title: 'Dune',
        slug: 'dune-2021',
        posterUrl: null,
        releaseDate: '2021-10-22',
        runtimeMinutes: 155,
        voteAverage: 7.8,
        mpaaRating: 'PG-13',
      },
    ],
  });

  assertValidTitleBudget(guide.metaTitle, 'Franchise guide');
  assert.deepEqual(
    guide.chronologicalMovies.map((m) => m.id),
    ['1', '2', '3'],
  );
  assert.equal(guide.totalRuntimeMinutes, 471);
  assert.equal(guide.marathonLabel, '7h 51m');
  assert.ok(guide.quickAnswer.includes('7h 51m'));
  assert.equal(guide.upcomingMovie?.id, '3');
  assert.ok(guide.faqs.some((f) => /upcoming Dune movie/i.test(f.question)));
});

test('Movies-like guide stays concise and Anti-DMCA clean', () => {
  const source = {
    id: 'src',
    title: 'Inception',
    slug: 'inception',
    releaseDate: '2010-07-16',
    runtimeMinutes: 148,
    voteAverage: 8.4,
    voteCount: 35000,
    importQualityStatus: 'READY',
    genres: [{ genre: { name: 'Sci-Fi', slug: 'science-fiction' } }],
    keywords: [{ keyword: { name: 'dream' } }],
    directors: ['Christopher Nolan'],
  };
  const analyzed = [
    analyzeMovieSimilarity(source, {
      id: 'c1',
      title: 'Shutter Island',
      slug: 'shutter-island',
      posterUrl: null,
      releaseDate: '2010-02-19',
      runtimeMinutes: 138,
      mpaaRating: 'R',
      voteAverage: 8.2,
      genres: [{ genre: { name: 'Thriller', slug: 'thriller' } }],
      watchProviderLinks: [{ provider: { name: 'Netflix' } }],
    }),
  ];
  const guide = buildMoviesLikeGuideContent(source, analyzed);
  assertValidTitleBudget(guide.metaTitle, 'MoviesLike Inception');
  for (const faq of guide.faqs) {
    assert.ok(!/where (can i|to) (watch|stream)/i.test(faq.question), `DMCA phrase in FAQ: ${faq.question}`);
  }
});

test('Architecture invariants: real ISR unlocked, zero CLS ResponsiveDetails, llms-full, CSP opt-in & Anti-DMCA', () => {
  const rootLayout = fs.readFileSync(path.join(ROOT, 'src/app/layout.tsx'), 'utf8');
  assert.ok(
    !/export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/.test(rootLayout),
    'src/app/layout.tsx must not force-dynamic the entire app',
  );
  assert.ok(rootLayout.includes('https://i.ytimg.com'), 'layout.tsx must preconnect i.ytimg.com');

  const responsiveDetails = fs.readFileSync(
    path.join(ROOT, 'src/components/public/ResponsiveDetails.tsx'),
    'utf8',
  );
  assert.ok(
    responsiveDetails.includes('<details open'),
    'ResponsiveDetails must render open in SSR to avoid desktop CLS and hidden AI content',
  );
  assert.ok(
    !responsiveDetails.includes('useSyncExternalStore'),
    'ResponsiveDetails must not flip false->true after hydration',
  );

  const tonightPage = fs.readFileSync(path.join(ROOT, 'src/app/(public)/tonight/page.tsx'), 'utf8');
  assert.ok(
    !tonightPage.includes("'/tonight/opengraph-image'"),
    'tonight/page.tsx must not reference unhashed 404 /tonight/opengraph-image',
  );

  const personNotFound = fs.readFileSync(
    path.join(ROOT, 'src/app/(public)/person-not-found/page.tsx'),
    'utf8',
  );
  assert.ok(personNotFound.includes('notFound()'), 'person-not-found must return HTTP 404 via notFound()');

  const nextConfig = fs.readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8');
  assert.ok(nextConfig.includes('NEXT_PUBLIC_AD_CSP_ORIGINS'), 'next.config.ts must support opt-in ad CSP origins');
  assert.ok(nextConfig.includes('/llms-full.txt'), 'next.config.ts must advertise /llms-full.txt');
  assert.ok(nextConfig.includes('Cross-Origin-Resource-Policy'), 'next.config.ts must set CORP cross-origin');

  assert.ok(
    fs.existsSync(path.join(ROOT, 'src/app/llms-full.txt/route.ts')),
    'src/app/llms-full.txt/route.ts must exist',
  );

  // Anti-DMCA phrasing sweep across key content generators
  const checkedLibs = [
    'src/lib/movie-aeo.ts',
    'src/lib/movies-like.ts',
    'src/lib/franchise-guides.ts',
    'src/lib/runtime-guides.ts',
    'src/lib/studio-catalog.ts',
    'src/lib/theme-catalog.ts',
    'src/lib/programmatic-guides.ts',
  ];
  const bannedPatterns = [
    /\bwhere to watch\b/i,
    /\bwhere to stream\b/i,
    /\bwatch online\b/i,
    /\bwatch free\b/i,
    /\bfree movies\b/i,
    /\bWatchAction\b/,
  ];
  for (const rel of checkedLibs) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const pattern of bannedPatterns) {
      assert.ok(!pattern.test(content), `Banned Anti-DMCA pattern ${pattern} found in ${rel}`);
    }
  }

  // Ensure studio & theme catalogs still populated
  assert.ok(STUDIO_CATALOG.length >= 20);
  assert.ok(THEME_CATALOG.length >= 20);

  // Next.js 16 safety invariant: routes exporting generateStaticParams must NOT read searchParams
  // (otherwise runtime requests throw DYNAMIC_SERVER_USAGE 500).
  const walkPages = (dir: string): string[] => {
    const found: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) found.push(...walkPages(full));
      else if (entry.name === 'page.tsx') found.push(full);
    }
    return found;
  };
  for (const pageFile of walkPages(path.join(ROOT, 'src/app'))) {
    const src = fs.readFileSync(pageFile, 'utf8');
    if (/export\s+(?:async\s+)?function\s+generateStaticParams\b/.test(src)) {
      assert.ok(
        !/\bsearchParams\b/.test(src),
        `Next.js 16 ISR conflict: ${path.relative(ROOT, pageFile)} exports generateStaticParams AND reads searchParams`,
      );
    }
  }
});
