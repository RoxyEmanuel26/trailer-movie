import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  getSitemapMovieThresholds,
  isMovieEligibleForSitemap,
  isMovieIndexableForPublicSeo,
  isPersonIndexableForPublicSeo,
} from '../src/lib/seo-indexability';
import {
  inferTier1CountryFromSignals,
  MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES,
  TIER1_COUNTRIES,
  TIER1_COUNTRY_CODE_SET,
  TIER1_STREAMING_TERRITORIES,
  getTier1StreamingTerritoryBySlug,
  streamingTerritoryPath,
} from '../src/lib/tier1-geo';
import { ORIGIN_CATALOG } from '../src/lib/public-catalog';
import { STREAMING_CATALOG, getStreamingCatalogItem, matchStreamingCatalogSlug } from '../src/lib/streaming-catalog';
import { providerRegion, providerRegionCodes } from '../src/lib/provider-region';
import { buildGenreYearGuide, buildStreamingTerritoryGuide } from '../src/lib/programmatic-guides';
import { trailerSchema } from '../src/lib/trailer-schema';
import { SITEMAP_SNAPSHOT_VERSION } from '../src/lib/sitemap-cache';

const FORBIDDEN_ANTI_DMCA_RE = /\b(where to watch|where to stream|watch online|watch free|free streaming)\b/i;

describe('Wave 1: Sitemap v8 demand curation & thin-stub indexability', () => {
  it('rotates sitemap snapshot version to v8', () => {
    assert.equal(SITEMAP_SNAPSHOT_VERSION, 'v8');
  });

  it('excludes 0-vote low-popularity past stubs and obscure 0-vote shorts from indexation', () => {
    assert.equal(
      isMovieIndexableForPublicSeo({
        importQualityStatus: 'READY',
        voteCount: 0,
        popularity: 0.6,
        runtimeMinutes: 95,
        releaseDate: '2023-05-01T00:00:00Z',
      }),
      false,
    );
    assert.equal(
      isMovieIndexableForPublicSeo({
        importQualityStatus: 'READY',
        voteCount: 0,
        popularity: 5.0,
        runtimeMinutes: 14,
        releaseDate: '2024-01-10T00:00:00Z',
      }),
      false,
    );
    // Upcoming releases with 0 votes MUST remain indexable (high trailer search demand)
    const futureYear = new Date().getUTCFullYear() + 1;
    assert.equal(
      isMovieIndexableForPublicSeo({
        importQualityStatus: 'READY',
        voteCount: 0,
        popularity: 1.0,
        runtimeMinutes: null,
        releaseDate: `${futureYear}-07-15T00:00:00Z`,
      }),
      true,
    );
    // Popular established films remain indexable
    assert.equal(
      isMovieIndexableForPublicSeo({
        importQualityStatus: 'READY',
        voteCount: 1500,
        popularity: 45,
        runtimeMinutes: 120,
        releaseDate: '2024-03-01T00:00:00Z',
      }),
      true,
    );
  });

  it('enforces Tier-A demand gate for movie XML sitemaps', () => {
    const thresholds = getSitemapMovieThresholds();
    assert.equal(thresholds.minVotes, 25);
    assert.equal(thresholds.minPopularity, 12);

    // Blockbuster passes
    assert.equal(
      isMovieEligibleForSitemap(
        {
          importQualityStatus: 'READY',
          voteCount: 500,
          popularity: 30,
          runtimeMinutes: 118,
          releaseDate: '2025-05-01T00:00:00Z',
        },
        thresholds,
      ),
      true,
    );
    // Obscure short film (<40m, <50v) is excluded even with 30 votes
    assert.equal(
      isMovieEligibleForSitemap(
        {
          importQualityStatus: 'READY',
          voteCount: 30,
          popularity: 15,
          runtimeMinutes: 18,
          releaseDate: '2025-05-01T00:00:00Z',
        },
        thresholds,
      ),
      false,
    );
    // Low-demand 5-vote feature is excluded from v7 sitemap
    assert.equal(
      isMovieEligibleForSitemap(
        {
          importQualityStatus: 'READY',
          voteCount: 5,
          popularity: 3,
          runtimeMinutes: 98,
          releaseDate: '2022-05-01T00:00:00Z',
        },
        thresholds,
      ),
      false,
    );
  });

  it('restricts person indexability to notable stars rather than 1-credit extras', () => {
    const longBio = 'A'.repeat(200);
    assert.equal(
      isPersonIndexableForPublicSeo(
        {
          headshotUrl: '/star.jpg',
          biography: longBio,
          popularity: 4.8,
          movies: [{ movie: { id: 'm1' } }],
        },
        2.5,
      ),
      true,
    );
    assert.equal(
      isPersonIndexableForPublicSeo(
        {
          headshotUrl: '/extra.jpg',
          biography: longBio,
          popularity: 0.6,
          movies: [{ movie: { id: 'm1' } }],
        },
        2.5,
      ),
      false,
    );
  });
});

describe('Wave 2: Adsterra 26 Tier-1 GEO architecture & territory streaming', () => {
  it('defines all 26 Adsterra Tier-1 countries accurately', () => {
    const expected26 = [
      'AU', 'AT', 'BE', 'CA', 'DK', 'FI', 'FR', 'DE', 'IS', 'IE',
      'IL', 'IT', 'JP', 'LU', 'NL', 'NZ', 'NO', 'SA', 'SG', 'KR',
      'ES', 'SE', 'CH', 'AE', 'GB', 'US',
    ];
    assert.equal(TIER1_COUNTRIES.length, 26);
    for (const code of expected26) {
      assert.equal(TIER1_COUNTRY_CODE_SET.has(code), true, `Missing Adsterra Tier-1 country: ${code}`);
    }
  });

  it('covers all 26 Adsterra Tier-1 country codes in ORIGIN_CATALOG and prioritizes Tier-1 first', () => {
    const covered = new Set(ORIGIN_CATALOG.flatMap((item) => item.countryCodes));
    for (const code of TIER1_COUNTRY_CODE_SET) {
      assert.equal(covered.has(code), true, `ORIGIN_CATALOG missing Tier-1 country code: ${code}`);
    }
    assert.equal(ORIGIN_CATALOG[0].slug, 'united-states-english');
    assert.equal(ORIGIN_CATALOG[0].tier, 1);
    // Ensure Tier-1 items appear ahead of Tier-2 items
    const firstTier2Idx = ORIGIN_CATALOG.findIndex((o) => o.tier === 2);
    const lastTier1Idx = ORIGIN_CATALOG.map((o) => o.tier).lastIndexOf(1);
    assert.ok(lastTier1Idx < firstTier2Idx, 'All Tier-1 origins must appear before Tier-2 origins');
  });

  it('includes verified high-CPM Tier-1 streaming services without duplicate slugs', () => {
    const slugs = STREAMING_CATALOG.map((item) => item.slug);
    assert.equal(new Set(slugs).size, slugs.length, 'STREAMING_CATALOG must have unique slugs');
    for (const required of [
      'netflix',
      'prime-video',
      'disney-plus',
      'the-roku-channel',
      'kanopy',
      'pluto-tv',
      'crave',
      'stan',
      'viaplay',
      'filmin',
      'movistar-plus',
      'u-next',
      'watcha',
      'wavve',
      'tving',
    ]) {
      assert.ok(getStreamingCatalogItem(required), `Missing Tier-1 streaming platform: ${required}`);
    }
    assert.equal(matchStreamingCatalogSlug('NOW TV'), 'sky');
    assert.equal(matchStreamingCatalogSlug('U-NEXT'), 'u-next');
    assert.equal(matchStreamingCatalogSlug('Watcha'), 'watcha');
  });

  it('pins Tier-1 regions first in WatchProviders country switcher and detects client signals safely', () => {
    const sorted = providerRegionCodes([
      { countryCode: 'VN' },
      { countryCode: 'GB' },
      { countryCode: 'AR' },
      { countryCode: 'US' },
      { countryCode: 'JP' },
      { countryCode: 'DE' },
    ]);
    assert.deepEqual(sorted, ['US', 'GB', 'DE', 'JP', 'AR', 'VN']);
    assert.equal(providerRegion(['GB', 'DE', 'AR'], 'JP'), 'GB');

    assert.equal(inferTier1CountryFromSignals({ timeZone: 'Europe/London' }), 'GB');
    assert.equal(inferTier1CountryFromSignals({ timeZone: 'Asia/Tokyo' }), 'JP');
    assert.equal(inferTier1CountryFromSignals({ timeZone: 'Asia/Seoul' }), 'KR');
    assert.equal(inferTier1CountryFromSignals({ languages: ['de-CH', 'de'] }), 'CH');
    assert.equal(inferTier1CountryFromSignals({ languages: ['fr-CA'] }), 'CA');
    assert.equal(inferTier1CountryFromSignals({ languages: ['id-ID'], timeZone: 'Asia/Jakarta' }), null);
  });

  it('builds unique Anti-DMCA-compliant territory streaming guides with >= 40 movie gate', () => {
    const netflix = getStreamingCatalogItem('netflix')!;
    const uk = getTier1StreamingTerritoryBySlug('uk')!;
    assert.equal(streamingTerritoryPath(netflix.slug, uk.slug), '/streaming/netflix/in/uk');
    assert.equal(TIER1_STREAMING_TERRITORIES.length, 17);

    const guide = buildStreamingTerritoryGuide(
      netflix,
      uk,
      {
        total: 2756,
        earliestYear: 1960,
        latestYear: 2026,
        dominantGenres: [{ name: 'Drama', count: 900 }, { name: 'Thriller', count: 500 }],
        highlights: [
          { title: 'Oppenheimer', slug: 'oppenheimer', voteAverage: 8.1 },
          { title: 'Inception', slug: 'inception', voteAverage: 8.4 },
        ],
      },
      2756,
      1,
    );
    assert.equal(guide.indexable, true);
    assert.match(guide.metaTitle, /Netflix UK/i);
    assert.match(guide.heading, /United Kingdom/i);
    assert.equal(FORBIDDEN_ANTI_DMCA_RE.test(guide.metaDescription), false);
    assert.equal(FORBIDDEN_ANTI_DMCA_RE.test(guide.intro), false);
    for (const faq of guide.faqs) {
      assert.equal(FORBIDDEN_ANTI_DMCA_RE.test(faq.question), false);
      assert.equal(FORBIDDEN_ANTI_DMCA_RE.test(faq.answer), false);
    }

    const thinGuide = buildStreamingTerritoryGuide(
      netflix,
      uk,
      { total: MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES - 1, earliestYear: null, latestYear: null, dominantGenres: [], highlights: [] },
      MIN_INDEXABLE_TERRITORY_STREAMING_MOVIES - 1,
      1,
    );
    assert.equal(thinGuide.indexable, false);

    // Regression check: buildGenreYearGuide must contain zero "where to stream" phrasing
    const genreYear = buildGenreYearGuide(
      { name: 'Action', slug: 'action' },
      2026,
      {
        total: 120,
        earliestYear: 2026,
        latestYear: 2026,
        dominantGenres: [],
        highlights: [{ title: 'Dune: Part Three', slug: 'dune-part-three', voteAverage: 8.5 }],
      },
      120,
      1,
    );
    assert.equal(FORBIDDEN_ANTI_DMCA_RE.test(genreYear.metaDescription), false);
  });
});

describe('Wave 3: Video Rich Results schema resilience', () => {
  it('emits high-res thumbnailUrl array and ISO uploadDate fallback for VideoObject', () => {
    const node = trailerSchema({
      videoId: 'dQw4w9WgXcQ',
      movieTitle: 'Inception',
      year: 2010,
      title: 'Official Trailer',
      description: 'Official YouTube trailer for Inception.',
      publishedDate: null,
      fallbackCreatedAt: '2026-01-15T12:00:00.000Z',
    });
    assert.ok(node);
    assert.equal(node['@type'], 'VideoObject');
    assert.deepEqual(node.thumbnailUrl, [
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/sddefault.jpg',
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    ]);
    assert.equal(node.uploadDate, '2026-01-15T12:00:00.000Z');
  });

  it('guards pagination on /streaming/[slug]/in/[country] inside proxy.ts', () => {
    const proxySrc = readFileSync(path.resolve('src/proxy.ts'), 'utf8');
    assert.match(proxySrc, /streaming\\\/\[\^\/\]\+\(\?:\\\/\(\?:in\\\/\[\^\/\]\+\|new\|top-rated\|\[\^\/\]\+\)\)\?/);
  });
});
