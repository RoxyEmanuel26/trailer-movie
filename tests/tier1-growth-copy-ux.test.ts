import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildTrailerThumbnailUrls, pickVideoSitemapThumbnailUrl, trailerSchema } from '../src/lib/trailer-schema';
import {
  buildMovieMetaDescription,
  buildMovieQuickFactsAndFaq,
  formatListWithAnd,
  indefiniteArticle,
} from '../src/lib/movie-aeo';
import { formatCountryWithArticle, buildStreamingTerritoryGuide } from '../src/lib/programmatic-guides';
import { buildWatchMetaTitle, paginatedMetadataTitle } from '../src/lib/seo-metadata';
import { normalizeMetaDescription } from '../src/lib/site-config';
import { getDirectWatchUrl } from '../src/components/movie/dynamic/WatchProviders';
import { STREAMING_CATALOG, getStreamingCatalogItem, matchStreamingCatalogSlug } from '../src/lib/streaming-catalog';
import { STUDIO_CATALOG, getStudioBySlug } from '../src/lib/studio-catalog';
import { THEME_CATALOG, getThemeBySlug } from '../src/lib/theme-catalog';
import { RUNTIME_GUIDES } from '../src/lib/runtime-guides';
import { POPULAR_CATALOG } from '../src/lib/public-catalog';
import {
  ENGLISH_TIER1_HREFLANG_BY_COUNTRY,
  getTier1StreamingTerritoryBySlug,
  isTier1MultiCountryPlatform,
} from '../src/lib/tier1-geo';
import {
  getSitemapMaxMovies,
  getSitemapMaxMoviesLike,
  getSitemapMaxPeople,
} from '../src/lib/seo-indexability';
import { SITEMAP_SNAPSHOT_VERSION } from '../src/lib/sitemap-cache';
import {
  AD_SLOT_FORMAT,
  getAllowedAdCspOrigins,
  getRuntimeAdConfig,
  normalizeSafeAdScriptUrl,
  resolveBannerKey,
  resolveNativeContainerId,
} from '../src/lib/ad-config';
import {
  pickDeduplicatedVisual,
  resolveOptionalCustomHubCover,
} from '../src/lib/services/HubVisualService';
import {
  formatUpcomingMonthName,
  parseUpcomingMonthSlug,
  upcomingMonthPath,
} from '../src/lib/upcoming-guides';

const ROOT = process.cwd();
const FORBIDDEN_ANTI_DMCA_RE = /\b(where to watch|where to stream|watch online|watch free|free streaming)\b/i;

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Tier-1 Growth, Copywriting, Video SEO & Full-Site UX Regressions', () => {
  it('passes 100% Anti-DMCA phrasing sweep across entire src/ directory', () => {
    const files = walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx']);
    assert.ok(files.length > 50, 'Expected to scan src/ files');
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const match = content.match(FORBIDDEN_ANTI_DMCA_RE);
      assert.equal(
        match,
        null,
        `Forbidden Anti-DMCA phrasing "${match?.[0]}" found in ${path.relative(ROOT, file)}`,
      );
    }
  });

  it('builds 16:9 HD thumbnail chains for VideoObject and Video Sitemap', () => {
    const urls = buildTrailerThumbnailUrls({
      videoId: 'dQw4w9WgXcQ',
      backdropUrl: 'https://image.tmdb.org/t/p/original/abc123.jpg',
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    });
    assert.equal(urls[0], 'https://image.tmdb.org/t/p/w1280/abc123.jpg');
    assert.equal(urls[1], 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg');
    assert.equal(urls[2], 'https://i.ytimg.com/vi/dQw4w9WgXcQ/sddefault.jpg');
    assert.equal(urls[3], 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    const sitemapThumb = pickVideoSitemapThumbnailUrl({
      videoId: 'dQw4w9WgXcQ',
      backdropUrl: null,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    });
    assert.equal(sitemapThumb, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg');

    const node = trailerSchema({
      id: 'https://www.movieflix.site/movie/test#trailer',
      aboutId: 'https://www.movieflix.site/movie/test#movie',
      videoId: 'dQw4w9WgXcQ',
      movieTitle: 'Test Movie',
      year: 2026,
      title: 'Official Trailer',
      description: 'Test trailer description',
      backdropUrl: 'https://image.tmdb.org/t/p/original/abc123.jpg',
    });
    assert.ok(node);
    assert.equal(node['@id'], 'https://www.movieflix.site/movie/test#trailer');
    assert.deepEqual(node.about, { '@id': 'https://www.movieflix.site/movie/test#movie' });
    assert.equal(node.thumbnailUrl[0], 'https://image.tmdb.org/t/p/w1280/abc123.jpg');
  });

  it('enforces grammar helpers, country articles, <= 155 meta descriptions & <= 48 watch titles', () => {
    assert.equal(indefiniteArticle('Action'), 'an');
    assert.equal(indefiniteArticle('8.4/10'), 'an');
    assert.equal(indefiniteArticle('R-rated'), 'an');
    assert.equal(indefiniteArticle('PG-13'), 'a');
    assert.equal(indefiniteArticle('Comedy'), 'a');

    assert.equal(formatListWithAnd(['A']), 'A');
    assert.equal(formatListWithAnd(['A', 'B']), 'A and B');
    assert.equal(formatListWithAnd(['A', 'B', 'C']), 'A, B, and C');

    assert.equal(formatCountryWithArticle('United States'), 'the United States');
    assert.equal(formatCountryWithArticle('United Kingdom'), 'the United Kingdom');
    assert.equal(formatCountryWithArticle('Netherlands'), 'the Netherlands');
    assert.equal(formatCountryWithArticle('United Arab Emirates'), 'the United Arab Emirates');
    assert.equal(formatCountryWithArticle('Canada'), 'Canada');
    assert.equal(formatCountryWithArticle('Japan'), 'Japan');

    const longDesc = normalizeMetaDescription(
      'This is an intentionally long movie description with plenty of details about plot, characters, cinematography, international theatrical distribution, and streaming availability across Tier-1 countries.',
      'Fallback description',
    );
    assert.ok(longDesc.length <= 155, `Expected <= 155 chars, got ${longDesc.length}`);

    const movieMetaDesc = buildMovieMetaDescription({
      title: 'Dune: Part Two',
      year: 2024,
      runtimeMinutes: 166,
      voteAverage: 8.2,
      voteCount: 6500,
      leadCast: 'Timothée Chalamet',
      topProviders: ['Max', 'Prime Video'],
      synopsis: 'Follow the mythic journey of Paul Atreides as he unites with Chani and the Fremen.',
    });
    assert.ok(movieMetaDesc.length <= 155, `movieMetaDesc > 155 (${movieMetaDesc.length}): ${movieMetaDesc}`);
    assert.equal(FORBIDDEN_ANTI_DMCA_RE.test(movieMetaDesc), false);

    const noStreamTitle = buildWatchMetaTitle('Past Lives', 2023, { hasStreaming: false });
    assert.ok(noStreamTitle.length <= 48);
    assert.ok(!noStreamTitle.includes('Streaming'));

    const page2Title = paginatedMetadataTitle('Best Movies on Netflix UK (2026)', '/streaming/netflix/in/uk?page=2');
    assert.ok(page2Title.length <= 48, `page2Title > 48: "${page2Title}"`);
    assert.ok(!page2Title.includes('—'), 'Paginated title should not use em-dash');

    const aeo = buildMovieQuickFactsAndFaq({
      title: 'Alien',
      year: 1979,
      releaseDate: new Date('1979-05-25T00:00:00Z'),
      runtimeMinutes: 117,
      ageRating: 'R',
      mpaaRating: 'R',
      voteAverage: 8.2,
      voteCount: 14000,
      genres: ['Action', 'Horror'],
      directors: ['Ridley Scott'],
      cast: [{ name: 'Sigourney Weaver', characterName: 'Ripley' }],
      countries: ['United States'],
      languages: ['English'],
      hasActiveTrailer: true,
      providerNames: ['Hulu'],
      budget: 11_000_000,
      revenue: 104_000_000,
    });
    assert.ok(!/\ba Action\b/i.test(aeo.quickSummary), `Bad article in quickSummary: ${aeo.quickSummary}`);
    assert.ok(!/\ba 8\.2\b/i.test(aeo.quickSummary), `Bad article before 8.2: ${aeo.quickSummary}`);
    assert.ok(
      aeo.faqs.some((f) => f.answer.includes('9.5x')),
      `Expected ROI multiple in box office FAQ: ${JSON.stringify(aeo.faqs)}`,
    );
  });

  it('includes expanded Tier-1 platforms, studios, themes, runtime/MPAA hubs, Box Office & monthly upcoming helpers', () => {
    for (const slug of ['shudder', 'bbc-iplayer', 'itvx', 'channel-4', 'criterion-channel', 'amc-plus', 'starz', 'mgm-plus']) {
      assert.ok(getStreamingCatalogItem(slug), `Missing new Tier-1 streaming platform: ${slug}`);
    }
    assert.equal(matchStreamingCatalogSlug('BBC iPlayer'), 'bbc-iplayer');
    assert.equal(matchStreamingCatalogSlug('Shudder'), 'shudder');
    assert.equal(isTier1MultiCountryPlatform('tubi'), true);
    assert.equal(isTier1MultiCountryPlatform('pluto-tv'), true);
    assert.equal(isTier1MultiCountryPlatform('mubi'), true);
    assert.equal(isTier1MultiCountryPlatform('sky'), true);

    assert.equal(Object.keys(ENGLISH_TIER1_HREFLANG_BY_COUNTRY).length, 6);
    assert.equal(ENGLISH_TIER1_HREFLANG_BY_COUNTRY.GB, 'en-GB');
    assert.equal(ENGLISH_TIER1_HREFLANG_BY_COUNTRY.US, 'en-US');

    for (const slug of ['studio-ghibli', 'illumination', 'new-line-cinema', 'syncopy', 'dc-studios', 'mappa', 'ufotable']) {
      assert.ok(getStudioBySlug(slug), `Missing new studio: ${slug}`);
    }
    assert.ok(STUDIO_CATALOG.length >= 30);

    for (const slug of ['halloween', 'cult-classics', 'feel-good', 'date-night', 'disaster', 'courtroom-drama']) {
      assert.ok(getThemeBySlug(slug), `Missing new theme: ${slug}`);
    }
    assert.ok(THEME_CATALOG.length >= 26);

    for (const slug of ['under-90-minutes', 'under-2-hours', 'over-150-minutes', 'pg-13', 'r-rated', 'family-friendly'] as const) {
      assert.ok(RUNTIME_GUIDES[slug], `Missing runtime/MPAA guide: ${slug}`);
    }

    assert.ok(
      POPULAR_CATALOG.some((item) => item.slug === 'highest-grossing'),
      'POPULAR_CATALOG must include highest-grossing box office chart',
    );

    assert.equal(parseUpcomingMonthSlug('december'), 12);
    assert.equal(formatUpcomingMonthName(12), 'December');
    assert.equal(upcomingMonthPath(2026, 12), '/upcoming/2026/december');
  });

  it('routes Amazon/Viu/Catchplay watch links by regional countryCode & exposes Sitemap v8 caps', () => {
    assert.ok(getDirectWatchUrl('Prime Video', 'Dune', 'GB').startsWith('https://www.amazon.co.uk/'));
    assert.ok(getDirectWatchUrl('Prime Video', 'Dune', 'DE').startsWith('https://www.amazon.de/'));
    assert.ok(getDirectWatchUrl('Prime Video', 'Dune', 'JP').startsWith('https://www.amazon.co.jp/'));
    assert.ok(getDirectWatchUrl('Prime Video', 'Dune', 'CA').startsWith('https://www.amazon.ca/'));
    assert.ok(getDirectWatchUrl('Prime Video', 'Dune', 'AU').startsWith('https://www.amazon.com.au/'));
    assert.ok(!getDirectWatchUrl('Viu', 'Parasite', 'SG').includes('/ott/id/'));
    assert.ok(!getDirectWatchUrl('Catchplay+', 'Parasite', 'SG').includes('/id/'));

    assert.equal(SITEMAP_SNAPSHOT_VERSION, 'v8');
    assert.equal(getSitemapMaxMovies(), 0);
    assert.equal(getSitemapMaxPeople(), 0);
    assert.equal(getSitemapMaxMoviesLike(), 0);

    const netflix = getStreamingCatalogItem('netflix')!;
    const us = getTier1StreamingTerritoryBySlug('us')!;
    const usGuide = buildStreamingTerritoryGuide(
      netflix,
      us,
      { total: 1200, earliestYear: 1970, latestYear: 2026, dominantGenres: [{ name: 'Drama', count: 400 }], highlights: [] },
      1200,
      1,
    );
    assert.ok(usGuide.heading.includes('in the United States'), `Missing "the" article: ${usGuide.heading}`);
    assert.ok(Boolean(usGuide.quickAnswer), 'Territory guide must provide quickAnswer');
  });

  it('ships new Tier-1 hubs and preserves Peacock 404 fix in llms-full.txt', () => {
    for (const rel of [
      'src/app/(public)/in-theaters/page.tsx',
      'src/app/(public)/upcoming/[year]/[month]/page.tsx',
      'src/app/(public)/stats/page.tsx',
      'src/app/(public)/movies/over-150-minutes/page.tsx',
      'src/app/(public)/movies/pg-13/page.tsx',
      'src/app/(public)/movies/r-rated/page.tsx',
      'src/app/(public)/movies/family-friendly/page.tsx',
      'src/components/public/QuickTrailerModalProvider.tsx',
      'src/components/public/LazyToaster.tsx',
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing expected route/component: ${rel}`);
    }

    const llmsFull = fs.readFileSync(path.join(ROOT, 'src/app/llms-full.txt/route.ts'), 'utf8');
    assert.ok(!llmsFull.includes('/streaming/peacock/in/us'), 'llms-full.txt must not emit broken /streaming/peacock/in/us 404');
    assert.ok(llmsFull.includes('/in-theaters'), 'llms-full.txt must include /in-theaters');
    assert.ok(llmsFull.includes('/stats'), 'llms-full.txt must include /stats');

    const moviePage = fs.readFileSync(path.join(ROOT, 'src/app/(public)/movie/[slug]/page.tsx'), 'utf8');
    assert.ok(moviePage.includes('primaryVideoGraphNode'), 'movie page must emit top-level @graph VideoObject');
  });

  it('enforces Adsterra runtime config safety, CSP split, and zero hidden/duplicate slot rules', () => {
    // 1. Safe URL normalization accepts HTTPS and protocol-relative //, rejects unsafe schemes
    assert.equal(
      normalizeSafeAdScriptUrl('//pl123456.effectivegatecpm.com/abcdef123456/invoke.js'),
      'https://pl123456.effectivegatecpm.com/abcdef123456/invoke.js',
    );
    assert.equal(normalizeSafeAdScriptUrl('http://insecure.example/invoke.js'), null);
    assert.equal(normalizeSafeAdScriptUrl('javascript:alert(1)'), null);

    // 2. Key & containerId extraction from invoke.js URLs
    assert.equal(
      resolveBannerKey('', 'https://www.highperformanceformat.com/1234567890abcdef/invoke.js'),
      '1234567890abcdef',
    );
    assert.equal(
      resolveBannerKey('', 'https://bancadeltempoidea.org/22/fdfe28fc2cd5e71f5709556ee6d86a71'),
      'fdfe28fc2cd5e71f5709556ee6d86a71',
    );
    assert.equal(
      resolveNativeContainerId('', 'https://pl123456.effectivegatecpm.com/abcdef123456/invoke.js'),
      'container-abcdef123456',
    );
    assert.equal(
      resolveNativeContainerId('', 'https://bancadeltempoidea.org/21/8cbef193d45c01b010153629b20cf10c'),
      'container-8cbef193d45c01b010153629b20cf10c',
    );

    // 3. Runtime config + auto CSP origin extraction
    const envMock = {
      ADS_ENABLED: 'true',
      AD_CSP_ORIGINS: 'https://extra-cdn.example',
      AD_NATIVE_SCRIPT_URL: '//pl999.effectivegatecpm.com/abc123456789/invoke.js',
      AD_NATIVE_CONTAINER_ID: 'container-abc123456789',
      AD_BANNER_DESKTOP_SCRIPT_URL: '//www.highperformanceformat.com/desk12345678/invoke.js',
      AD_BANNER_MOBILE_SCRIPT_URL: '//www.highperformanceformat.com/mob123456789/invoke.js',
    };
    const cfg = getRuntimeAdConfig(envMock);
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.nativeUnit?.containerId, 'container-abc123456789');
    assert.equal(cfg.desktopBanner?.key, 'desk12345678');
    assert.equal(cfg.desktopBanner?.width, 728);
    assert.equal(cfg.desktopBanner?.height, 90);
    assert.equal(cfg.mobileBanner?.key, 'mob123456789');
    assert.equal(cfg.mobileBanner?.width, 300);
    assert.equal(cfg.mobileBanner?.height, 250);

    const origins = getAllowedAdCspOrigins(envMock);
    assert.ok(origins.includes('https://extra-cdn.example'));
    assert.ok(origins.includes('https://pl999.effectivegatecpm.com'));
    assert.ok(origins.includes('https://www.highperformanceformat.com'));

    // 4. Slot format invariants: max 1 banner + 1 native on any multi-slot page
    assert.equal(AD_SLOT_FORMAT.movie_mid, 'banner');
    assert.equal(AD_SLOT_FORMAT.movie_bottom, 'native');
    assert.equal(AD_SLOT_FORMAT.catalog_mid, 'banner');
    assert.equal(AD_SLOT_FORMAT.catalog_bottom, 'native');
    assert.equal(AD_SLOT_FORMAT.guide_mid, 'native');
    assert.equal(AD_SLOT_FORMAT.tonight_bottom, 'banner');
    assert.equal(AD_SLOT_FORMAT.home_mid, 'native');

    // 5. CSP split & standalone packaging wiring
    const nextConfigSrc = fs.readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8');
    assert.ok(nextConfigSrc.includes('strictCsp'), 'next.config.ts must isolate strictCsp for admin/login/embed');
    assert.ok(nextConfigSrc.includes('publicCsp'), 'next.config.ts must define publicCsp');
    const packSrc = fs.readFileSync(path.join(ROOT, 'scripts/package-standalone.ts'), 'utf8');
    assert.ok(packSrc.includes('src/lib/ad-config.ts'), 'package-standalone.ts must include src/lib/ad-config.ts');

    // 6. Ad-free safe zones must never render <AdSlot
    for (const safeZone of [
      'src/app/(public)/[info]/page.tsx',
      'src/app/(public)/watchlist/page.tsx',
      'src/app/embed/movie/[slug]/page.tsx',
    ]) {
      const content = fs.readFileSync(path.join(ROOT, safeZone), 'utf8');
      assert.ok(!content.includes('AdSlot'), `Ad-free safe zone ${safeZone} must not render AdSlot`);
    }
  });

  it('deduplicates hub card visuals, guards custom cover slugs, and enforces minimalist-ui invariants', () => {
    const used = new Set<string>();
    const sample = [
      { id: 'm1', title: 'Dune: Part Two', backdropUrl: 'https://image.tmdb.org/t/p/w1280/dune.jpg', posterUrl: 'https://image.tmdb.org/t/p/w500/p1.jpg' },
      { id: 'm2', title: 'Oppenheimer', backdropUrl: 'https://image.tmdb.org/t/p/w1280/opp.jpg', posterUrl: 'https://image.tmdb.org/t/p/w500/p2.jpg' },
      { id: 'm3', title: 'Arrival', backdropUrl: 'https://image.tmdb.org/t/p/w1280/arr.jpg', posterUrl: 'https://image.tmdb.org/t/p/w500/p3.jpg' },
    ];
    const first = pickDeduplicatedVisual(sample, used, { posterCount: 3 });
    const second = pickDeduplicatedVisual(sample, used, { posterCount: 2 });
    const empty = pickDeduplicatedVisual([], used);
    const custom = pickDeduplicatedVisual(sample, used, { customOverrideUrl: '/hubs/genres/action.webp' });

    assert.equal(first.backdropUrl, 'https://image.tmdb.org/t/p/w1280/dune.jpg');
    assert.equal(first.posterStrip.length, 3);
    assert.equal(second.backdropUrl, 'https://image.tmdb.org/t/p/w1280/opp.jpg');
    assert.equal(second.featuredTitle, 'Oppenheimer');
    assert.equal(empty.backdropUrl, null);
    assert.equal(custom.backdropUrl, '/hubs/genres/action.webp');

    // Path traversal guard on optional custom covers
    assert.equal(resolveOptionalCustomHubCover('genres', '../etc/passwd'), null);
    assert.equal(resolveOptionalCustomHubCover('genres', 'nonexistent-slug-xyz'), null);

    // Minimalist-UI invariants on EditorialHubCard & all 7 hub pages
    const cardSrc = fs.readFileSync(path.join(ROOT, 'src/components/public/EditorialHubCard.tsx'), 'utf8');
    assert.ok(!cardSrc.includes('lucide-react'), 'EditorialHubCard must use bespoke geometric SVG primitives instead of lucide-react');
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(cardSrc), 'EditorialHubCard must not contain emojis');

    for (const hubPath of [
      'src/app/(public)/genres/page.tsx',
      'src/app/(public)/popular/page.tsx',
      'src/app/(public)/countries/page.tsx',
      'src/app/(public)/years/page.tsx',
      'src/app/(public)/streaming/page.tsx',
      'src/app/(public)/themes/page.tsx',
      'src/app/(public)/studios/page.tsx',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, hubPath), 'utf8');
      assert.ok(src.includes('HubVisualService'), `${hubPath} must hydrate real visual cards via HubVisualService`);
      assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(src), `${hubPath} must not contain emojis`);
    }

    const popularSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/popular/page.tsx'), 'utf8');
    assert.ok(popularSrc.includes('highestGrossing'), '/popular must populate highest-grossing movie count');
    assert.ok(popularSrc.includes('bento-5'), '/popular must use balanced bento-5 layout without empty 6th slot');
  });

  it('enforces homepage bottom showcase minimalist-ui invariants and preserves all 62 SEO links', () => {
    // Path traversal guard for the new 'home' custom cover folder
    assert.equal(resolveOptionalCustomHubCover('home', '../etc/passwd'), null);
    assert.equal(resolveOptionalCustomHubCover('home', 'nonexistent-home-slot'), null);

    const showcaseSrc = fs.readFileSync(path.join(ROOT, 'src/components/public/HomeBottomShowcase.tsx'), 'utf8');
    assert.ok(!showcaseSrc.includes('lucide-react'), 'HomeBottomShowcase must use bespoke geometric SVGs instead of lucide-react');
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(showcaseSrc), 'HomeBottomShowcase must not contain emojis');
    assert.ok(showcaseSrc.includes('DataReportIllustration'), 'HomeBottomShowcase must include bespoke SVG chart for /stats');
    assert.ok(showcaseSrc.includes('isTonightFan'), 'HomeBottomShowcase must include 3-poster fan card for /tonight');

    // Verify all 20 streaming links, 16 studios, 16 themes, and 10 directory links remain intact
    for (const href of [
      '/streaming/netflix/in/us',
      '/streaming/netflix/in/uk',
      '/streaming/netflix/in/canada',
      '/streaming/netflix/in/australia',
      '/streaming/prime-video/in/us',
      '/streaming/prime-video/in/uk',
      '/streaming/disney-plus/in/us',
      '/streaming/disney-plus/in/uk',
      '/streaming/max/in/us',
      '/streaming/netflix/in/germany',
      '/streaming/netflix/in/france',
      '/streaming/netflix/in/spain',
      '/streaming/netflix/in/japan',
      '/streaming/netflix/in/south-korea',
      '/streaming/sky',
      '/streaming/bbc-iplayer',
      '/streaming/shudder',
      '/streaming/u-next',
      '/streaming/watcha',
      '/streaming/viaplay',
      '/in-theaters',
      '/popular/trending',
      '/upcoming',
      '/tonight',
      '/collections',
      '/studios',
      '/themes',
      '/movies/under-90-minutes',
      '/streaming',
      '/stats',
    ]) {
      assert.ok(showcaseSrc.includes(`'${href}'`), `HomeBottomShowcase missing SEO link: ${href}`);
    }

    for (const studioSlug of [
      'a24', 'studio-ghibli', 'blumhouse', 'marvel-studios',
      'pixar', 'syncopy', 'warner-bros', 'universal-pictures',
      'bbc-film', 'studiocanal', 'film4', 'working-title-films',
      'toho', 'cj-enm', 'mappa', 'neon',
    ]) {
      assert.ok(showcaseSrc.includes(`'${studioSlug}'`), `HomeBottomShowcase missing studio slug: ${studioSlug}`);
    }

    for (const themeSlug of [
      'halloween', 'christmas', 'plot-twist', 'anime',
      'based-on-true-story', 'based-on-a-book', 'time-travel', 'cult-classics',
      'found-footage', 'psychological-thriller', 'feel-good', 'date-night',
      'heist', 'dystopian', 'disaster', 'cyberpunk',
    ]) {
      assert.ok(showcaseSrc.includes(`'${themeSlug}'`), `HomeBottomShowcase missing theme slug: ${themeSlug}`);
    }

    const homePageSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/page.tsx'), 'utf8');
    assert.ok(homePageSrc.includes('HubVisualService.getHomepageBottomVisuals'), 'HomePage must hydrate visuals via HubVisualService.getHomepageBottomVisuals');
    assert.ok(homePageSrc.includes('<HomeBottomShowcase'), 'HomePage must render <HomeBottomShowcase');
    assert.ok(homePageSrc.includes('<AdSlot slot="home_mid" />'), 'HomePage must preserve <AdSlot slot="home_mid" />');
  });
});
