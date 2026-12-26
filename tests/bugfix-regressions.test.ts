import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MovieStatus } from '@prisma/client';
import {
  analyticsEventSchema,
  isAllowedAnalyticsOrigin,
  sanitizeAnalyticsSearchQuery,
} from '../src/lib/analytics/validation';
import { clearAllPublicMemoryCaches, createMemoryCache } from '../src/lib/memory-cache';
import { sanitizeHtml, sanitizeRichText } from '../src/lib/security/sanitize';
import { hasRolePermission } from '../src/lib/auth/permissions';
import { CollectionInputSchema, MovieAdminUpdateSchema, SeoUpdateSchema } from '../src/lib/api/schemas';
import { catalogStatsQuery } from '../src/lib/catalog-stats-query';
import { extractUniqueProviders, buildMovieQuickFactsAndFaq } from '../src/lib/movie-aeo';
import { ORIGIN_CATALOG, POPULAR_CATALOG } from '../src/lib/public-catalog';
import { DECADE_CATALOG, buildDecadeFaqs, getDecadeCatalogItem, getDecadeYears } from '../src/lib/decade-catalog';
import { buildTmdbTrendingRankMap } from '../src/lib/tmdb/trending';
import { shouldEnqueuePersonEnrichment } from '../src/lib/services/import-service';
import { formatIsoDurationSeconds, trailerSchema } from '../src/lib/trailer-schema';
import { TONIGHT_MOODS } from '../src/lib/tonight-types';
import { STREAMING_CATALOG, matchStreamingCatalogSlug } from '../src/lib/streaming-catalog';
import { getOriginAdjective } from '../src/lib/programmatic-guides';
import { buildWatchMetaTitle } from '../src/lib/seo-metadata';
import { formatReleaseCountdown, isUpcomingReleaseDate, parseUpcomingRegion } from '../src/lib/upcoming-guides';
import { TonightRoomStore, computeRoomMatches, normalizeRoomCode, type TonightMovieCard } from '../src/lib/tonight';
import { buildSharedWatchlistPath, parseSharedWatchlistIds } from '../src/lib/watchlist';
import { STUDIO_CATALOG, buildStudioFaqs, getStudioBySlug, matchMovieStudios } from '../src/lib/studio-catalog';
import { THEME_CATALOG, buildThemeFaqs, getThemeBySlug, matchMovieThemes } from '../src/lib/theme-catalog';
import { buildMovieEmbedSnippet } from '../src/lib/embed-snippet';
import { coreIndexNowPaths } from '../src/lib/indexnow';
import {
  MAX_CONCURRENT_OG_RENDERS,
  humanizeSlugFallback,
  runWithOgRenderConcurrencyLimit,
  sanitizeOgText,
} from '../src/lib/og-image';
import {
  MAX_CONCURRENT_CATALOG_QUERIES,
  runBoundedCatalogQuery,
} from '../src/lib/repositories/MovieRepository';
import { isAllowedRevalidationPath } from '../src/lib/revalidation';
import { SITEMAP_SNAPSHOT_VERSION } from '../src/lib/sitemap-cache';
import { pruneStaleSitemapSnapshots } from '../src/lib/sitemap-cache-prune';
import { serializeSitemap, sitemapUnavailableResponse } from '../src/lib/sitemap-xml';
import { buildFranchiseWatchGuide, cleanFranchiseName, formatMarathonRuntime } from '../src/lib/franchise-guides';
import {
  analyzeMovieSimilarity,
  buildMoviesLikeGuideContent,
  isEligibleForMoviesLikeIndex,
} from '../src/lib/movies-like';
import { RUNTIME_GUIDES } from '../src/lib/runtime-guides';
import { mapTmdbMovieToPrisma, mapTmdbStatus } from '../src/lib/tmdb/mapping';
import { safeUpsertFranchiseCollection } from '../src/lib/services/import-service';

test('analytics validation allows production canonical origin behind 0.0.0.0:5060 and blocks foreign origins', () => {
  const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = 'https://www.movieflix.site';
  try {
    assert.equal(
      isAllowedAnalyticsOrigin('https://www.movieflix.site', 'http://0.0.0.0:5060', 'production'),
      true,
    );
    assert.equal(
      isAllowedAnalyticsOrigin('https://evil.example', 'http://0.0.0.0:5060', 'production'),
      false,
    );
    assert.equal(isAllowedAnalyticsOrigin(null, 'http://0.0.0.0:5060', 'production'), true);
  } finally {
    if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
  }
});

test('analytics event schema blocks internal events and SQL-cast poisoning payloads', () => {
  assert.equal(
    analyticsEventSchema.safeParse({ eventName: 'system_error', metadata: { message: 'forged' } }).success,
    false,
  );
  assert.equal(
    analyticsEventSchema.safeParse({ eventName: 'security_alert', metadata: { reason: 'forged' } }).success,
    false,
  );
  assert.equal(
    analyticsEventSchema.safeParse({
      eventName: 'web_vital',
      metadata: { name: 'LCP', value: 'not-a-number' },
    }).success,
    false,
  );
  assert.equal(
    analyticsEventSchema.safeParse({
      eventName: 'search',
      metadata: { query: 'dune', resultsCount: 'abc' },
    }).success,
    false,
  );
  assert.equal(
    analyticsEventSchema.safeParse({
      eventName: 'web_vital',
      metadata: { name: 'LCP', value: 1842.5, rating: 'good' },
    }).success,
    true,
  );
  assert.equal(
    analyticsEventSchema.safeParse({
      eventName: 'search',
      metadata: { query: 'The Hunger Games', resultsCount: 5 },
    }).success,
    true,
  );
  assert.equal(
    sanitizeAnalyticsSearchQuery('contact user@example.com or +1 555-123-4567'),
    'contact [redacted-email] or [redacted-phone]',
  );
});

test('memory cache ignores stale in-flight loader that resolves after clearAllPublicMemoryCaches', async () => {
  const cache = createMemoryCache<string>({ maxEntries: 10, ttlMs: 60_000 });
  let releaseFirst!: (value: string) => void;
  const firstPromise = cache.getOrLoad(
    'movie:1',
    () =>
      new Promise<string>((resolve) => {
        releaseFirst = resolve;
      }),
  );

  // Admin mutation clears all public memory caches while request 1 is still in flight
  clearAllPublicMemoryCaches();

  // Resolve the stale in-flight loader
  releaseFirst('stale-value');
  assert.equal(await firstPromise, 'stale-value');

  // Cache MUST NOT have been poisoned by the stale resolution
  assert.equal(cache.get('movie:1'), undefined);

  // Next load should execute fresh loader
  const fresh = await cache.getOrLoad('movie:1', async () => 'fresh-value');
  assert.equal(fresh, 'fresh-value');
  assert.equal(cache.get('movie:1'), 'fresh-value');
});

test('sanitizeRichText & sanitizeHtml defeat nested-tag and unclosed-tag XSS bypasses', () => {
  const nested = '<scr<script>ipt>alert(1)</scr</script>ipt>';
  assert.equal(/<script/i.test(sanitizeRichText(nested)), false);
  assert.equal(/<script/i.test(sanitizeHtml(nested)), false);

  const unclosed = '<img src=x onerror=alert(1)';
  assert.equal(/<img/i.test(sanitizeRichText(unclosed)), false);

  const safeHtml = '<p><strong>Hello</strong> <a href="https://example.com" onclick="alert(1)">world</a></p>';
  const cleaned = sanitizeRichText(safeHtml);
  assert.equal(cleaned.includes('<strong>Hello</strong>'), true);
  assert.equal(cleaned.includes('href="https://example.com"'), true);
  assert.equal(cleaned.includes('onclick'), false);

  const jsHref = '<a href="javascript:alert(1)">bad</a>';
  assert.equal(sanitizeRichText(jsHref).includes('javascript:'), false);

  // 7-layer deeply nested script payload must still be completely stripped
  let deepNested = 'alert(1)';
  for (let i = 0; i < 8; i++) {
    deepNested = `<scr<script>ipt>${deepNested}</scr</script >ipt>`;
  }
  assert.equal(/<script/i.test(sanitizeRichText(deepNested)), false);
  assert.equal(/<script/i.test(sanitizeHtml(deepNested)), false);

  // WHATWG protocol-relative /\ bypass must be rejected
  assert.equal(sanitizeRichText('<a href="/\\evil.example/x">x</a>').includes('evil.example'), false);

  // target="_blank" must automatically enforce rel="noopener noreferrer"
  const blankLink = sanitizeRichText('<a href="https://example.com" target="_blank">open</a>');
  assert.match(blankLink, /rel="[^"]*noopener[^"]*"/);
  assert.match(blankLink, /rel="[^"]*noreferrer[^"]*"/);
});

test('hasRolePermission grants full access to built-in Admin and enforces one-way write:* alias', () => {
  const adminRole = { name: 'Admin', permissions: [] };
  assert.equal(hasRolePermission(adminRole, 'read:analytics'), true);
  assert.equal(hasRolePermission(adminRole, 'write:homepage'), true);

  const editorRole = {
    name: 'Editor',
    permissions: [
      { permission: { action: 'read:movies' } },
      { permission: { action: 'write:movies' } },
    ],
  };
  assert.equal(hasRolePermission(editorRole, 'read:movies'), true);
  assert.equal(hasRolePermission(editorRole, 'write:movies'), true);
  assert.equal(hasRolePermission(editorRole, 'create:movies'), true);
  assert.equal(hasRolePermission(editorRole, 'update:movies'), true);
  assert.equal(hasRolePermission(editorRole, 'delete:movies'), true);
  assert.equal(hasRolePermission(editorRole, 'write:homepage'), false);
  assert.equal(hasRolePermission(editorRole, 'read:analytics'), false);

  // Narrow create:* permission must NEVER elevate to write:* or delete:*
  const creatorOnlyRole = {
    name: 'CollectionCreator',
    permissions: [{ permission: { action: 'create:collections' } }],
  };
  assert.equal(hasRolePermission(creatorOnlyRole, 'create:collections'), true);
  assert.equal(hasRolePermission(creatorOnlyRole, 'write:collections'), false);
  assert.equal(hasRolePermission(creatorOnlyRole, 'update:collections'), false);
  assert.equal(hasRolePermission(creatorOnlyRole, 'delete:collections'), false);
});

test('Zod v4 URL schemas reject javascript:/data: URLs and MovieAdminUpdateSchema validates YouTube IDs', () => {
  assert.equal(
    CollectionInputSchema.safeParse({ title: 'Test', coverImageUrl: 'javascript:alert(1)' }).success,
    false,
  );
  assert.equal(
    SeoUpdateSchema.safeParse({ canonicalUrl: 'data:text/html,<script>alert(1)</script>' }).success,
    false,
  );
  assert.equal(
    CollectionInputSchema.safeParse({ title: 'Test', coverImageUrl: 'https://example.com/cover.jpg' }).success,
    true,
  );
  const emptyUrl = SeoUpdateSchema.safeParse({ canonicalUrl: '   ' });
  assert.equal(emptyUrl.success, true);
  if (emptyUrl.success) assert.equal(emptyUrl.data.canonicalUrl, null);

  const validUrlTrailer = MovieAdminUpdateSchema.safeParse({
    youtubeTrailerId: 'https://youtu.be/dQw4w9WgXcQ?t=10',
  });
  assert.equal(validUrlTrailer.success, true);
  if (validUrlTrailer.success) assert.equal(validUrlTrailer.data.youtubeTrailerId, 'dQw4w9WgXcQ');

  assert.equal(
    MovieAdminUpdateSchema.safeParse({ youtubeTrailerId: 'javascript:alert(1)' }).success,
    false,
  );
  const clearedTrailer = MovieAdminUpdateSchema.safeParse({ youtubeTrailerId: '' });
  assert.equal(clearedTrailer.success, true);
  if (clearedTrailer.success) assert.equal(clearedTrailer.data.youtubeTrailerId, null);
});

test('catalogStatsQuery includes voteAverage IS NOT NULL for top-rated partial index & extractUniqueProviders handles corrupted JSON', () => {
  const query = catalogStatsQuery({ minimumVotes: 50 });
  assert.match(query.sql, /"voteAverage" IS NOT NULL AND m\."voteCount" >=/);

  const malformed = extractUniqueProviders(null, { flatrate: 'not-an-array', rent: [null, 42, { provider_name: 'Netflix' }] });
  assert.deepEqual(malformed.names, ['Netflix']);
});

test('standalone packaging includes next.config.ts runtime modules and proxy uses canonical redirectBase', () => {
  const packSrc = readFileSync(path.resolve('scripts/package-standalone.ts'), 'utf8');
  assert.match(packSrc, /'src\/env\.ts'/);
  assert.match(packSrc, /'src\/lib\/site-config\.ts'/);
  assert.match(packSrc, /'src\/lib\/tmdb-image-loader\.ts'/);

  const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
  assert.match(proxySrc, /const redirectBase = process\.env\.NODE_ENV === 'production' \? siteConfig\.url : request\.url/);
  assert.equal(proxySrc.includes('new URL(targetPath, request.url)'), false);
});

test('sitemapUnavailableResponse never sends cacheable s-maxage headers on 503', () => {
  const res = sitemapUnavailableResponse();
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('CDN-Cache-Control'), 'no-store');
  assert.equal(res.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
});

test('TMDB mapping handles null/missing status and invalid release dates safely', () => {
  assert.equal(mapTmdbStatus(null), MovieStatus.DRAFT);
  assert.equal(mapTmdbStatus(undefined), MovieStatus.DRAFT);
  assert.equal(mapTmdbStatus('Released'), MovieStatus.PUBLISHED);

  const mapped = mapTmdbMovieToPrisma({
    id: 42,
    title: 'Test Film',
    release_date: 'not-a-valid-date',
    status: '',
  } as any);
  assert.equal(mapped.releaseDate, undefined);
  assert.equal(mapped.slug, 'test-film-42');
});

test('safeUpsertFranchiseCollection generates non-empty tmdbId-keyed slug for non-Latin franchises', async () => {
  const createdRows: Array<{ tmdbId: number; title: string; slug: string }> = [];
  const db = {
    collection: {
      findUnique: async ({ where }: { where: { tmdbId?: number; slug?: string } }) =>
        createdRows.find((r) => (where.tmdbId ? r.tmdbId === where.tmdbId : r.slug === where.slug)) || null,
      createMany: async ({ data }: { data: Array<{ tmdbId: number; title: string; slug: string }> }) => {
        createdRows.push(...data);
        return { count: data.length };
      },
      update: async () => null,
    },
  };

  const coll = await safeUpsertFranchiseCollection(db, {
    id: 888123,
    name: '中国唱诗班（系列）',
    poster_path: null,
    backdrop_path: null,
  });
  assert.equal(coll.tmdbId, 888123);
  assert.equal(coll.slug, 'collection-888123');
  assert.notEqual(coll.slug, '');
});

test('[info] route guards against Object.prototype keys and HomepageRepository avoids BigInt serialization', () => {
  const infoSrc = readFileSync(path.resolve('src/app/(public)/[info]/page.tsx'), 'utf8');
  assert.match(infoSrc, /Object\.hasOwn\(pages,\s*info\)/);

  const homepageRepoSrc = readFileSync(path.resolve('src/lib/repositories/HomepageRepository.ts'), 'utf8');
  const getSectionDataIdx = homepageRepoSrc.indexOf('static async getSectionData');
  assert.ok(getSectionDataIdx > 0);
  const getSectionDataSrc = homepageRepoSrc.slice(getSectionDataIdx);
  assert.equal(getSectionDataSrc.includes('include: { genres:'), false);
  assert.match(getSectionDataSrc, /select:\s*homepageMovieSelect/);
  assert.match(homepageRepoSrc, /update:\s*\{\}/);
});

test('disk hygiene: pruneStaleSitemapSnapshots removes old versions/stale temps and runtime caches stay bounded', async () => {
  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), 'movieflix-disk-hygiene-'));
  try {
    const publicDataDir = path.join(tmpRoot, 'public-data');
    mkdirSync(publicDataDir, { recursive: true });

    const activeXml = path.join(tmpRoot, `${SITEMAP_SNAPSHOT_VERSION}-movies-0.xml`);
    const oldUnprefixedXml = path.join(tmpRoot, 'movies-0.xml');
    const oldVersionXml = path.join(tmpRoot, 'v3-core.xml');
    const staleTmp = path.join(tmpRoot, `${SITEMAP_SNAPSHOT_VERSION}-movies-1.xml.123.tmp`);
    const freshTmp = path.join(tmpRoot, `${SITEMAP_SNAPSHOT_VERSION}-movies-2.xml.123.tmp`);
    const stalePublicTmp = path.join(publicDataDir, 'homepage-v1.json.123.tmp');

    writeFileSync(activeXml, '<urlset />', 'utf8');
    writeFileSync(oldUnprefixedXml, '<urlset />', 'utf8');
    writeFileSync(oldVersionXml, '<urlset />', 'utf8');
    writeFileSync(staleTmp, 'partial', 'utf8');
    writeFileSync(freshTmp, 'writing', 'utf8');
    writeFileSync(stalePublicTmp, 'partial', 'utf8');

    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
    utimesSync(staleTmp, twoHoursAgo, twoHoursAgo);
    utimesSync(stalePublicTmp, twoHoursAgo, twoHoursAgo);

    const result = await pruneStaleSitemapSnapshots(tmpRoot, 30 * 60_000);
    assert.equal(result.removedFiles, 4);
    assert.equal(existsSync(activeXml), true);
    assert.equal(existsSync(freshTmp), true);
    assert.equal(existsSync(oldUnprefixedXml), false);
    assert.equal(existsSync(oldVersionXml), false);
    assert.equal(existsSync(staleTmp), false);
    assert.equal(existsSync(stalePublicTmp), false);
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }

  const movieServiceSrc = readFileSync(path.resolve('src/lib/services/MovieService.ts'), 'utf8');
  assert.equal(movieServiceSrc.includes('unstable_cache'), false);

  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /scheduleDiskHousekeeping\(\)/);
  assert.match(serverSrc, /MAX_FETCH_CACHE_FILES/);

  const packSrc = readFileSync(path.resolve('scripts/package-standalone.ts'), 'utf8');
  assert.match(packSrc, /install --prod --frozen-lockfile/);
  assert.match(packSrc, /\.movieflix-file-manifest/);
  assert.match(packSrc, /store prune/);
});

test('Phase 1 SEO: multi-image sitemap deduplicates and caps at 6 images per URL', () => {
  const xml = serializeSitemap([
    {
      url: 'https://www.movieflix.site/watch/inception-27205',
      images: [
        { loc: 'https://image.tmdb.org/t/p/w780/poster.jpg', title: 'Inception (2010) Official Movie Poster' },
        { loc: 'https://image.tmdb.org/t/p/w780/poster.jpg', title: 'Duplicate poster should be dropped' },
        { loc: 'https://image.tmdb.org/t/p/w1280/bg1.jpg', title: 'Inception (2010) Official HD Wallpaper' },
        { loc: 'https://image.tmdb.org/t/p/w1280/bg2.jpg', title: 'Inception (2010) HD Wallpaper & Still 1' },
        { loc: 'https://image.tmdb.org/t/p/w1280/bg3.jpg', title: 'Inception (2010) HD Wallpaper & Still 2' },
        { loc: 'https://image.tmdb.org/t/p/w1280/bg4.jpg', title: 'Inception (2010) HD Wallpaper & Still 3' },
        { loc: 'https://image.tmdb.org/t/p/w1280/bg5.jpg', title: 'Inception (2010) HD Wallpaper & Still 4' },
        { loc: 'https://image.tmdb.org/t/p/w1280/bg6.jpg', title: 'Overflow image beyond cap' },
      ],
    },
  ]);

  const matches = xml.match(/<image:image>/g) || [];
  assert.equal(matches.length, 6);
  assert.equal(xml.includes('Duplicate poster should be dropped'), false);
  assert.equal(xml.includes('Overflow image beyond cap'), false);
  assert.match(xml, /Inception \(2010\) Official HD Wallpaper/);
});

test('Phase 1 SEO: franchise watch guide strips duplicate Collection suffix and computes marathon runtime', () => {
  assert.equal(cleanFranchiseName('The Hunger Games Collection'), 'The Hunger Games');
  assert.equal(cleanFranchiseName('Spider-Man (MCU) Movie Collection'), 'Spider-Man (MCU)');
  assert.equal(formatMarathonRuntime(642), '10h 42m');

  const guide = buildFranchiseWatchGuide({
    title: 'Dune Collection',
    description: null,
    totalMovies: 2,
    movies: [
      {
        id: 'm2',
        title: 'Dune: Part Two',
        slug: 'dune-part-two-693134',
        posterUrl: 'https://image.tmdb.org/t/p/w500/p2.jpg',
        releaseDate: new Date('2024-02-27T00:00:00Z'),
        runtimeMinutes: 166,
        voteAverage: 8.3,
        mpaaRating: 'PG-13',
      },
      {
        id: 'm1',
        title: 'Dune',
        slug: 'dune-438631',
        posterUrl: 'https://image.tmdb.org/t/p/w500/p1.jpg',
        releaseDate: new Date('2021-09-15T00:00:00Z'),
        runtimeMinutes: 155,
        voteAverage: 7.8,
        mpaaRating: 'PG-13',
      },
    ],
  });

  assert.equal(guide.franchiseName, 'Dune');
  assert.equal(guide.heading, 'Dune Movies in Order');
  assert.equal(guide.indexable, true);
  assert.equal(guide.marathonLabel, '5h 21m');
  assert.equal(guide.yearRange, '2021–2024');
  assert.equal(guide.firstMovie?.title, 'Dune');
  assert.equal(guide.highestRatedMovie?.title, 'Dune: Part Two');
  assert.ok(guide.faqs.length >= 3);
  assert.match(guide.faqs[0].answer, /1\. Dune \(2021\), 2\. Dune: Part Two \(2024\)/);
});

test('Phase 1 SEO: movies-like analyzer computes shared themes, runtime deltas, and quality gates', () => {
  assert.equal(
    isEligibleForMoviesLikeIndex({ importQualityStatus: 'READY', voteCount: 150, recommendationCount: 6 }),
    true,
  );
  assert.equal(
    isEligibleForMoviesLikeIndex({ importQualityStatus: 'READY', voteCount: 40, recommendationCount: 10 }),
    false,
  );
  assert.equal(
    isEligibleForMoviesLikeIndex({ importQualityStatus: 'READY', voteCount: 500, recommendationCount: 3 }),
    false,
  );

  const source = {
    id: 'src',
    title: 'Inception',
    slug: 'inception-27205',
    releaseDate: new Date('2010-07-15T00:00:00Z'),
    runtimeMinutes: 148,
    voteAverage: 8.4,
    voteCount: 35000,
    importQualityStatus: 'READY',
    genres: [{ genre: { name: 'Science Fiction', slug: 'science-fiction' } }, { genre: { name: 'Action', slug: 'action' } }],
    keywords: [{ keyword: { name: 'dream' } }, { keyword: { name: 'heist' } }],
    directors: ['Christopher Nolan'],
  };
  const candidate = {
    id: 'cand',
    title: 'Tenet',
    slug: 'tenet-577922',
    posterUrl: 'https://image.tmdb.org/t/p/w500/tenet.jpg',
    releaseDate: new Date('2020-08-22T00:00:00Z'),
    runtimeMinutes: 150,
    mpaaRating: 'PG-13',
    voteAverage: 7.2,
    genres: [{ genre: { name: 'Science Fiction', slug: 'science-fiction' } }, { genre: { name: 'Action', slug: 'action' } }],
    keywords: [{ keyword: { name: 'heist' } }, { keyword: { name: 'time manipulation' } }],
    directors: ['Christopher Nolan'],
    watchProviderLinks: [{ provider: { name: 'Netflix' } }],
  };

  const analyzed = analyzeMovieSimilarity(source, candidate);
  assert.deepEqual(analyzed.sharedDirectors, ['Christopher Nolan']);
  assert.deepEqual(analyzed.sharedKeywords, ['heist']);
  assert.equal(analyzed.runtimeComparison, 'Similar runtime');
  assert.match(analyzed.reasonText, /Same director \(Christopher Nolan\)/);
  assert.match(analyzed.reasonText, /Shared themes: heist/);

  const content = buildMoviesLikeGuideContent(source, [analyzed]);
  assert.match(content.metaTitle, /Movies Like Inception \(2010\)/);
  assert.ok(content.faqs.length >= 3);
  assert.equal(RUNTIME_GUIDES['under-90-minutes'].minRuntimeMinutes, 60);
  assert.equal(RUNTIME_GUIDES['under-90-minutes'].maxRuntimeMinutes, 90);
});

test('Phase 2 SEO: US, Europe, and Asia catalogs & provider normalizers cover top international markets', () => {
  const originSlugs = new Set(ORIGIN_CATALOG.map((o) => o.slug));
  for (const slug of ['spain-spanish', 'nordic', 'belgium', 'netherlands-dutch', 'ireland', 'poland-polish']) {
    assert.equal(originSlugs.has(slug), true, `Missing European origin slug ${slug}`);
    const origin = ORIGIN_CATALOG.find((o) => o.slug === slug)!;
    assert.ok(getOriginAdjective(origin).length > 2);
  }

  const prime = STREAMING_CATALOG.find((s) => s.slug === 'prime-video');
  assert.ok(prime?.tmdbIds.includes(10), 'prime-video should include Amazon Video (tmdbId 10)');

  for (const slug of ['fandango-at-home', 'sky', 'rakuten-tv', 'canal-plus', 'hoopla', 'mx-player']) {
    assert.ok(
      STREAMING_CATALOG.some((s) => s.slug === slug),
      `Missing international streaming platform ${slug}`,
    );
  }

  assert.equal(matchStreamingCatalogSlug('Sky Store'), 'sky');
  assert.equal(matchStreamingCatalogSlug('Rakuten TV'), 'rakuten-tv');
  assert.equal(matchStreamingCatalogSlug('Fandango At Home'), 'fandango-at-home');
  assert.equal(matchStreamingCatalogSlug('Canal VOD'), 'canal-plus');
  assert.equal(matchStreamingCatalogSlug('Amazon MX Player'), 'mx-player');
  assert.equal(matchStreamingCatalogSlug('Hoopla'), 'hoopla');
});

test('Phase 2 SEO: upcoming countdown, watch SERP title, and upcoming FAQ work accurately', () => {
  const now = new Date('2026-11-23T00:00:00.000Z');
  const futureDate = new Date('2026-12-18T00:00:00.000Z');
  assert.equal(isUpcomingReleaseDate(futureDate, now), true);
  assert.equal(isUpcomingReleaseDate(new Date('2025-01-01T00:00:00.000Z'), now), false);
  assert.match(formatReleaseCountdown(futureDate, now) || '', /In \d+ weeks/);
  assert.equal(parseUpcomingRegion('europe'), 'europe');
  assert.equal(parseUpcomingRegion('invalid'), 'all');

  assert.equal(
    buildWatchMetaTitle('Avengers: Doomsday', 2026, { isUpcoming: true }),
    'Avengers: Doomsday (2026): Trailer & Date',
  );
  assert.equal(
    buildWatchMetaTitle('Inception', 2010, { isUpcoming: false }),
    'Inception (2010): Trailer, Cast & Streaming',
  );

  const aeo = buildMovieQuickFactsAndFaq({
    title: 'Dune: Part Three',
    year: 2026,
    releaseDate: new Date(Date.now() + 30 * 86_400_000),
    runtimeMinutes: null,
    ageRating: null,
    mpaaRating: null,
    voteAverage: null,
    voteCount: null,
    genres: ['Science Fiction', 'Adventure'],
    directors: ['Denis Villeneuve'],
    cast: [{ name: 'Timothée Chalamet', characterName: 'Paul Atreides' }],
    countries: ['United States'],
    languages: ['English'],
    hasActiveTrailer: true,
    providerNames: [],
  });
  assert.ok(
    aeo.faqs.some((f) => /When does Dune: Part Three come out in theaters/i.test(f.question)),
    'Expected upcoming release-date FAQ',
  );
});

test('Phase 2 Viral Tools: TonightRoomStore matches mutual host/guest likes and Watchlist sanitizes shared IDs', async () => {
  const sampleDeck: TonightMovieCard[] = [
    {
      id: 'm-1',
      tmdbId: 27205,
      title: 'Inception',
      slug: 'inception-27205',
      synopsis: 'A thief steals corporate secrets through dream-sharing.',
      posterUrl: '/poster1.jpg',
      backdropUrl: '/bg1.jpg',
      releaseYear: 2010,
      runtimeMinutes: 148,
      voteAverage: 8.4,
      youtubeTrailerId: 'YoHD9XEInc0',
      genres: ['Science Fiction'],
      providers: ['Netflix'],
    },
    {
      id: 'm-2',
      tmdbId: 157336,
      title: 'Interstellar',
      slug: 'interstellar-157336',
      synopsis: 'Explorers travel through a wormhole in space.',
      posterUrl: '/poster2.jpg',
      backdropUrl: '/bg2.jpg',
      releaseYear: 2014,
      runtimeMinutes: 169,
      voteAverage: 8.5,
      youtubeTrailerId: 'zSWdZVtXT7E',
      genres: ['Science Fiction'],
      providers: ['Prime Video'],
    },
  ];

  const room = await TonightRoomStore.create(sampleDeck);
  assert.ok(normalizeRoomCode(room.code) === room.code);
  assert.equal(normalizeRoomCode('bad'), null);

  await TonightRoomStore.recordSwipe({ code: room.code, role: 'host', movieId: 'm-1', decision: 'like' });
  await TonightRoomStore.recordSwipe({ code: room.code, role: 'guest', movieId: 'm-1', decision: 'pass' });
  await TonightRoomStore.recordSwipe({ code: room.code, role: 'guest', movieId: 'm-2', decision: 'like' });
  const afterMatch = await TonightRoomStore.recordSwipe({
    code: room.code,
    role: 'host',
    movieId: 'm-2',
    decision: 'like',
  });

  assert.ok(afterMatch);
  assert.equal(afterMatch.room.guestJoined, true);
  assert.deepEqual(
    afterMatch.matches.map((m) => m.id),
    ['m-2'],
  );
  assert.deepEqual(
    computeRoomMatches(afterMatch.room).map((m) => m.title),
    ['Interstellar'],
  );

  // Watchlist ID parser: deduplicates, rejects non-numeric/XSS tokens, caps at 40
  const parsedIds = parseSharedWatchlistIds('27205, 157336, 27205, <script>, -5, 0, 9999999999, 603');
  assert.deepEqual(parsedIds, [27205, 157336, 603]);
  assert.equal(
    buildSharedWatchlistPath([{ tmdbId: 27205 }, { tmdbId: null }, { tmdbId: 603 }]),
    '/watchlist?ids=27205,603',
  );
});

test('Phase 3 SEO: Global US/Europe/Asia Studio & Theme catalogs match movie relations and generate FAQs', () => {
  assert.ok(STUDIO_CATALOG.length >= 35, 'Expected at least 35 curated global film studios');
  for (const slug of ['a24', 'blumhouse', 'bbc-film', 'studiocanal', 'toho', 'cj-enm', 'toei-animation']) {
    const studio = getStudioBySlug(slug);
    assert.ok(studio, `Missing studio ${slug}`);
    assert.ok(studio.tmdbIds.length >= 1);
    const faqs = buildStudioFaqs({ studio, total: 80, highlights: ['Movie A', 'Movie B'] });
    assert.ok(faqs.length >= 3);
  }

  const matchedStudios = matchMovieStudios([
    { company: { tmdbId: 41077, name: 'A24' } },
    { company: { tmdbId: 99999999, name: 'Random Shell LLC' } },
    { company: { tmdbId: 882, name: 'TOHO' } },
  ]);
  assert.deepEqual(
    matchedStudios.map((s) => s.slug),
    ['a24', 'toho'],
  );

  assert.ok(THEME_CATALOG.length >= 35, 'Expected at least 35 curated themes & tropes');
  for (const slug of ['christmas', 'time-travel', 'based-on-true-story', 'found-footage', 'heist', 'cyberpunk', 'folk-horror']) {
    const theme = getThemeBySlug(slug);
    assert.ok(theme, `Missing theme ${slug}`);
    assert.ok(theme.keywordTmdbIds.length >= 1);
    const faqs = buildThemeFaqs({ theme, total: 250, highlights: ['Inception', 'Interstellar'] });
    assert.ok(faqs.length >= 3);
  }

  const matchedThemes = matchMovieThemes([
    { keyword: { tmdbId: 4379, name: 'time travel' } },
    { keyword: { tmdbId: 12190, name: 'cyberpunk' } },
    { keyword: { tmdbId: 123456789, name: 'unindexed keyword' } },
  ]);
  assert.deepEqual(
    matchedThemes.map((t) => t.slug),
    ['time-travel', 'cyberpunk'],
  );

  // catalogStatsQuery supports companyTmdbIds and keywordTmdbIds parameterized SQL
  const studioSql = catalogStatsQuery({ companyTmdbIds: [41077] });
  assert.match(studioSql.strings.join(' '), /"production_companies"/);
  const themeSql = catalogStatsQuery({ keywordTmdbIds: [4379] });
  assert.match(themeSql.strings.join(' '), /"movie_keywords"/);
});

test('Phase 3 Backlink Engine & Headers: embed snippet escapes HTML attributes and next.config scopes X-Frame-Options', () => {
  const snippet = buildMovieEmbedSnippet({
    siteUrl: 'https://www.movieflix.site/',
    slug: 'inception-27205',
    title: 'Inception "Dream" <script>',
    year: 2010,
  });
  assert.equal(snippet.embedUrl, 'https://www.movieflix.site/embed/movie/inception-27205');
  assert.equal(snippet.watchUrl, 'https://www.movieflix.site/movie/inception-27205');
  assert.equal(snippet.html.includes('<script>'), false);
  assert.match(snippet.html, /&quot;Dream&quot; &lt;script&gt;/);

  assert.equal(isAllowedRevalidationPath('/studio/a24'), true);
  assert.equal(isAllowedRevalidationPath('/theme/time-travel'), true);
  assert.equal(isAllowedRevalidationPath('/upcoming/2026'), true);
  assert.equal(isAllowedRevalidationPath('/movies-like/inception-27205'), true);

  const nextConfigSrc = readFileSync(path.resolve('next.config.ts'), 'utf8');
  assert.match(nextConfigSrc, /\/\(\(\?!embed\(\?:\/\|\$\)\)\.\*\)/);
  assert.match(nextConfigSrc, /frame-ancestors \*/);
  assert.match(nextConfigSrc, /\/opengraph-image:suffix\(-\[a-z0-9\]\+\)\?/);
  assert.match(nextConfigSrc, /\/:path\*\/opengraph-image:suffix\(-\[a-z0-9\]\+\)\?/);
});

test('Phase 3 Audit Regressions: dynamic OG deferral, proxy pagination hubs, single title suffix & core IndexNow paths', () => {
  const ogRouteFiles = [
    'src/app/(public)/movie/[slug]/page.tsx',
    'src/app/(public)/movies-like/[slug]/page.tsx',
    'src/app/(public)/collection/[slug]/page.tsx',
    'src/app/(public)/person/[slug]/page.tsx',
    'src/app/(public)/upcoming/page.tsx',
    'src/app/(public)/tonight/page.tsx',
  ];

  for (const relPath of ogRouteFiles) {
    const src = readFileSync(path.resolve(relPath), 'utf8');
    assert.match(src, /useRouteOpenGraphImage:\s*true/, `${relPath} must defer OG images to compiled hashed route`);
    assert.doesNotMatch(
      src,
      /image:\s*(?:absoluteUrl\()?\s*['"`][^'"`]*\/opengraph-image['"`]/,
      `${relPath} must not hardcode unhashed /opengraph-image URL`,
    );
  }

  const seoServiceSrc = readFileSync(path.resolve('src/lib/services/SeoService.ts'), 'utf8');
  assert.match(seoServiceSrc, /deferToRouteOpenGraphImage/);
  assert.match(seoServiceSrc, /\.\.\.\(image \? \{ images: \[image\] \} : \{\}\)/);

  const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
  const match = proxySrc.match(/const paginatedPublicPath\s*=\s*(\/[^\n]+\/);/);
  assert.ok(match, 'paginatedPublicPath regex should exist in src/proxy.ts');
  const paginatedRegex = new RegExp(match[1].slice(1, -1));
  for (const p of [
    '/movies',
    '/movies/under-90-minutes',
    '/movies/under-2-hours',
    '/upcoming',
    '/upcoming/2026',
    '/studio/a24',
    '/theme/time-travel',
    '/collection/the-avengers-collection',
  ]) {
    assert.equal(paginatedRegex.test(p), true, `Expected paginatedPublicPath to match ${p}`);
  }
  assert.equal(paginatedRegex.test('/movie/inception-27205'), false);
  assert.equal(paginatedRegex.test('/watch/inception-27205'), false);

  const corePathnames = coreIndexNowPaths().map((url) => new URL(url).pathname);
  for (const expected of [
    '/movies/under-90-minutes',
    '/movies/under-2-hours',
    '/studios',
    '/themes',
    '/upcoming',
    '/tonight',
  ]) {
    assert.ok(corePathnames.includes(expected), `coreIndexNowPaths() must include ${expected}`);
  }

  const tonightSrc = readFileSync(path.resolve('src/app/(public)/tonight/page.tsx'), 'utf8');
  assert.doesNotMatch(tonightSrc, /\|\s*\$\{siteConfig\.name\}/);
  const embedSrc = readFileSync(path.resolve('src/app/embed/movie/[slug]/page.tsx'), 'utf8');
  assert.doesNotMatch(embedSrc, /\|\s*\$\{siteConfig\.name\}/);

  const maintainSrc = readFileSync(path.resolve('src/app/api/internal/seo-maintain/route.ts'), 'utf8');
  assert.match(maintainSrc, /revalidatePath\('\/studio',\s*'layout'\)/);
  assert.match(maintainSrc, /revalidatePath\('\/theme',\s*'layout'\)/);

  const schemaSrc = readFileSync(path.resolve('prisma/schema.prisma'), 'utf8');
  assert.match(schemaSrc, /@@index\(\[companyId(?:,\s*movieId)?\]/);
});

test('Anti-DMCA False-Positive Hardening: /movie/ route, zero WatchAction, clean copy, YouTube trailer labels & /dmca notice', () => {
  const moviePageSrc = readFileSync(path.resolve('src/app/(public)/movie/[slug]/page.tsx'), 'utf8');
  assert.doesNotMatch(moviePageSrc, /WatchAction/, 'Movie page must never emit WatchAction pointing to movieflix.site');
  assert.match(moviePageSrc, /Official Trailer Preview Only/);
  assert.match(moviePageSrc, /does not host, upload, or stream full-length movies/);

  const playerSrc = readFileSync(path.resolve('src/components/public/YouTubePlayer.tsx'), 'utf8');
  assert.match(playerSrc, /Official Trailer Preview · YouTube/);
  assert.match(playerSrc, /Play Official Trailer/);
  assert.match(playerSrc, /Open trailer on YouTube/);

  const footerSrc = readFileSync(path.resolve('src/components/public/Footer.tsx'), 'utf8');
  assert.match(footerSrc, /do not host,\s*upload, or stream full-length movies/i);
  assert.match(footerSrc, /TMDB API/);
  assert.match(footerSrc, /JustWatch/);

  const dmcaSrc = readFileSync(path.resolve('src/app/(public)/[info]/page.tsx'), 'utf8');
  assert.match(dmcaSrc, /Notice to Rights Holders & Anti-Piracy Agencies/);
  assert.match(dmcaSrc, /DigiGuardians/);
  assert.match(dmcaSrc, /17 U\.S\.C\. § 512\(c\)\(3\)/);
  assert.match(dmcaSrc, /17 U\.S\.C\. § 512\(g\)/);

  const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
  assert.match(proxySrc, /(?:targetP|p)athname\.startsWith\('\/embed\/watch\/'\)/);
  assert.match(proxySrc, /(?:targetP|p)athname\.startsWith\('\/watch\/'\)/);
  assert.match(proxySrc, /(?:targetP|p)athname\.startsWith\('\/movie\/'\)/);

  const aeo = buildMovieQuickFactsAndFaq({
    title: 'Do You Love Me',
    year: 2026,
    releaseDate: new Date('2026-06-01T00:00:00.000Z'),
    runtimeMinutes: 80,
    ageRating: null,
    mpaaRating: null,
    voteAverage: 7.5,
    voteCount: 50,
    genres: ['Documentary'],
    directors: ['Lana Daher'],
    cast: [],
    countries: ['Lebanon'],
    languages: ['Arabic'],
    hasActiveTrailer: true,
    providerNames: ['MUBI'],
  });
  for (const faq of aeo.faqs) {
    assert.doesNotMatch(faq.question, /watch .* online/i, 'FAQ must not emit "watch <title> online" piracy trigger');
  }
  assert.ok(
    aeo.faqs.some((f) => /does not host or stream full-length movies/i.test(f.answer)),
    'Streaming FAQ must state non-hosting disclaimer',
  );

  const tonightSrc = readFileSync(path.resolve('src/app/(public)/tonight/page.tsx'), 'utf8');
  assert.doesNotMatch(tonightSrc, /Free Movie/i, '/tonight must not use "Free Movie" piracy trigger');

  assert.equal(SITEMAP_SNAPSHOT_VERSION, 'v8');
});

test('OG Image Hardening: sanitizeOgText eliminates opentype.js lookupType 5 substFormat 3 scripts and all 7 OG routes use renderSafeOgImage', () => {
  assert.equal(sanitizeOgText('Timothée Chalamet — Bāhubali: Amélie’s Journey · HD'), "Timothee Chalamet - Bahubali: Amelie's Journey / HD");
  assert.equal(sanitizeOgText('هل تحبني', 'Do You Love Me'), 'Do You Love Me');
  assert.equal(sanitizeOgText('बाहुबली 🎬', 'Bahubali'), 'Bahubali');
  assert.equal(sanitizeOgText('องค์บาก · தமிழ்', 'Fallback Title'), 'Fallback Title');
  assert.equal(sanitizeOgText('Mix العربي Title — 2026', 'Fallback'), 'Mix Title - 2026');
  assert.match(sanitizeOgText('Dune: Part Two (2024) ★ ▶ 🎬', 'Dune'), /^[\x20-\x7E]+$/);
  assert.equal(sanitizeOgText('A very long movie title that must be cleanly truncated', 'Fallback', 20), 'A very long movie...');

  assert.equal(humanizeSlugFallback('arjun-reddy-470044', 'Discover Movies'), 'Arjun Reddy');
  assert.equal(humanizeSlugFallback('-1599383', 'Discover Movies'), 'Discover Movies');

  const allOgRoutes = [
    'src/app/opengraph-image.tsx',
    'src/app/(public)/movie/[slug]/opengraph-image.tsx',
    'src/app/(public)/movies-like/[slug]/opengraph-image.tsx',
    'src/app/(public)/collection/[slug]/opengraph-image.tsx',
    'src/app/(public)/person/[slug]/opengraph-image.tsx',
    'src/app/(public)/upcoming/opengraph-image.tsx',
    'src/app/(public)/tonight/opengraph-image.tsx',
  ];
  for (const relPath of allOgRoutes) {
    const src = readFileSync(path.resolve(relPath), 'utf8');
    assert.match(src, /renderSafeOgImage/, `${relPath} must render via buffered renderSafeOgImage`);
    assert.match(src, /sanitizeOgText/, `${relPath} must sanitize dynamic text via sanitizeOgText`);
    assert.doesNotMatch(src, /new ImageResponse\(/, `${relPath} must not stream unbuffered ImageResponse directly`);
  }

  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /bootRetryScheduled/);
});

test('DB Pool, SWR Facet Snapshot & CPU/OG Concurrency Hardening: preserveOnGlobalClear, OG semaphore, bounded findBySlug & thread caps', async () => {
  // 1. Slow site-wide aggregate caches survive routine clearAllPublicMemoryCaches()
  const slowCache = createMemoryCache<string>({
    maxEntries: 2,
    ttlMs: 60_000,
    preserveOnGlobalClear: true,
  });
  const normalCache = createMemoryCache<string>({
    maxEntries: 2,
    ttlMs: 60_000,
  });
  slowCache.set('facet', 'warm-value');
  normalCache.set('movie', 'evicted-value');
  clearAllPublicMemoryCaches();
  assert.equal(slowCache.get('facet'), 'warm-value');
  assert.equal(normalCache.get('movie'), undefined);

  // 2. Global OG render semaphore caps simultaneous CPU-heavy renders at MAX_CONCURRENT_OG_RENDERS
  let active = 0;
  let peak = 0;
  await Promise.all(
    Array.from({ length: 8 }, () =>
      runWithOgRenderConcurrencyLimit(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 15));
        active -= 1;
      }),
    ),
  );
  assert.ok(peak <= MAX_CONCURRENT_OG_RENDERS, `Expected OG concurrency peak <= ${MAX_CONCURRENT_OG_RENDERS}, got ${peak}`);
  assert.equal(peak, MAX_CONCURRENT_OG_RENDERS);

  // 3. Footer and all public HTML pages use non-blocking getCachedIndexableFacetGuides()
  const nonBlockingFacetCallers = [
    'src/components/public/Footer.tsx',
    'src/app/(public)/movie/[slug]/page.tsx',
    'src/app/(public)/genre/[slug]/page.tsx',
    'src/app/(public)/genre/[slug]/[year]/page.tsx',
    'src/app/(public)/origin/[slug]/page.tsx',
    'src/app/(public)/origin/[slug]/[genre]/page.tsx',
    'src/app/(public)/streaming/[slug]/page.tsx',
    'src/app/(public)/streaming/[slug]/[genre]/page.tsx',
    'src/app/(public)/streaming/[slug]/in/[country]/page.tsx',
    'src/app/(public)/year/[year]/page.tsx',
    'src/app/llms.txt/route.ts',
  ];
  for (const relPath of nonBlockingFacetCallers) {
    const src = readFileSync(path.resolve(relPath), 'utf8');
    assert.match(src, /getCachedIndexableFacetGuides\(/, `${relPath} must use non-blocking getCachedIndexableFacetGuides()`);
    assert.doesNotMatch(src, /MovieService\.getIndexableFacetGuides\(/, `${relPath} must not block HTTP response on getIndexableFacetGuides()`);
  }

  // 4. pg.Pool configures statement_timeout & keepAlive
  const prismaSrc = readFileSync(path.resolve('src/lib/prisma.ts'), 'utf8');
  assert.match(prismaSrc, /statement_timeout/);
  assert.match(prismaSrc, /keepAlive:\s*true/);
  assert.match(prismaSrc, /keepAliveInitialDelayMillis/);

  // 5. MovieRepository.findBySlug loads core row first & streaming/facet aggregates run per-platform sequentially
  const movieRepoSrc = readFileSync(path.resolve('src/lib/repositories/MovieRepository.ts'), 'utf8');
  assert.match(movieRepoSrc, /db\.movieGenre\.findMany/);
  assert.match(movieRepoSrc, /db\.movieWatchProviderLink\.findMany/);
  assert.match(movieRepoSrc, /set_config\('jit',\s*'off',\s*true\)/);
  assert.match(movieRepoSrc, /set_config\('work_mem',\s*\$\{`\$\{workMemMb\}MB`\},\s*true\)/);
  assert.match(movieRepoSrc, /WITH provider_movies AS \(/);
  assert.doesNotMatch(movieRepoSrc, /distinct_provider_movies AS MATERIALIZED/);

  // 5b. MovieService backs facet guides, streaming counts & Tier-1 territory guides with SWR disk snapshots
  const movieServiceSrc = readFileSync(path.resolve('src/lib/services/MovieService.ts'), 'utf8');
  assert.match(movieServiceSrc, /FACET_GUIDES_SNAPSHOT_KEY = 'indexable-facet-guides-v2'/);
  assert.match(movieServiceSrc, /STREAMING_COUNTS_SNAPSHOT_KEY = 'streaming-group-counts'/);
  assert.match(movieServiceSrc, /STREAMING_TERRITORY_SNAPSHOT_KEY = 'streaming-territory-guides-v1'/);

  // 5c. searchPublicCards & catalogStatsQuery avoid correlated OR EXISTS SubPlans (57014 timeouts)
  // and bound concurrent heavy catalog scans so 128 MB shared_buffers never thrashes disk I/O
  assert.match(movieRepoSrc, /origin_ids AS MATERIALIZED/);
  assert.match(movieRepoSrc, /buildFastPublicCardOrderBy/);
  const statsQuerySrc = readFileSync(path.resolve('src/lib/catalog-stats-query.ts'), 'utf8');
  assert.match(statsQuerySrc, /eligible AS MATERIALIZED/);
  assert.doesNotMatch(statsQuerySrc, /NOT MATERIALIZED/);

  let activeCatalog = 0;
  let peakCatalog = 0;
  await Promise.all(
    Array.from({ length: 10 }, () =>
      runBoundedCatalogQuery(async () => {
        activeCatalog += 1;
        peakCatalog = Math.max(peakCatalog, activeCatalog);
        await new Promise((r) => setTimeout(r, 15));
        activeCatalog -= 1;
      }),
    ),
  );
  assert.ok(
    peakCatalog <= MAX_CONCURRENT_CATALOG_QUERIES,
    `Expected catalog query peak <= ${MAX_CONCURRENT_CATALOG_QUERIES}, got ${peakCatalog}`,
  );
  assert.equal(peakCatalog, MAX_CONCURRENT_CATALOG_QUERIES);

  // 5d. PersonRepository & sitemap-data use notable-star partial index and back counts with SWR disk snapshots
  const personRepoSrc = readFileSync(path.resolve('src/lib/repositories/PersonRepository.ts'), 'utf8');
  assert.match(personRepoSrc, /getSitemapPersonMinPopularity/);
  assert.match(personRepoSrc, /runReadOnlyCatalogTransaction/);
  assert.match(personRepoSrc, /timeoutSec:\s*45/);
  assert.match(personRepoSrc, /workMemMb:\s*16/);

  const sitemapDataSrc = readFileSync(path.resolve('src/lib/sitemap-data.ts'), 'utf8');
  assert.match(sitemapDataSrc, /sitemap-person-count/);
  assert.match(sitemapDataSrc, /sitemap-movies-like-count/);

  // 6. start.sh & package-standalone.ts cap native threads and heap memory for 150% CPU container
  for (const relPath of ['start.sh', 'scripts/package-standalone.ts']) {
    const src = readFileSync(path.resolve(relPath), 'utf8');
    assert.match(src, /RAYON_NUM_THREADS/);
    assert.match(src, /UV_THREADPOOL_SIZE/);
    assert.match(src, /VIPS_CONCURRENCY/);
    assert.match(src, /max-old-space-size=1536/);
  }
});

test('Daily Auto-Import & SEO Sync Wiring: server scheduler, locked internal/admin endpoints, packaging flags & Admin UI', () => {
  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /runAutoImportSchedulerTick/);
  assert.match(serverSrc, /\/api\/internal\/auto-import/);
  assert.match(serverSrc, /ENABLE_AUTO_DAILY_IMPORT/);

  const internalRouteSrc = readFileSync(path.resolve('src/app/api/internal/auto-import/route.ts'), 'utf8');
  assert.match(internalRouteSrc, /hasValidRevalidationSecret\(request\)/);
  assert.match(internalRouteSrc, /DailyAutoImportService\.runCycle/);

  const adminRouteSrc = readFileSync(path.resolve('src/app/api/admin/imports/auto-sync/route.ts'), 'utf8');
  assert.match(adminRouteSrc, /requireAdmin\('read:imports'\)/);
  assert.match(adminRouteSrc, /requireAdmin\('write:imports'\)/);

  const packSrc = readFileSync(path.resolve('scripts/package-standalone.ts'), 'utf8');
  assert.match(packSrc, /upsertEnvVar\(rawEnv,\s*'ENABLE_AUTO_DAILY_IMPORT',\s*'true'/);
  assert.match(packSrc, /upsertEnvVar\(rawEnv,\s*'AUTO_IMPORT_HOUR_UTC',\s*'20'/);
  assert.match(packSrc, /upsertEnvVar\(rawEnv,\s*'DB_STATEMENT_TIMEOUT_MS',\s*'30000'/);
  assert.match(packSrc, /'DIRECT_DATABASE_URL'/);

  const bulkPanelSrc = readFileSync(path.resolve('src/components/admin/imports/BulkImportPanel.tsx'), 'utf8');
  assert.match(bulkPanelSrc, /Automatic Daily Import/);
  assert.match(bulkPanelSrc, /Run Daily Sync Now/);
  assert.match(bulkPanelSrc, /QUEUED FOR AUTO-WORKER/);
  assert.match(bulkPanelSrc, /timeZone:\s*'Asia\/Jakarta'/);
});

test('Deep Forensic Audit Regressions: P0 state round-trip, security auth/redirect, XML feed, SQL dedup & UTC, OG SSRF, shard regex, anti-DMCA', async () => {
  // 1. P0-1: Disk snapshot round-trip for DailyAutoImportService survives reviveDates without resetting state
  const { mkdtempSync, rmSync } = await import('node:fs');
  const os = await import('node:os');
  const tmpCacheDir = mkdtempSync(path.join(os.tmpdir(), 'mf-auto-import-state-'));
  const prevCacheDir = process.env.SITEMAP_CACHE_DIR;
  process.env.SITEMAP_CACHE_DIR = tmpCacheDir;
  try {
    const { writePublicSnapshot } = await import('../src/lib/public-catalog-snapshot');
    const {
      AUTO_IMPORT_STATE_SNAPSHOT_KEY,
      DailyAutoImportService,
      isDailyAutoImportDue,
    } = await import('../src/lib/services/DailyAutoImportService');

    const now = new Date('2026-12-06T20:30:00.000Z');
    await writePublicSnapshot(AUTO_IMPORT_STATE_SNAPSHOT_KEY, {
      lastDailyDate: '2026-12-06',
      lastRunAt: '2026-12-06T20:05:00.000Z',
      lastCompletedAt: '2026-12-06T20:10:00.000Z',
      lastMode: 'daily',
      lastError: null,
      nextRetryAfterAt: null,
      lastSummary: null,
    });
    const loaded = await DailyAutoImportService.readState();
    assert.equal(loaded.lastDailyDate, '2026-12-06');
    assert.equal(typeof loaded.lastRunAt, 'string');
    assert.equal(loaded.lastRunAt, '2026-12-06T20:05:00.000Z');
    assert.equal(isDailyAutoImportDue(loaded, 20, now), false);

    // First-boot daytime wait (not inside 03:00-05:00 WIB window -> waits for schedule)
    const daytimeUtc = new Date('2026-12-06T10:00:00.000Z'); // 17:00 WIB
    assert.equal(isDailyAutoImportDue(null, 20, daytimeUtc), false);
    const insideWindowUtc = new Date('2026-12-06T20:30:00.000Z'); // 03:30 WIB
    assert.equal(isDailyAutoImportDue(null, 20, insideWindowUtc), true);

    // Pre-flight TMDB token guard aborts cleanly without mutating queues
    const missingTokenRes = await DailyAutoImportService.runCycle({
      mode: 'daily',
      deps: {
        hasTmdbToken: () => false,
        readState: async () => null,
        writeState: async () => {},
      },
    });
    assert.equal(missingTokenRes.skipped, true);
    assert.equal(missingTokenRes.reason, 'missing_tmdb_token');
  } finally {
    if (prevCacheDir === undefined) delete process.env.SITEMAP_CACHE_DIR;
    else process.env.SITEMAP_CACHE_DIR = prevCacheDir;
    rmSync(tmpCacheDir, { recursive: true, force: true });
  }

  // 2. P0-2 & P0-3: Admin imports GET routes enforce requireAdmin & proxy.ts prevents apex //evil.com Open Redirect
  const importsListRoute = readFileSync(path.resolve('src/app/api/admin/imports/route.ts'), 'utf8');
  assert.match(importsListRoute, /export const GET[\s\S]*?await requireAdmin\('read:imports'\)/);
  const importsItemRoute = readFileSync(path.resolve('src/app/api/admin/imports/[id]/route.ts'), 'utf8');
  assert.match(importsItemRoute, /export const GET[\s\S]*?await requireAdmin\('read:imports'\)/);

  const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
  assert.match(proxySrc, /canonical\.pathname = `\/\$\{(?:targetP|p)athname\.replace\(\/\^\\\/\+\/, ''\)\}`/);
  assert.match(proxySrc, /decodedWatchParam !== '\.\.'/);

  // 3. P0-4: RSS /feed.xml escapes siteConfig.description (& -> &amp;) and all URLs
  const seoServiceSrc = readFileSync(path.resolve('src/lib/services/SeoService.ts'), 'utf8');
  assert.match(seoServiceSrc, /<description>\$\{escapeXml\(siteConfig\.description\)\}<\/description>/);

  // 4. P0-5 & P0-6: Multi-country single-branch SQL uses SELECT DISTINCT, and fast CTE emits explicit UTC Z timestamps
  const { catalogStatsQuery } = await import('../src/lib/catalog-stats-query');
  const usSql = catalogStatsQuery({ countryCodes: ['US', 'CA'] });
  assert.match(usSql.strings.join(' '), /SELECT DISTINCT sub\."movieId"/);
  const movieRepoSrc = readFileSync(path.resolve('src/lib/repositories/MovieRepository.ts'), 'utf8');
  assert.match(movieRepoSrc, /to_char\(m\."releaseDate", 'YYYY-MM-DD"T"HH24:MI:SS\.MS"Z"'\)/);
  assert.match(movieRepoSrc, /ORDER BY \$\{fastOrderClauses\.outer\}/);

  // 5. H3: isTransientDatabaseError recognizes PostgreSQL 57014 & Prisma meta errors
  const { isTransientDatabaseError } = await import('../src/lib/database-errors');
  assert.equal(
    isTransientDatabaseError({
      code: 'P2039',
      meta: { driverAdapterError: { message: 'canceling statement due to statement timeout', code: '57014' } },
    }),
    true,
  );

  // 6. OG hardening: concurrency=1 & strict HTTPS CDN allowlist rejects SSRF/CSS injection
  const { resolveOgImageUrl } = await import('../src/lib/og-image');
  assert.equal(MAX_CONCURRENT_OG_RENDERS, 1);
  assert.equal(resolveOgImageUrl('https://image.tmdb.org/t/p/w780/abc.jpg'), 'https://image.tmdb.org/t/p/w780/abc.jpg');
  assert.equal(resolveOgImageUrl('http://169.254.169.254/latest/meta-data/'), '');
  assert.equal(resolveOgImageUrl('https://evil.example/img.jpg'), '');
  assert.equal(resolveOgImageUrl('/relative/path.png'), '');
  assert.equal(resolveOgImageUrl('https://image.tmdb.org/t/p/w780/a)b.jpg'), '');

  // 7. Sitemap shard regex never misclassifies /sitemaps/movies-like-1 as a movie shard
  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /MOVIE_SHARD_PATH_RE = \/\^\\\/sitemaps\\\/movies-\\d\+\$\//);
  assert.doesNotMatch(serverSrc, /entry\.loc\.includes\('\/sitemaps\/movies-'\)/);

  // 8. Residual Anti-DMCA copy removed from BrowseNav, streaming-catalog & franchise-guides
  const browseNavSrc = readFileSync(path.resolve('src/components/public/BrowseNav.tsx'), 'utf8');
  assert.doesNotMatch(browseNavSrc, /Where to watch/i);
  const streamingCatalogSrc = readFileSync(path.resolve('src/lib/streaming-catalog.ts'), 'utf8');
  assert.doesNotMatch(streamingCatalogSrc, /free streaming/i);
  const franchiseGuidesSrc = readFileSync(path.resolve('src/lib/franchise-guides.ts'), 'utf8');
  assert.doesNotMatch(franchiseGuidesSrc, /Watch all \$\{count\}/i);
});

test('57014 Statement Timeout Remediation: PersonRepository bio index-only CTE, unified Deferred Join catalog & search, rate limit, 6h passive warmup & CF CSP', async () => {
  // 1. PersonRepository uses idx_people_sitemap_notable_v7 predicate (popularity >= minPop + bio >= 160 + headshot)
  const personRepoSrc = readFileSync(path.resolve('src/lib/repositories/PersonRepository.ts'), 'utf8');
  assert.match(personRepoSrc, /LENGTH\(BTRIM\(COALESCE\(p\."biography", ''\)\)\) >= 160/);
  assert.match(personRepoSrc, /p\."popularity" >= \$\{minPop\}/);
  assert.match(personRepoSrc, /ORDER BY (?:p|ep)\."popularity" DESC, (?:p|ep)\."id" ASC/);
  assert.match(personRepoSrc, /workMemMb:\s*16/);

  // 2. sitemap-data respects 24h person count TTL & 6h minimum force-refresh interval
  const sitemapDataSrc = readFileSync(path.resolve('src/lib/sitemap-data.ts'), 'utf8');
  assert.match(sitemapDataSrc, /PERSON_COUNT_FRESH_TTL_MS = 24 \* 3_600_000/);
  assert.match(sitemapDataSrc, /PERSON_COUNT_FORCE_MIN_AGE_MS = 6 \* 3_600_000/);

  // 3. server.js periodic timer runs passive warmup every 6h instead of force-rebuilding every 4h
  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /setInterval\(\(\) => \{\s*void runWarmup\(false\);\s*\},\s*6 \* 3600 \* 1000\)/);
  assert.doesNotMatch(serverSrc, /setInterval\(\(\) => \{\s*void runWarmup\(true\);\s*\},\s*4 \* 3600 \* 1000\)/);

  // 4. MovieRepository unifies searchPublicCards & PUBLISHED search onto executeFastPublicCardQuery
  const movieRepoSrc = readFileSync(path.resolve('src/lib/repositories/MovieRepository.ts'), 'utf8');
  assert.match(movieRepoSrc, /executeFastPublicCardQuery/);
  assert.match(movieRepoSrc, /company_ids AS MATERIALIZED/);
  assert.match(movieRepoSrc, /keyword_ids AS MATERIALIZED/);
  assert.match(movieRepoSrc, /collection_ids AS MATERIALIZED/);
  assert.match(movieRepoSrc, /tag_ids AS MATERIALIZED/);
  assert.match(movieRepoSrc, /PUBLIC_SEARCH_TOTAL_CAP = 2400/);
  assert.match(movieRepoSrc, /capSearchTotal:\s*Boolean\(params\.search\)/);
  // countOriginGroups & originGenre push published_movies BEFORE UNION
  assert.match(movieRepoSrc, /JOIN published_movies pm ON pm\."id" = mc\."movieId"/);
  assert.match(movieRepoSrc, /JOIN published_movies pm ON pm\."id" = ml\."movieId"/);

  // 5. Runtime behavior check: MovieRepository.search() caps totalCapped when rawTotal > 2400
  const { MovieRepository, PUBLIC_SEARCH_TOTAL_CAP } = await import('../src/lib/repositories/MovieRepository');
  const fakeDb = {
    $transaction: async (fn: (tx: any) => Promise<any>) =>
      fn({
        $queryRaw: async (sql: any) => {
          const joined = Array.isArray(sql?.strings) ? sql.strings.join(' ') : '';
          if (joined.includes('set_config')) return [];
          return [
            {
              total: PUBLIC_SEARCH_TOTAL_CAP + 1,
              cards: [
                {
                  id: 'm1',
                  title: 'The Example',
                  slug: 'the-example-1',
                  posterUrl: null,
                  releaseDate: '2026-01-01T00:00:00.000Z',
                  runtimeMinutes: 100,
                  mpaaRating: 'PG-13',
                  voteAverage: 7.5,
                },
              ],
            },
          ];
        },
      }),
    $queryRaw: async () => [],
  } as any;
  const searchRes = await MovieRepository.search(
    { search: 'the', status: 'PUBLISHED', skip: 0, take: 24 },
    fakeDb,
  );
  assert.equal(searchRes.total, PUBLIC_SEARCH_TOTAL_CAP);
  assert.equal(searchRes.totalCapped, true);
  assert.equal(searchRes.data.length, 1);
  assert.ok(searchRes.data[0].releaseDate instanceof Date);

  // 6. /api/search enforces RateLimitTiers.SEARCH once via apiHandler (no double-counting) & /search displays 2,400+ when capped
  const apiSearchSrc = readFileSync(path.resolve('src/app/api/search/route.ts'), 'utf8');
  assert.match(apiSearchSrc, /export const GET = apiHandler\(/);
  assert.doesNotMatch(apiSearchSrc, /enforceRateLimit\(/);
  const apiHandlerSrc = readFileSync(path.resolve('src/lib/api/handler.ts'), 'utf8');
  assert.match(apiHandlerSrc, /path\.startsWith\('\/api\/search'\)[\s\S]{0,80}RateLimitTiers\.SEARCH/);
  const searchPageSrc = readFileSync(path.resolve('src/app/(public)/search/page.tsx'), 'utf8');
  assert.match(searchPageSrc, /totalCapped/);
  assert.match(searchPageSrc, /voteCount:\s*\{\s*sort:\s*'desc',\s*nulls:\s*'last'\s*\}/);

  // 7. next.config.ts permits Cloudflare Web Analytics beacon
  const nextConfigSrc = readFileSync(path.resolve('next.config.ts'), 'utf8');
  assert.match(nextConfigSrc, /https:\/\/static\.cloudflareinsights\.com/);
  assert.match(nextConfigSrc, /https:\/\/cloudflareinsights\.com/);
});

test('Malformed Next-Router-State-Tree guard: matches Next.js 16 flightRouterStateSchema and blocks scanner/legacy headers in proxy.ts', async () => {
  const { isValidNextRouterStateTreeHeader } = await import('../src/lib/security/router-state');
  const { createRequire } = await import('node:module');
  const req = createRequire(path.resolve('package.json'));
  const { parseAndValidateFlightRouterState } = req(
    'next/dist/server/app-render/parse-and-validate-flight-router-state',
  ) as { parseAndValidateFlightRouterState: (raw?: string) => unknown };

  const validSamples = [
    encodeURIComponent(JSON.stringify(['', {}])),
    encodeURIComponent(JSON.stringify(['', { children: ['(public)', { children: ['__PAGE__', {}] }] }])),
    encodeURIComponent(
      JSON.stringify([
        '',
        {
          children: [
            '(public)',
            {
              children: [
                'movie',
                {
                  children: [
                    ['slug', 'other-mommy-1400837', 'd', null],
                    { children: ['__PAGE__', {}, null, null] },
                  ],
                },
              ],
            },
          ],
        },
        null,
        'refetch',
        4,
      ]),
    ),
    encodeURIComponent(
      JSON.stringify([
        '',
        { children: [['slug', 'a24', 'd', ['upcoming', 'movies']], {}] },
        ['/studio/a24', 'search'],
        'inside-shared-layout',
        1,
        'extra',
      ]),
    ),
  ];

  const invalidSamples = [
    '',
    'not-json',
    '%E0%A4%A',
    '{}',
    '[]',
    encodeURIComponent(JSON.stringify(['only-one'])),
    // Next.js 14/15 legacy boolean 5th tuple element (rejected by Next.js 16 number() schema)
    encodeURIComponent(JSON.stringify(['', { children: ['__PAGE__', {}] }, null, null, true])),
    // Next.js 14/15 legacy 3-element dynamic segment (missing 4th staticSiblings element)
    encodeURIComponent(JSON.stringify(['', { children: [['slug', 'foo', 'd'], {}] }])),
    // Invalid dynamic param type
    encodeURIComponent(JSON.stringify(['', { children: [['slug', 'foo', 'invalid-type', null], {}] }])),
    // Invalid refresh marker
    encodeURIComponent(JSON.stringify(['', {}, null, 'bogus-marker'])),
    // Null at index 5 (superstruct optional(string()) rejects null)
    encodeURIComponent(JSON.stringify(['', {}, null, null, null, null])),
    // Extra 7th tuple element
    encodeURIComponent(JSON.stringify(['', {}, null, null, null, 'ok', 'extra'])),
    // Duplicate comma-joined headers
    `${encodeURIComponent(JSON.stringify(['', {}]))}, ${encodeURIComponent(JSON.stringify(['', {}]))}`,
    // Oversized >40KB payload
    'a'.repeat(40_001),
  ];

  for (const sample of validSamples) {
    assert.equal(isValidNextRouterStateTreeHeader(sample), true, `Expected valid sample to pass: ${sample}`);
    assert.doesNotThrow(() => parseAndValidateFlightRouterState(sample), `Next.js must also accept: ${sample}`);
  }

  for (const sample of invalidSamples) {
    assert.equal(isValidNextRouterStateTreeHeader(sample), false, `Expected invalid sample to fail: ${sample.slice(0, 80)}`);
    assert.throws(() => parseAndValidateFlightRouterState(sample), `Next.js must also reject: ${sample.slice(0, 80)}`);
  }

  const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
  assert.match(proxySrc, /isValidNextRouterStateTreeHeader/);
  assert.match(proxySrc, /status:\s*400/);

  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /parse-and-validate-flight-router-state/);
  assert.match(serverSrc, /isValidRouterStateHeader/);
  assert.match(serverSrc, /res\.statusCode = 400/);
});

test('Waves 1-5 TMDB API Efficiency, Trending Hub, Rich SEO, Decade Guides, Quick Preview & Command Bar Regressions', () => {
  // Wave 1: Person enrichment gate skips 0-vote DRAFT movies (saves 60-75% TMDB calls)
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 0, popularity: 0.4 }), false);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 4, popularity: 4.9 }), false);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: true, voteCount: 0, popularity: 0.2 }), true);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 5, popularity: 1.0 }), true);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 0, popularity: 8.5 }), true);

  // Wave 1: TMDB Trending snapshot preserves dayRank & weekRank independently (0 extra TMDB calls)
  const sampleSnapshot = {
    fetchedAt: '2026-12-10T00:00:00.000Z',
    items: [
      { tmdbId: 101, rank: 1, dayRank: 1, weekRank: 3, popularity: 200, voteCount: 500, voteAverage: 7.8 },
      { tmdbId: 202, rank: 2, dayRank: 2, weekRank: 1, popularity: 180, voteCount: 300, voteAverage: 8.1 },
      { tmdbId: 303, rank: 3, dayRank: null, weekRank: 2, popularity: 120, voteCount: 150, voteAverage: 7.4 },
    ],
  };
  assert.deepEqual([...buildTmdbTrendingRankMap(sampleSnapshot, 'day').entries()], [[101, 1], [202, 2]]);
  assert.deepEqual([...buildTmdbTrendingRankMap(sampleSnapshot, 'week').entries()], [[202, 1], [303, 2], [101, 3]]);
  assert.deepEqual([...buildTmdbTrendingRankMap(sampleSnapshot, 'combined').entries()], [[101, 1], [202, 2], [303, 3]]);

  // Wave 2: Live Trending hub, IndexNow core URLs, OG image safety & VideoObject schema
  assert.equal(POPULAR_CATALOG[0]?.slug, 'trending');
  const corePaths = coreIndexNowPaths().map((url) => new URL(url).pathname);
  for (const expected of ['/popular/trending', '/popular/most-popular', '/popular/top-rated', '/popular/latest-releases', '/decade/2020s']) {
    assert.ok(corePaths.includes(expected), `coreIndexNowPaths() must include ${expected}`);
  }

  assert.equal(formatIsoDurationSeconds(138), 'PT2M18S');
  assert.equal(formatIsoDurationSeconds(3665), 'PT1H1M5S');
  assert.equal(formatIsoDurationSeconds(0), undefined);
  const videoNode = trailerSchema({
    videoId: 'dQw4w9WgXcQ',
    title: 'Official Trailer',
    movieTitle: 'The Odyssey',
    year: 2026,
    description: 'Official trailer preview.',
    publishedDate: null,
    fallbackCreatedAt: new Date('2026-11-01T12:00:00.000Z'),
    durationSeconds: 145,
  });
  assert.ok(videoNode);
  assert.equal(videoNode.duration, 'PT2M25S');
  assert.equal(videoNode.uploadDate, '2026-11-01T12:00:00.000Z');
  assert.ok(videoNode.publisher && '@id' in videoNode.publisher);

  const popularOgSrc = readFileSync(path.resolve('src/app/(public)/popular/[mode]/opengraph-image.tsx'), 'utf8');
  assert.match(popularOgSrc, /renderSafeOgImage/);
  assert.match(popularOgSrc, /sanitizeOgText/);

  // Wave 3 & Anti-DMCA compliance across all new/modified public surfaces
  const quickModalSrc = readFileSync(path.resolve('src/components/public/QuickTrailerModalProvider.tsx'), 'utf8');
  assert.match(quickModalSrc, /Official Trailer Preview · YouTube/);
  assert.match(quickModalSrc, /not full movie/i);
  assert.doesNotMatch(quickModalSrc, /WatchAction|watch free|stream free/i);

  const gallerySrc = readFileSync(path.resolve('src/components/movie/TrailerGalleryPlayer.tsx'), 'utf8');
  assert.match(gallerySrc, /role="tablist"/);

  const upcomingSrc = readFileSync(path.resolve('src/app/(public)/upcoming/page.tsx'), 'utf8');
  assert.doesNotMatch(upcomingSrc, /Where to Stream/i);
  assert.match(upcomingSrc, /Licensed Streaming Guides/);

  // Wave 4: Cinema Decade guides (1950s–2020s), revalidation & proxy pagination
  assert.equal(DECADE_CATALOG.length, 8);
  const nineties = getDecadeCatalogItem('1990s');
  assert.ok(nineties && nineties.startYear === 1990 && nineties.endYear === 1999);
  assert.equal(getDecadeYears(nineties).length, 10);
  assert.ok(buildDecadeFaqs(nineties, 4200, ['The Matrix', 'Se7en']).length >= 3);
  assert.equal(isAllowedRevalidationPath('/decade/1990s'), true);

  const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
  const pagMatch = proxySrc.match(/const paginatedPublicPath\s*=\s*(\/[^\n]+\/);/);
  assert.ok(pagMatch);
  assert.equal(new RegExp(pagMatch[1].slice(1, -1)).test('/decade/1990s'), true);

  // Wave 5: Multi-entity Cmd+K search & Trending Now Tonight preset
  assert.ok(TONIGHT_MOODS.some((m) => m.id === 'trending'), 'TONIGHT_MOODS must include trending preset');
  const navSearchSrc = readFileSync(path.resolve('src/components/public/NavbarSearch.tsx'), 'utf8');
  const navbarSrc = readFileSync(path.resolve('src/components/public/Navbar.tsx'), 'utf8');
  assert.match(navSearchSrc, /\/api\/trending/);
  assert.match(navbarSrc, /STREAMING_CATALOG/);
  assert.match(navbarSrc, /DECADE_CATALOG/);
  assert.match(navSearchSrc, /ArrowDown/);
});

test('Waves 1-5 TMDB Efficiency, Live Trending Hub, SEO Perfection, Quick Trailer, Decades & Cmd+K', async () => {
  const { shouldEnqueuePersonEnrichment } = await import('../src/lib/services/import-service');
  const { buildTmdbTrendingRankMap } = await import('../src/lib/tmdb/trending');
  const { trailerSchema, formatIsoDurationSeconds } = await import('../src/lib/trailer-schema');
  const { POPULAR_CATALOG } = await import('../src/lib/public-catalog');
  const { DECADE_CATALOG, getDecadeCatalogItem, getDecadeYears, buildDecadeFaqs } = await import(
    '../src/lib/decade-catalog'
  );
  const { coreIndexNowPaths } = await import('../src/lib/indexnow');
  const { TONIGHT_MOODS } = await import('../src/lib/tonight-types');

  // Wave 1: Person enrichment gate saves 60-75% daily TMDB calls on 0-vote DRAFT movies
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 0, popularity: 1.2 }), false);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 4, popularity: 4.9 }), false);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: true, voteCount: 0, popularity: 0.5 }), true);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 5, popularity: 1.0 }), true);
  assert.equal(shouldEnqueuePersonEnrichment({ qualityReady: false, voteCount: 0, popularity: 8.5 }), true);

  // Wave 1: TMDB Trending snapshot preserves independent Today vs This Week rank order
  const sampleSnap = {
    fetchedAt: '2026-12-10T09:00:00.000Z',
    items: [
      { tmdbId: 101, rank: 1, dayRank: 1, weekRank: 3, popularity: 300, voteCount: 120, voteAverage: 7.8 },
      { tmdbId: 202, rank: 2, dayRank: 2, weekRank: 1, popularity: 250, voteCount: 500, voteAverage: 8.1 },
      { tmdbId: 303, rank: 3, dayRank: null, weekRank: 2, popularity: 190, voteCount: 90, voteAverage: 6.9 },
    ],
  };
  const dayMap = buildTmdbTrendingRankMap(sampleSnap, 'day');
  const weekMap = buildTmdbTrendingRankMap(sampleSnap, 'week');
  assert.deepEqual([...dayMap.entries()], [
    [101, 1],
    [202, 2],
  ]);
  assert.deepEqual([...weekMap.entries()], [
    [202, 1],
    [303, 2],
    [101, 3],
  ]);

  // Wave 2: Popular catalog includes live `trending`, IndexNow includes all popular & decade hubs
  assert.equal(POPULAR_CATALOG[0]?.slug, 'trending');
  const indexNowCore = coreIndexNowPaths();
  for (const required of ['/popular/trending', '/popular/most-popular', '/popular/top-rated', '/popular/latest-releases', '/decade/2020s']) {
    assert.ok(indexNowCore.some((u) => u.endsWith(required)), `coreIndexNowPaths must include ${required}`);
  }

  // Wave 2: VideoObject emits ISO-8601 duration, publisher, and createdAt fallback uploadDate
  assert.equal(formatIsoDurationSeconds(138), 'PT2M18S');
  assert.equal(formatIsoDurationSeconds(3665), 'PT1H1M5S');
  assert.equal(formatIsoDurationSeconds(0), undefined);
  const videoObj = trailerSchema({
    videoId: 'dQw4w9WgXcQ',
    movieTitle: 'Sample Movie',
    year: 2026,
    title: 'Official Trailer',
    description: 'Official trailer preview.',
    publishedDate: null,
    fallbackCreatedAt: new Date('2026-11-01T12:00:00.000Z'),
    durationSeconds: 145,
  });
  assert.ok(videoObj);
  assert.equal(videoObj.duration, 'PT2M25S');
  assert.equal(videoObj.uploadDate, '2026-11-01T12:00:00.000Z');
  assert.ok(videoObj.publisher && typeof videoObj.publisher === 'object');

  // Wave 4: Cinema Decade catalog (8 decades 1950s-2020s)
  assert.equal(DECADE_CATALOG.length, 8);
  const nineties = getDecadeCatalogItem('1990s');
  assert.ok(nineties);
  assert.deepEqual(getDecadeYears(nineties, 2026), [1999, 1998, 1997, 1996, 1995, 1994, 1993, 1992, 1991, 1990]);
  assert.equal(buildDecadeFaqs(nineties, 1200, ['The Matrix', 'Se7en']).length, 3);

  // Wave 5: Tonight picker includes Trending Now mood preset
  assert.ok(TONIGHT_MOODS.some((m) => m.id === 'trending'));

  // Structural & Anti-DMCA compliance across all new/modified public surfaces
  const homeRepoSrc = readFileSync(path.resolve('src/lib/repositories/HomepageRepository.ts'), 'utf8');
  assert.match(homeRepoSrc, /qualityRecentFeatureFilter/);
  assert.match(homeRepoSrc, /viewAllLink:\s*'\/popular\/trending'/);
  assert.match(homeRepoSrc, /viewAllLink = '\/upcoming'/);

  const quickTrailerSrc = readFileSync(path.resolve('src/components/public/QuickTrailerModalProvider.tsx'), 'utf8');
  assert.match(quickTrailerSrc, /Official Trailer Preview/);
  assert.match(quickTrailerSrc, /Promotional trailer only/);
  assert.doesNotMatch(quickTrailerSrc, /WatchAction|watch free|watch online|stream free/i);

  const upcomingSrc = readFileSync(path.resolve('src/app/(public)/upcoming/page.tsx'), 'utf8');
  assert.doesNotMatch(upcomingSrc, /Where to Stream/i);
  assert.match(upcomingSrc, /Licensed Streaming Guides/);

  const llmsSrc = readFileSync(path.resolve('src/app/llms.txt/route.ts'), 'utf8');
  assert.match(llmsSrc, /Currently Trending Movies/);
  assert.match(llmsSrc, /\/decade\//);

  const searchSrc = readFileSync(path.resolve('src/components/public/NavbarSearch.tsx'), 'utf8');
  const navShellSrc = readFileSync(path.resolve('src/components/public/Navbar.tsx'), 'utf8');
  assert.match(searchSrc, /\/api\/trending/);
  assert.match(navShellSrc, /DECADE_CATALOG/);
});

test('3 GiB Disk Quota Protection: memory-only ISR (isrFlushToDisk: false), bounded 64 MB RAM cache, route-cache cleanup & pack exclusion', () => {
  const nextConfigSrc = readFileSync(path.resolve('next.config.ts'), 'utf8');
  assert.match(nextConfigSrc, /cacheMaxMemorySize:\s*64\s*\*\s*1024\s*\*\s*1024/);
  assert.match(nextConfigSrc, /isrFlushToDisk:\s*false/);
  assert.match(nextConfigSrc, /maximumDiskCacheSize:\s*0/);

  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /path\.join\(dir,\s*'\.next',\s*'server',\s*'route-cache'\)/);
  assert.match(serverSrc, /1\s*\*\s*3600\s*\*\s*1000/);

  const packSrc = readFileSync(path.resolve('scripts/package-standalone.ts'), 'utf8');
  assert.match(packSrc, /new Set\(\['route-cache'\]\)/);
  assert.match(packSrc, /"\$ROOT\/\.next\/server\/route-cache"/);
});

test('53300 Catalog Queue Stampede Protection: stale-on-error SWR cache, preserve heavy caches during auto-import, queue depth >= 48 & stats fallback', async () => {
  // 1. Memory cache serves stale value on transient loader error (e.g. 53300 queue full) instead of crashing HTTP 500
  const swrCache = createMemoryCache<string>({
    maxEntries: 4,
    ttlMs: 25,
    preserveOnGlobalClear: true,
    staleOnErrorMs: 5_000,
  });
  const first = await swrCache.getOrLoad('hub-stats', async () => 'warm-stats-v1');
  assert.equal(first, 'warm-stats-v1');
  await new Promise((r) => setTimeout(r, 40));
  // Strict get() sees expired entry as undefined, while getOrLoad() falls back to stale on 53300
  assert.equal(swrCache.get('hub-stats'), undefined);
  const recovered = await swrCache.getOrLoad('hub-stats', async () => {
    const err = new Error('Catalog query wait queue is full') as Error & { code?: string };
    err.code = '53300';
    throw err;
  });
  assert.equal(recovered, 'warm-stats-v1');

  // 2. DailyAutoImportService preserves heavy 60-min aggregate caches, soft-expires SWR catalog caches,
  //    and refreshes the compact PUBLISHED streaming Materialized Views on catalog mutation
  const autoImportSrc = readFileSync(path.resolve('src/lib/services/DailyAutoImportService.ts'), 'utf8');
  assert.doesNotMatch(autoImportSrc, /clearAllPublicMemoryCaches\(\{\s*includeHeavy:\s*true\s*\}\)/);
  assert.match(autoImportSrc, /clearAllPublicMemoryCaches\(\{\s*softExpire:\s*true\s*\}\)/);
  assert.match(autoImportSrc, /refreshPublicProviderViews/);

  // 3. MovieRepository raises queue depth to >= 48 while calibrating heavy concurrent DB slots to 2 (128 MB shared_buffers)
  const { MAX_CONCURRENT_CATALOG_QUERIES, MAX_CATALOG_QUEUE_DEPTH } = await import(
    '../src/lib/repositories/MovieRepository'
  );
  assert.equal(MAX_CONCURRENT_CATALOG_QUERIES, 2);
  assert.ok(MAX_CATALOG_QUEUE_DEPTH >= 48, `Expected MAX_CATALOG_QUEUE_DEPTH >= 48, got ${MAX_CATALOG_QUEUE_DEPTH}`);

  // 4. MovieService keeps popularHubCountsCache across routine clears and degrades getCatalogStats cleanly on transient DB errors
  const movieServiceSrc = readFileSync(path.resolve('src/lib/services/MovieService.ts'), 'utf8');
  assert.match(movieServiceSrc, /popularHubCountsCache[\s\S]{0,220}preserveOnGlobalClear:\s*true/);
  assert.match(movieServiceSrc, /getCatalogStats[\s\S]{0,360}isTransientDatabaseError\(error\)/);
});

test('Dual-Lane Catalog Semaphore & SEO-Safe HTTP 503 Overload Guard: fast public pages never stall behind heavy background queries', async () => {
  const {
    MAX_CONCURRENT_CATALOG_QUERIES,
    MAX_CONCURRENT_FAST_CATALOG_QUERIES,
    MAX_FAST_CATALOG_QUEUE_DEPTH,
    runBoundedCatalogQuery,
    runFastCatalogQuery,
  } = await import('../src/lib/repositories/MovieRepository');

  assert.equal(MAX_CONCURRENT_CATALOG_QUERIES, 2);
  assert.equal(MAX_CONCURRENT_FAST_CATALOG_QUERIES, 4);
  assert.ok(MAX_FAST_CATALOG_QUEUE_DEPTH >= 80);

  // Occupy ALL 3 heavy background slots; fast public catalog queries must still run immediately in parallel
  let releaseHeavy!: () => void;
  const heavyGate = new Promise<void>((resolve) => {
    releaseHeavy = resolve;
  });
  let heavyEntered = 0;
  const heavyTasks = Array.from({ length: MAX_CONCURRENT_CATALOG_QUERIES }, () =>
    runBoundedCatalogQuery(async () => {
      heavyEntered += 1;
      await heavyGate;
    }, 'heavy'),
  );
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(heavyEntered, MAX_CONCURRENT_CATALOG_QUERIES);

  let fastActive = 0;
  let fastPeak = 0;
  const fastResults = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      runFastCatalogQuery(async () => {
        fastActive += 1;
        fastPeak = Math.max(fastPeak, fastActive);
        await new Promise((r) => setTimeout(r, 15));
        fastActive -= 1;
        return idx;
      }),
    ),
  );
  releaseHeavy();
  await Promise.all(heavyTasks);

  assert.equal(fastResults.length, 10);
  assert.equal(fastPeak, MAX_CONCURRENT_FAST_CATALOG_QUERIES);

  // Verify server.js upgrades 500 -> 503 + Retry-After: 10 when AsyncLocalStorage flags transientOverload
  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /__movieflixRequestOverloadStore/);
  assert.match(serverSrc, /transientOverload/);
  assert.match(serverSrc, /setOverloadHdr\('Retry-After',\s*retryAfter\)/);
  assert.match(serverSrc, /this\.statusCode = 503/);
});

test('57014 Forensic Remediation: PostgreSQL statement timeout flags HTTP 503, soft-expire preserves stale fallback, MVs & index-aligned SQL wired', async () => {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const { runFastCatalogQuery } = await import('../src/lib/repositories/MovieRepository');

  // 1. Verify a PostgreSQL 57014 / P2010 statement timeout thrown inside fn() flags transientOverload=true
  //    so server.js returns SEO-safe HTTP 503 + Retry-After: 10 instead of HTTP 500.
  const storeKey = '__movieflixRequestOverloadStore';
  const g = globalThis as Record<string, unknown>;
  const prevStore = g[storeKey];
  const testAls = new AsyncLocalStorage<{ transientOverload: boolean }>();
  g[storeKey] = testAls;
  try {
    const ctx = { transientOverload: false };
    await testAls.run(ctx, async () => {
      await assert.rejects(
        () =>
          runFastCatalogQuery(async () => {
            const err = new Error('Raw query failed. Code: `57014`. Message: `canceling statement due to statement timeout`') as Error & {
              code?: string;
            };
            err.code = 'P2010';
            throw err;
          }),
        /statement timeout/,
      );
    });
    assert.equal(ctx.transientOverload, true, 'PostgreSQL 57014 timeout must set transientOverload=true for HTTP 503');
  } finally {
    if (prevStore === undefined) delete g[storeKey];
    else g[storeKey] = prevStore;
  }

  // 2. Verify softExpireAll() & clearAllPublicMemoryCaches({ softExpire: true }) refresh on demand
  //    while retaining staleFallback if the refresh query hits a transient DB error.
  const softCache = createMemoryCache<string>({
    maxEntries: 8,
    ttlMs: 60_000,
    staleOnErrorMs: 60_000,
  });
  let loadCalls = 0;
  const v1 = await softCache.getOrLoad('streaming:prime-video', async () => {
    loadCalls += 1;
    return 'prime-v1';
  });
  assert.equal(v1, 'prime-v1');
  assert.equal(loadCalls, 1);

  clearAllPublicMemoryCaches({ softExpire: true });
  // Strict get() sees soft-expired entry as undefined (forcing a fresh refresh attempt)...
  assert.equal(softCache.get('streaming:prime-video'), undefined);
  // ...but if the refresh hits a transient timeout, staleFallback still recovers cleanly!
  const recovered = await softCache.getOrLoad('streaming:prime-video', async () => {
    loadCalls += 1;
    throw new Error('canceling statement due to statement timeout');
  });
  assert.equal(recovered, 'prime-v1');
  assert.equal(loadCalls, 2);

  // When DB recovers, fresh value replaces stale entry
  const v2 = await softCache.getOrLoad('streaming:prime-video', async () => {
    loadCalls += 1;
    return 'prime-v2';
  });
  assert.equal(v2, 'prime-v2');
  assert.equal(loadCalls, 3);

  // 3. Verify MovieRepository uses PUBLISHED-only streaming MVs, omits single-slug DISTINCT on genre_ids,
  //    and aligns getHubVisualDataPool ORDER BY with partial indexes.
  const repoSrc = readFileSync(path.resolve('src/lib/repositories/MovieRepository.ts'), 'utf8');
  assert.match(repoSrc, /"public_provider_movies"/);
  assert.match(repoSrc, /"public_provider_territory_movies"/);
  assert.match(repoSrc, /refresh_public_provider_movies/);
  assert.match(repoSrc, /refresh_public_provider_territory_movies/);
  assert.match(repoSrc, /markTransientOverloadIfDatabaseError/);
  assert.match(repoSrc, /ORDER BY "popularity" DESC, "releaseDate" DESC, "id" ASC/);
  assert.match(repoSrc, /ORDER BY "revenue" DESC, "popularity" DESC, "id" ASC/);
  assert.doesNotMatch(
    repoSrc,
    /WHERE g\."slug" = \$\{params\.genreSlug\}[\s\S]{0,60}SELECT DISTINCT mg\."movieId"/,
  );

  // 4. Verify disk SWR snapshots on HubVisualService & StatsReportService and MV refresh in SeoGrowthService
  const hubVisSrc = readFileSync(path.resolve('src/lib/services/HubVisualService.ts'), 'utf8');
  assert.match(hubVisSrc, /readPublicSnapshotWithAge/);
  assert.match(hubVisSrc, /writePublicSnapshot/);
  const statsSvcSrc = readFileSync(path.resolve('src/lib/services/StatsReportService.ts'), 'utf8');
  assert.match(statsSvcSrc, /readPublicSnapshotWithAge/);
  assert.match(statsSvcSrc, /writePublicSnapshot/);
  const seoGrowthSrc = readFileSync(path.resolve('src/lib/services/SeoGrowthService.ts'), 'utf8');
  assert.match(seoGrowthSrc, /refreshPublicProviderViews/);
  assert.match(seoGrowthSrc, /clearAllPublicMemoryCaches\(\{\s*softExpire:\s*true\s*\}\)/);
});

test('Prisma void MV refresh ($executeRaw) & /api/search single-count rate limit without level-50 429 noise', async () => {
  const { MovieRepository } = await import('../src/lib/repositories/MovieRepository');
  const { apiHandler } = await import('../src/lib/api/handler');
  const { AppError } = await import('../src/lib/errors');
  const { logger } = await import('../src/lib/logger');
  const { RateLimitTiers } = await import('../src/lib/security/rateLimiter');

  // 1. MovieRepository.refreshPublicProviderViews must call $executeRaw (never $queryRaw)
  //    because PostgreSQL RETURNS void cannot be deserialized by Prisma 7 $queryRaw.
  const executedSql: string[] = [];
  const queriedSql: string[] = [];
  const fakeRefreshDb = {
    $executeRaw: async (sql: any) => {
      executedSql.push(Array.isArray(sql?.strings) ? sql.strings.join(' ') : String(sql));
      return 1;
    },
    $queryRaw: async (sql: any) => {
      const joined = Array.isArray(sql?.strings) ? sql.strings.join(' ') : String(sql);
      queriedSql.push(joined);
      return [];
    },
    $transaction: async (fn: (tx: any) => Promise<any>) =>
      fn({
        $executeRaw: async (sql: any) => {
          executedSql.push(Array.isArray(sql?.strings) ? sql.strings.join(' ') : String(sql));
          return 1;
        },
        $queryRaw: async (sql: any) => {
          const joined = Array.isArray(sql?.strings) ? sql.strings.join(' ') : String(sql);
          queriedSql.push(joined);
          return [];
        },
      }),
  } as any;

  const refreshed = await MovieRepository.refreshPublicProviderViews(fakeRefreshDb);
  assert.equal(refreshed, true);
  assert.equal(executedSql.length, 2);
  assert.match(executedSql[0], /refresh_public_provider_movies/);
  assert.match(executedSql[1], /refresh_public_provider_territory_movies/);
  assert.ok(
    queriedSql.every((q) => !q.includes('refresh_public_provider')),
    'refresh_public_provider_* void functions must never be invoked via $queryRaw',
  );

  // 2. Default SEARCH tier is >= 60/min and apiHandler does NOT emit level-50 logger.error for operational 429
  assert.ok(RateLimitTiers.SEARCH >= 60, `Expected RateLimitTiers.SEARCH >= 60, got ${RateLimitTiers.SEARCH}`);

  let errorLogCalls = 0;
  const origLoggerError = logger.error;
  (logger as any).error = (...args: any[]) => {
    errorLogCalls += 1;
    return (origLoggerError as (...params: any[]) => unknown).apply(logger, args);
  };
  try {
    const rateLimitedHandler = apiHandler(async () => {
      const err = new AppError('Too many requests, please try again later.', 429);
      (err as any).headers = { 'Retry-After': '14', 'X-RateLimit-Remaining': '0' };
      throw err;
    });
    const fakeReq = {
      method: 'GET',
      nextUrl: { pathname: '/api/test-429-no-error-log' },
      headers: new Headers({ 'cf-connecting-ip': '203.0.113.42' }),
    } as any;
    const res = await rateLimitedHandler(fakeReq, {});
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('Retry-After'), '14');
    assert.equal(errorLogCalls, 0, 'Operational 429 must not emit level-50 logger.error');
  } finally {
    (logger as any).error = origLoggerError;
  }
});

test('57P03 PostgreSQL Recovery Resilience: database-errors classification, circuit breaker, Prisma adapter wrapper, log throttling, universal 503 & SEO fallbacks', async () => {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const {
    extractDatabaseErrorCode,
    isDatabaseUnavailableError,
    isTransientDatabaseError,
  } = await import('../src/lib/database-errors');
  const {
    getDatabaseCircuitState,
    isDatabaseCircuitOpen,
    logDatabaseErrorThrottled,
    REQUEST_OVERLOAD_STORE_KEY,
    resetDatabaseCircuitForTests,
    wrapDriverAdapterWithCircuitBreaker,
  } = await import('../src/lib/db-circuit-breaker');
  const { logger } = await import('../src/lib/logger');

  resetDatabaseCircuitForTests();

  // 1. Prisma 7 DriverAdapterError with P2039 + originalCode 57P03 / recovery messages are detected accurately
  const recoveryErr = {
    code: 'P2039',
    message: 'Invalid `prisma.person.findUnique()` invocation:\nDatabase error. Code: `57P03`. Message: `the database system is in recovery mode`',
    meta: {
      modelName: 'Person',
      driverAdapterError: {
        message: 'the database system is in recovery mode',
        cause: { originalCode: '57P03', originalMessage: 'the database system is in recovery mode' },
      },
    },
  };
  const notAcceptingErr = {
    code: 'P2039',
    meta: { driverAdapterError: { message: 'the database system is not yet accepting connections' } },
  };
  const singleTimeoutErr = {
    code: 'P2039',
    meta: { driverAdapterError: { message: 'canceling statement due to statement timeout', cause: { originalCode: '57014' } } },
  };
  const oomErr = { code: '53200', message: 'out of memory' };
  const unreachableAdapterErr = { message: 'DatabaseNotReachable', cause: { kind: 'DatabaseNotReachable' } };

  assert.equal(isTransientDatabaseError(recoveryErr), true);
  assert.equal(isDatabaseUnavailableError(recoveryErr), true);
  assert.equal(extractDatabaseErrorCode(recoveryErr), '57P03');
  assert.equal(isTransientDatabaseError(notAcceptingErr), true);
  assert.equal(isDatabaseUnavailableError(notAcceptingErr), true);
  assert.equal(isTransientDatabaseError(oomErr), true);
  assert.equal(isDatabaseUnavailableError(oomErr), true);
  assert.equal(isTransientDatabaseError(unreachableAdapterErr), true);
  assert.equal(isDatabaseUnavailableError(unreachableAdapterErr), true);
  // A single slow query (57014) is transient (HTTP 503) but must NOT trip the global unavailable circuit
  assert.equal(isTransientDatabaseError(singleTimeoutErr), true);
  assert.equal(isDatabaseUnavailableError(singleTimeoutErr), false);

  // 2. Wrapped Prisma 7 driver adapter trips circuit on 57P03, marks universal HTTP 503 with Retry-After >= 15,
  //    fast-fails subsequent concurrent queries without touching the socket, and closes cleanly upon recovery.
  const store = new AsyncLocalStorage<{ transientOverload?: boolean; retryAfterSec?: number }>();
  const g = globalThis as Record<string, unknown>;
  const prevStore = g[REQUEST_OVERLOAD_STORE_KEY];
  g[REQUEST_OVERLOAD_STORE_KEY] = store;

  let underlyingCalls = 0;
  let shouldFail57P03 = true;
  const fakeFactory = wrapDriverAdapterWithCircuitBreaker({
    provider: 'postgres',
    adapterName: '@prisma/adapter-pg',
    async connect() {
      return {
        provider: 'postgres',
        adapterName: '@prisma/adapter-pg',
        async queryRaw(_query: unknown) {
          underlyingCalls += 1;
          if (shouldFail57P03) {
            throw recoveryErr;
          }
          return { columnNames: ['id'], columnTypes: [7], rows: [['p1']] };
        },
        async executeRaw(_query: unknown) {
          return 1;
        },
        async executeScript(_script: string) {},
        async startTransaction(_isolationLevel?: unknown) {
          return {
            provider: 'postgres',
            adapterName: '@prisma/adapter-pg',
            options: { usePhantomQuery: false },
            async queryRaw(_query: unknown) {
              return { columnNames: [], columnTypes: [], rows: [] };
            },
            async executeRaw(_query: unknown) {
              return 1;
            },
            async commit() {},
            async rollback() {},
          };
        },
        async dispose() {},
      };
    },
  });

  try {
    const adapter = await fakeFactory.connect();
    assert.equal(adapter.provider, 'postgres');
    assert.equal(adapter.adapterName, '@prisma/adapter-pg');

    // First failure hits underlying adapter, trips circuit, and marks HTTP 503
    const ctx1: { transientOverload?: boolean; retryAfterSec?: number } = {};
    await store.run(ctx1, async () => {
      await assert.rejects(() => adapter.queryRaw({ sql: 'SELECT 1', args: [], argTypes: [] }));
    });
    assert.equal(underlyingCalls, 1);
    assert.equal(isDatabaseCircuitOpen(), true);
    assert.equal(ctx1.transientOverload, true);
    assert.ok((ctx1.retryAfterSec ?? 0) >= 15);

    // Second request during open cooldown fast-fails WITHOUT calling underlying adapter
    const ctx2: { transientOverload?: boolean; retryAfterSec?: number } = {};
    await store.run(ctx2, async () => {
      await assert.rejects(
        () => adapter.queryRaw({ sql: 'SELECT 1', args: [], argTypes: [] }),
        /recovery mode \(circuit breaker open\)/i,
      );
    });
    assert.equal(underlyingCalls, 1, 'Open circuit must fast-fail without hitting recovering PostgreSQL');
    assert.equal(ctx2.transientOverload, true);
    assert.ok((ctx2.retryAfterSec ?? 0) >= 15);

    // Simulate cooldown expiry -> single half-open probe succeeds and closes circuit
    (getDatabaseCircuitState() as { openUntilMs: number }).openUntilMs = Date.now() - 1;
    shouldFail57P03 = false;
    const recovered = await adapter.queryRaw({ sql: 'SELECT 1', args: [], argTypes: [] });
    assert.ok(recovered);
    assert.equal(underlyingCalls, 2);
    assert.equal(isDatabaseCircuitOpen(), false);
  } finally {
    if (prevStore === undefined) delete g[REQUEST_OVERLOAD_STORE_KEY];
    else g[REQUEST_OVERLOAD_STORE_KEY] = prevStore;
    resetDatabaseCircuitForTests();
  }

  // 3. Transient log throttling collapses 10 rapid 57P03 logs into 1 warning per 15s window
  let warnCount = 0;
  const origWarn = logger.warn;
  (logger as any).warn = () => {
    warnCount += 1;
  };
  try {
    const t0 = 1_800_000_000_000;
    for (let i = 0; i < 10; i++) {
      logDatabaseErrorThrottled('Database error. Code: `57P03`. Message: `the database system is in recovery mode`', recoveryErr, t0 + i * 500);
    }
    assert.equal(warnCount, 1, '10 duplicate 57P03 errors inside 5s must emit only 1 throttled warning');
    assert.equal(getDatabaseCircuitState().suppressedErrorCount, 9);
    // After 15s window elapses, next warning emits and resets suppressed count
    logDatabaseErrorThrottled('Database error. Code: `57P03`. Message: `the database system is in recovery mode`', recoveryErr, t0 + 16_000);
    assert.equal(warnCount, 2);
    assert.equal(getDatabaseCircuitState().suppressedErrorCount, 0);
  } finally {
    (logger as any).warn = origWarn;
    resetDatabaseCircuitForTests();
  }

  // 4. Static wiring checks: prisma.ts event logging + adapter wrapper, PersonService/SeoService SWR,
  //    homepage snapshot preserves indexability, server.js circuit awareness, and lower MV work_mem migration.
  const prismaSrc = readFileSync(path.resolve('src/lib/prisma.ts'), 'utf8');
  assert.match(prismaSrc, /wrapDriverAdapterWithCircuitBreaker/);
  assert.match(prismaSrc, /emit:\s*'event',\s*level:\s*'error'/);
  assert.match(prismaSrc, /logDatabaseErrorThrottled/);
  assert.match(prismaSrc, /onPoolError/);

  const personSvcSrc = readFileSync(path.resolve('src/lib/services/PersonService.ts'), 'utf8');
  assert.match(personSvcSrc, /staleOnErrorMs:\s*4\s*\*\s*3_600_000/);

  const seoSvcSrc = readFileSync(path.resolve('src/lib/services/SeoService.ts'), 'utf8');
  assert.match(seoSvcSrc, /defaultGlobalSeoSettings/);
  assert.match(seoSvcSrc, /staleOnErrorMs:\s*24\s*\*\s*3_600_000/);

  const homePageSrc = readFileSync(path.resolve('src/app/(public)/page.tsx'), 'utf8');
  assert.match(homePageSrc, /homepage\.availability === 'unavailable'[\s\S]{0,120}markCurrentRequestTransientOverload/);

  const serverSrc = readFileSync(path.resolve('server.js'), 'utf8');
  assert.match(serverSrc, /function isDatabaseCircuitOpen\(/);
  assert.match(serverSrc, /overloadCtx\.retryAfterSec/);
  // Zero-disk Module.registerHooks ESM resolver (immune to ENOSPC on .next/node_modules)
  // + legacy fallback symlink repair via lstatSync + realpathSync
  assert.match(serverSrc, /Module\.registerHooks\(/);
  assert.match(serverSrc, /installInMemoryTurbopackResolverHook/);
  assert.match(serverSrc, /function pruneBrokenLinks|const pruneBrokenLinks =/);
  assert.match(serverSrc, /fs\.lstatSync\(linkPath\)/);
  assert.match(serverSrc, /fs\.realpathSync\(linkPath\) === resolvedTarget/);

  const packScriptSrc = readFileSync(path.resolve('scripts/package-standalone.ts'), 'utf8');
  assert.match(packScriptSrc, /rm -rf "\$ROOT\/\.next\/node_modules"/);
  assert.match(packScriptSrc, /df -h "\$ROOT"/);
  assert.match(packScriptSrc, /df -i "\$ROOT"/);

  const mvMigrationSrc = readFileSync(
    path.resolve('prisma/migrations/20261226000000_lower_mv_refresh_memory_footprint/migration.sql'),
    'utf8',
  );
  assert.match(mvMigrationSrc, /SET work_mem = '24MB'/);
  assert.match(mvMigrationSrc, /SET maintenance_work_mem = '48MB'/);
});
