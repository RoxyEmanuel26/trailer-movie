import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildStreamingHreflangAlternates } from '../src/lib/streaming-hreflang';
import { absoluteUrl, siteConfig } from '../src/lib/site-config';
import { buildRuntimeCspHeader } from '../src/lib/security/csp';
import { trailerSchema, pickVideoSitemapThumbnailUrl } from '../src/lib/trailer-schema';
import { serializeSitemap } from '../src/lib/sitemap-xml';
import {
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  stripBrandSuffix,
  truncateTitleWordBoundary,
} from '../src/lib/seo-metadata';
import tmdbImageLoader from '../src/lib/tmdb-image-loader';
import { getThemeBySlug, getSeasonalSpotlightTheme } from '../src/lib/theme-catalog';
import { normalizeProviderName, matchStreamingCatalogSlug } from '../src/lib/streaming-catalog';
import {
  AD_SUPPORTED_TERRITORIES,
  buildAdSupportedHreflangAlternates,
  isTopTier1StreamingPlatform,
  parseAnnualHubYear,
} from '../src/lib/tier1-hubs';
import { coreIndexNowPaths } from '../src/lib/indexnow';
import { isAllowedRevalidationPath } from '../src/lib/revalidation';

const ROOT = path.resolve(process.cwd());

test('Wave 1: Reciprocal hreflang, runtime CSP, RSC CDN no-store, hot movies-0 shard, /sitemaps/fresh & pure Server Component Pagination', () => {
  const territoryGuides = [
    { streamingSlug: 'netflix', countryCode: 'US', count: 500 },
    { streamingSlug: 'netflix', countryCode: 'GB', count: 480 },
    { streamingSlug: 'netflix', countryCode: 'CA', count: 420 },
    { streamingSlug: 'netflix', countryCode: 'AU', count: 410 },
  ];
  const baseAlternates = buildStreamingHreflangAlternates('netflix', territoryGuides);
  const usAlternates = buildStreamingHreflangAlternates('netflix', territoryGuides, 'US');
  assert.deepEqual(baseAlternates, usAlternates, 'hreflang map must be 100% reciprocal & identical between base and territory pages');
  assert.equal(baseAlternates?.['x-default'], absoluteUrl('/streaming/netflix'));
  assert.equal(baseAlternates?.['en-US'], absoluteUrl('/streaming/netflix/in/us'));
  assert.equal(baseAlternates?.['en-GB'], absoluteUrl('/streaming/netflix/in/uk'));

  // Runtime CSP switches dynamically on ADS_ENABLED while isolating /admin, /login, /embed
  const noAdsCsp = buildRuntimeCspHeader('/movies', { ADS_ENABLED: 'false' });
  const adsPublicCsp = buildRuntimeCspHeader('/movies', {
    ADS_ENABLED: 'true',
    NEXT_PUBLIC_AD_CSP_ORIGINS: 'https://bancadeltempoidea.org',
  });
  const adsAdminCsp = buildRuntimeCspHeader('/admin', {
    ADS_ENABLED: 'true',
    NEXT_PUBLIC_AD_CSP_ORIGINS: 'https://bancadeltempoidea.org',
  });
  const embedCsp = buildRuntimeCspHeader('/embed/movie/dune-1', { ADS_ENABLED: 'true' });
  assert.ok(!noAdsCsp.includes('bancadeltempoidea.org'));
  assert.ok(adsPublicCsp.includes('https://bancadeltempoidea.org'));
  assert.ok(!adsAdminCsp.includes('bancadeltempoidea.org'));
  assert.ok(embedCsp.includes('frame-ancestors *'));
  assert.ok(!embedCsp.includes('bancadeltempoidea.org'));

  // Server RSC no-store + hot shard movies-0 & /sitemaps/fresh
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(serverSrc, /if \(isRsc\)/);
  assert.match(serverSrc, /Cloudflare-CDN-Cache-Control['"],\s*'no-store'/);
  assert.match(serverSrc, /movieShards\[0\]/);
  assert.match(serverSrc, /\/sitemaps\/fresh/);

  // robots.ts blocks /embed/
  const robotsSrc = fs.readFileSync(path.join(ROOT, 'src/app/robots.ts'), 'utf8');
  assert.ok(robotsSrc.includes("'/embed/'"));

  // Pagination.tsx is a pure Server Component with explicit basePath & zero useSearchParams
  const paginationSrc = fs.readFileSync(path.join(ROOT, 'src/components/public/Pagination.tsx'), 'utf8');
  assert.ok(!paginationSrc.includes("'use client'"), 'Pagination.tsx must be a pure Server Component');
  assert.ok(!paginationSrc.includes('useSearchParams'), 'Pagination.tsx must not echo arbitrary URL query params');
  assert.ok(!paginationSrc.includes('jumpEndPage'), 'Pagination.tsx must not emit deep Page-1 jump-to-25 crawl traps');

  // Video sitemap XML emits family_friendly and duration cleanly and never emits 404-prone maxresdefault.jpg
  assert.equal(
    pickVideoSitemapThumbnailUrl({
      videoId: 'YoHD9XEInc0',
      backdropUrl: null,
      thumbnailUrl: 'https://img.youtube.com/vi/YoHD9XEInc0/maxresdefault.jpg',
    }),
    'https://i.ytimg.com/vi/YoHD9XEInc0/hqdefault.jpg',
  );
  const xml = serializeSitemap([
    {
      url: 'https://www.movieflix.site/movie/inception-27205',
      video: {
        thumbnailLoc: pickVideoSitemapThumbnailUrl({ videoId: 'YoHD9XEInc0' }),
        title: 'Inception Official Trailer',
        description: 'Official trailer for Inception.',
        playerLoc: 'https://www.youtube.com/embed/YoHD9XEInc0',
        duration: 148,
        familyFriendly: true,
      },
    },
  ]);
  assert.ok(xml.includes('<video:duration>148</video:duration>'));
  assert.ok(xml.includes('<video:family_friendly>yes</video:family_friendly>'));
  assert.ok(xml.includes('/hqdefault.jpg'));
});

test('Wave 2: VideoObject omits YouTube HTML contentUrl, zero duplicate #trailer @id, global Organization/WebSite & Dataset export', () => {
  const video = trailerSchema({
    id: 'https://www.movieflix.site/movie/dune-438631#trailer',
    aboutId: 'https://www.movieflix.site/movie/dune-438631#movie',
    videoId: '8g18jFHCLXk',
    movieTitle: 'Dune',
    year: 2021,
    title: 'Official Trailer',
    description: 'Official trailer for Dune (2021).',
    durationSeconds: 185,
    isFamilyFriendly: true,
    inLanguage: 'en',
  });
  assert.ok(video);
  assert.equal('contentUrl' in video, false, 'VideoObject must NOT set contentUrl to a YouTube HTML watch page');
  assert.equal(video.embedUrl, 'https://www.youtube.com/embed/8g18jFHCLXk');
  assert.equal(video.url, 'https://www.youtube.com/watch?v=8g18jFHCLXk');

  const org = buildOrganizationJsonLd();
  assert.equal(org.foundingDate, '2025');
  assert.equal(org.knowsLanguage, 'en');
  assert.ok(Array.isArray(org.areaServed) && org.areaServed.includes('US'));
  assert.equal(org.logo['@id'], `${siteConfig.url}#logo`);

  const website = buildWebSiteJsonLd();
  assert.equal(website['@type'], 'WebSite');
  assert.equal(website.potentialAction.target['@type'], 'EntryPoint');

  // Public layout emits global entity graph
  const publicLayoutSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/layout.tsx'), 'utf8');
  assert.ok(publicLayoutSrc.includes('buildOrganizationJsonLd()'));
  assert.ok(publicLayoutSrc.includes('buildWebSiteJsonLd()'));

  // Movie page references trailers by @id and emits each VideoObject once
  const moviePageSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/movie/[slug]/page.tsx'), 'utf8');
  assert.ok(moviePageSrc.includes('resolvedTrailerRefs'));
  assert.ok(moviePageSrc.includes('...resolvedVideoGraphNodes'));

  // Stats page emits Dataset license, temporalCoverage, spatialCoverage, and DataDownload API
  const statsPageSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/stats/page.tsx'), 'utf8');
  assert.ok(statsPageSrc.includes('https://creativecommons.org/licenses/by/4.0/'));
  assert.ok(statsPageSrc.includes('DataDownload'));
  assert.ok(statsPageSrc.includes('/api/stats/dataset'));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/app/api/stats/dataset/route.ts')));
});

test('Wave 3: CWV — zero ?w=&q= cache-busting, single LCP fetchPriority=high, zero Sentry Replay, delegated quick-trailer', () => {
  const tmdbUrl = tmdbImageLoader({
    src: 'https://image.tmdb.org/t/p/original/abc.jpg',
    width: 780,
    quality: 75,
  });
  assert.equal(tmdbUrl, 'https://image.tmdb.org/t/p/w780/abc.jpg');
  assert.ok(!tmdbUrl.includes('?w='), 'TMDB image URL must not append cache-busting ?w=&q= params');

  const svgUrl = tmdbImageLoader({ src: '/brand/tmdb-logo.svg', width: 92, quality: 75 });
  assert.equal(svgUrl, '/brand/tmdb-logo.svg');

  const sentrySrc = fs.readFileSync(path.join(ROOT, 'sentry.client.config.ts'), 'utf8');
  assert.ok(!sentrySrc.includes('replayIntegration'), 'Sentry Replay/rrweb must not bloat public client bundle');

  const watchlistBtnSrc = fs.readFileSync(path.join(ROOT, 'src/components/public/WatchlistButton.tsx'), 'utf8');
  assert.ok(!watchlistBtnSrc.includes("from 'sonner'"), 'WatchlistButton must lazy-import sonner on click');
  assert.ok(watchlistBtnSrc.includes("import('sonner')"));

  const movieCardSrc = fs.readFileSync(path.join(ROOT, 'src/components/public/MovieCard.tsx'), 'utf8');
  assert.ok(movieCardSrc.includes('data-quick-trailer='), 'MovieCard must render pure SSR quick-trailer button');
  assert.ok(movieCardSrc.includes('fetchPriority='));

  const adSlotSrc = fs.readFileSync(path.join(ROOT, 'src/components/monetization/AdSlot.tsx'), 'utf8');
  assert.ok(adSlotSrc.includes('hidden md:flex'));
  assert.ok(adSlotSrc.includes('[contain:layout_style]'));
});

test('Wave 4 & 5: Fixed Theme keyword IDs, shared provider normalizer, brand suffix guard, anti-DMCA micro-cleanups & internal link mesh', () => {
  const disaster = getThemeBySlug('disaster');
  assert.ok(disaster);
  assert.ok(!disaster.keywordTmdbIds.includes(9748), 'disaster theme must not contain revenge keyword 9748');

  const courtroom = getThemeBySlug('courtroom-drama');
  assert.ok(courtroom);
  assert.ok(!courtroom.keywordTmdbIds.includes(10051), 'courtroom-drama must not contain heist keyword 10051');
  assert.ok(!courtroom.keywordTmdbIds.includes(6149), 'courtroom-drama must not contain police keyword 6149');

  const feelGood = getThemeBySlug('feel-good');
  assert.ok(feelGood);
  assert.ok(!feelGood.keywordTmdbIds.includes(10683), 'feel-good must not duplicate coming-of-age keyword 10683');

  assert.ok(getThemeBySlug('post-credits-scenes'), 'post-credits-scenes theme must exist');
  assert.ok(getThemeBySlug('artificial-intelligence'), 'artificial-intelligence theme must exist');
  assert.ok(getThemeBySlug('biopic'), 'biopic theme must exist');
  assert.equal(getSeasonalSpotlightTheme(10).slug, 'halloween');
  assert.equal(getSeasonalSpotlightTheme(12).slug, 'christmas');

  assert.equal(normalizeProviderName('Netflix Standard with Ads'), 'Netflix');
  assert.equal(normalizeProviderName('BBC iPlayer'), 'BBC iPlayer');
  assert.equal(matchStreamingCatalogSlug('BBC iPlayer'), 'bbc-iplayer');
  assert.equal(matchStreamingCatalogSlug('Amazon Prime Video with Ads'), 'prime-video');

  assert.equal(stripBrandSuffix('Best Action Movies | MovieFlix'), 'Best Action Movies');
  assert.equal(truncateTitleWordBoundary('A Very Long Movie Franchise Title', 20), 'A Very Long Movie…');

  const homeBottomSrc = fs.readFileSync(path.join(ROOT, 'src/components/public/HomeBottomShowcase.tsx'), 'utf8');
  assert.ok(!homeBottomSrc.includes('Full movie index'));
  const streamingPageSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/streaming/page.tsx'), 'utf8');
  assert.ok(!streamingPageSrc.includes('Tubi Free'));
  assert.ok(!streamingPageSrc.includes('Free with Ads'));
});

test('Wave 6: Ultra-compact High-RPM Tier-1 hubs, hreflang, revalidation, IndexNow & migration exist', () => {
  assert.equal(isTopTier1StreamingPlatform('netflix'), true);
  assert.equal(isTopTier1StreamingPlatform('vidio'), false);
  assert.equal(parseAnnualHubYear('2026'), 2026);
  assert.equal(parseAnnualHubYear('1999'), null);

  const adAlternates = buildAdSupportedHreflangAlternates('https://www.movieflix.site');
  assert.equal(adAlternates['x-default'], 'https://www.movieflix.site/streaming/ad-supported');
  assert.equal(Object.keys(adAlternates).length, AD_SUPPORTED_TERRITORIES.length + 1);

  const newHubRoutes = [
    'src/app/(public)/streaming/[slug]/new/page.tsx',
    'src/app/(public)/streaming/[slug]/top-rated/page.tsx',
    'src/app/(public)/streaming/ad-supported/page.tsx',
    'src/app/(public)/streaming/ad-supported/in/[country]/page.tsx',
    'src/app/(public)/box-office/[year]/page.tsx',
    'src/app/(public)/best-movies/[year]/page.tsx',
    'src/app/(public)/trailers/page.tsx',
    'src/app/(public)/trailers/upcoming/page.tsx',
    'src/app/(public)/directors/page.tsx',
    'prisma/migrations/20261226010000_trailers_active_pub_idx/migration.sql',
  ];
  for (const rel of newHubRoutes) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Expected Wave 6 route/file ${rel} to exist`);
  }

  const indexNow = coreIndexNowPaths();
  assert.ok(indexNow.some((u) => u.endsWith('/trailers')));
  assert.ok(indexNow.some((u) => u.endsWith('/directors')));
  assert.ok(indexNow.some((u) => u.endsWith('/streaming/ad-supported')));
  assert.ok(indexNow.some((u) => u.endsWith('/in-theaters')));
  assert.ok(indexNow.some((u) => u.endsWith('/stats')));

  assert.equal(isAllowedRevalidationPath('/box-office/2026'), true);
  assert.equal(isAllowedRevalidationPath('/best-movies/2026'), true);
  assert.equal(isAllowedRevalidationPath('/trailers/upcoming'), true);
});
