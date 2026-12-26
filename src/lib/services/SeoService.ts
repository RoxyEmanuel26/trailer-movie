import { SeoRepository } from '../repositories/SeoRepository';
import { SettingsRepository } from '../repositories/SettingsRepository';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { extractYouTubeId } from '../utils/youtube';
import { Metadata } from 'next';
import { cache } from 'react';
import { revalidatePath, revalidateTag } from 'next/cache';
import { HOMEPAGE_CATALOG_TAG } from '../homepage-cache';
import { MovieRepository } from '../repositories/MovieRepository';
import { MovieService } from './MovieService';
import { PersonRepository } from '../repositories/PersonRepository';
import { ORIGIN_CATALOG, POPULAR_CATALOG } from '../public-catalog';
import { DECADE_CATALOG } from '../decade-catalog';
import { STREAMING_CATALOG } from '../streaming-catalog';
import {
  getTier1StreamingTerritoryByCode,
  streamingTerritoryPath,
  TIER1_MULTI_COUNTRY_PLATFORM_SLUGS,
} from '../tier1-geo';
import {
  AD_SUPPORTED_TERRITORIES,
  isTopTier1StreamingPlatform,
  listAnnualHubYears,
} from '../tier1-hubs';
import { STUDIO_CATALOG } from '../studio-catalog';
import { THEME_CATALOG } from '../theme-catalog';
import { moviePath, moviesLikePath, personPath } from '../public-routes';
import { absoluteUrl, isValidContactEmail, normalizeMetaDescription, siteConfig } from '../site-config';
import { escapeXml, type SitemapEntry, type SitemapImage } from '../sitemap-xml';
import { getTmdbImageUrl } from '../tmdb-image-loader';
import {
  catalogMetadataCanonical,
  extractCatalogPageNumber,
  paginatedMetadataDescription,
  paginatedMetadataTitle,
  socialImage,
  stripBrandSuffix,
} from '../seo-metadata';
import { formatTrailerTitle, pickVideoSitemapThumbnailUrl, trailerSchema } from '../trailer-schema';
import { clearAllPublicMemoryCaches, createMemoryCache } from '../memory-cache';
import { isTransientDatabaseError } from '../database-errors';
import { MIN_INDEXABLE_GUIDE_MOVIES } from '../programmatic-guides';
import { MOVIES_LIKE_SITEMAP_PAGE_SIZE } from '../movies-like';
import { upcomingMonthPath } from '../upcoming-guides';

export const PERSON_SITEMAP_PAGE_SIZE = 45_000;
// Movie entries include image/video metadata; leave headroom below Google's
// 50 MB uncompressed limit instead of targeting only the URL-count limit.
export const MOVIE_SITEMAP_PAGE_SIZE = 10_000;

export function escapeCdata(value: string) {
  return value.replace(/]]>/g, ']]]]><![CDATA[>');
}

function normalizeLegacyBrand(value: string) {
  return value.replace(/TrailerTube|Trailer Movie|Trailer CMS|TrailerMovie/gi, siteConfig.name);
}

const globalSeoSettingsCache = createMemoryCache<{
  defaultTitle: string;
  defaultDescription: string;
  defaultKeywords: string;
  ogSiteName: string;
  twitterHandle: string;
  googleVerification: string;
  bingVerification: string;
  yandexVerification: string;
}>({
  maxEntries: 2,
  ttlMs: 10 * 60_000,
  staleOnErrorMs: 24 * 3_600_000,
});

const pageSeoCache = createMemoryCache<Awaited<ReturnType<typeof SeoRepository.findPageSEO>>>({
  maxEntries: 3000,
  ttlMs: 10 * 60_000,
  staleOnErrorMs: 4 * 3_600_000,
});

const rssFeedCache = createMemoryCache<string>({
  maxEntries: 2,
  ttlMs: 15 * 60_000,
  staleOnErrorMs: 4 * 3_600_000,
});

function defaultGlobalSeoSettings() {
  return {
    defaultTitle: normalizeLegacyBrand(siteConfig.name),
    defaultDescription: normalizeLegacyBrand(siteConfig.description),
    defaultKeywords: 'movies, trailers',
    ogSiteName: siteConfig.name,
    twitterHandle: siteConfig.twitterHandle,
    googleVerification: siteConfig.googleVerification,
    bingVerification: siteConfig.bingVerification || '',
    yandexVerification: '',
  };
}

function revalidatePublicSeo(paths: string[] = ['/']) {
  clearAllPublicMemoryCaches();
  try {
    revalidateTag(HOMEPAGE_CATALOG_TAG, { expire: 0 });
    for (const p of paths) {
      revalidatePath(p);
    }
  } catch {
    // Revalidation APIs require an active Next.js server store; ignore in CLI/tests.
  }
}

export class SeoService {
  // --------------------------------------------------------------------------
  // Basic SEO Page CRUD
  // --------------------------------------------------------------------------

  static getHomepageSeo = cache(async () => {
    return (await SeoRepository.getByEntity('Page', 'home')) ?? (await SeoRepository.getByRoute('/'));
  });

  static async updateHomepageSeo(
    data: Omit<Prisma.SeoPageCreateInput, 'routePath' | 'seoableType' | 'seoableId'>
  ) {
    const result = await prisma.$transaction(async (tx) => {
      const [byEntity, byRoute] = await Promise.all([
        SeoRepository.getByEntity('Page', 'home', tx),
        SeoRepository.getByRoute('/', tx),
      ]);

      if (byEntity && byRoute && byEntity.id !== byRoute.id) {
        await tx.seoPage.delete({ where: { id: byRoute.id } });
        return tx.seoPage.update({
          where: { id: byEntity.id },
          data: { ...data, routePath: '/' },
        });
      }

      if (byEntity) {
        return tx.seoPage.update({
          where: { id: byEntity.id },
          data: { ...data, routePath: '/' },
        });
      }

      if (byRoute) {
        return tx.seoPage.update({
          where: { id: byRoute.id },
          data: { ...data, seoableType: 'Page', seoableId: 'home', routePath: '/' },
        });
      }

      return tx.seoPage.create({
        data: {
          seoableType: 'Page',
          seoableId: 'home',
          routePath: '/',
          ...data,
        },
      });
    });

    revalidatePublicSeo(['/', '/opengraph-image', '/sitemap.xml']);
    return result;
  }

  static getEntitySeo = cache(async (seoableType: string, seoableId: string) => {
    return SeoRepository.getByEntity(seoableType, seoableId);
  });

  static async updateEntitySeo(
    seoableType: string,
    seoableId: string,
    data: Omit<Prisma.SeoPageCreateInput, 'seoableType' | 'seoableId'>
  ) {
    const result = await SeoRepository.upsertByEntity(seoableType, seoableId, data);
    revalidatePublicSeo(result.routePath ? ['/', result.routePath, '/sitemap.xml'] : ['/', '/sitemap.xml']);
    return result;
  }

  // --------------------------------------------------------------------------
  // Global Settings
  // --------------------------------------------------------------------------

  static getGlobalSeoSettings = cache(async () => {
    try {
      return await globalSeoSettingsCache.getOrLoad('global-seo-settings', async () => {
        const settings = await SettingsRepository.getGroup('seo');
        const map = settings.reduce(
          (acc, curr) => ({ ...acc, [curr.key]: curr.value }),
          {} as Record<string, string>
        );
        return {
          defaultTitle: normalizeLegacyBrand(map['seo.defaultTitle'] || siteConfig.name),
          defaultDescription: normalizeLegacyBrand(map['seo.defaultDescription'] || siteConfig.description),
          defaultKeywords: map['seo.defaultKeywords'] || 'movies, trailers',
          ogSiteName: siteConfig.name,
          twitterHandle: siteConfig.twitterHandle,
          googleVerification: siteConfig.googleVerification,
          bingVerification: siteConfig.bingVerification || map['seo.bingVerification'] || '',
          yandexVerification: map['seo.yandexVerification'] || '',
        };
      });
    } catch (error) {
      if (isTransientDatabaseError(error)) {
        return defaultGlobalSeoSettings();
      }
      throw error;
    }
  });

  static async updateGlobalSeoSettings(data: {
    defaultTitle: string;
    defaultDescription: string;
    defaultKeywords: string;
    ogSiteName: string;
    twitterHandle: string;
    googleVerification: string;
    bingVerification: string;
    yandexVerification: string;
  }) {
    const environmentOwned = new Set(['ogSiteName', 'twitterHandle', 'googleVerification']);
    const settings = Object.entries(data).filter(([key]) => !environmentOwned.has(key)).map(([key, value]) => ({
      key: `seo.${key}`,
      value,
      group: 'seo',
    }));
    await SettingsRepository.upsertMany(settings);
    revalidatePublicSeo(['/', '/sitemap.xml']);
    return data;
  }

  // --------------------------------------------------------------------------
  // Generators
  // --------------------------------------------------------------------------

  /**
   * Generate Next.js Metadata for any entity or route.
   */
  static async generateMetadata(
    seoableType: string,
    seoableId: string,
    fallback: {
      title?: string;
      description?: string;
      image?: string;
      useRouteOpenGraphImage?: boolean;
      path?: string;
      indexable?: boolean;
      openGraphType?: 'website' | 'profile';
      keywords?: string[];
    } = {}
  ): Promise<Metadata> {
    const [globalSettings, pageSeo] = await Promise.all([
      this.getGlobalSeoSettings(),
      pageSeoCache
        .getOrLoad(`${seoableType}:${seoableId}`, () =>
          SeoRepository.findPageSEO(seoableType, seoableId)
        )
        .catch((error) => {
          if (isTransientDatabaseError(error)) return null;
          throw error;
        }),
    ]);

    const requestedPath = fallback.path || '/';
    const pageNumber = extractCatalogPageNumber(requestedPath);
    const rawResolvedTitle = normalizeLegacyBrand(
      pageSeo?.metaTitle || fallback.title || globalSettings.defaultTitle,
    );
    const titleBase =
      requestedPath === '/' ? rawResolvedTitle : stripBrandSuffix(rawResolvedTitle) || rawResolvedTitle;
    const title = paginatedMetadataTitle(titleBase, requestedPath);
    const baseDescription = normalizeMetaDescription(
      normalizeLegacyBrand(pageSeo?.metaDescription || fallback.description || ''),
      globalSettings.defaultDescription
    );
    const description = paginatedMetadataDescription(baseDescription, requestedPath);
    const ogImage = pageSeo?.ogImageUrl || fallback.image;

    // Canonical URL
    const canonical = catalogMetadataCanonical(pageSeo?.canonicalUrl, requestedPath);
    // When a route provides a colocated opengraph-image.tsx (compiled with a route hash in Next.js 16),
    // omitting `images` when no explicit CMS/fallback image override exists lets Next.js auto-inject
    // the exact hashed URL into both OpenGraph and Twitter metadata.
    const deferToRouteOpenGraphImage = Boolean(fallback.useRouteOpenGraphImage && !ogImage);
    const image = deferToRouteOpenGraphImage ? null : socialImage(ogImage, title);

    const isNoindex =
      !siteConfig.indexingEnabled ||
      pageSeo?.isNoindex === true ||
      fallback.indexable === false ||
      pageNumber > 1;
    // Do not combine `noindex` with a canonical pointing to a different indexable base URL
    // on filtered/sorted variants (?sort=, ?window=, ?region=, ?room=, ?ids=, ?q=).
    const omitConflictingCanonical =
      isNoindex && fallback.indexable === false && pageNumber === 1;

    const bingCode = globalSettings.bingVerification?.trim() || '';
    const googleCode = globalSettings.googleVerification?.trim() || '';
    const yandexCode = globalSettings.yandexVerification?.trim() || '';
    const hasVerification = Boolean(googleCode || yandexCode || bingCode);

    return {
      title,
      description,
      ...(fallback.keywords?.length ? { keywords: fallback.keywords } : {}),
      alternates: {
        ...(!omitConflictingCanonical ? { canonical } : {}),
        types: {
          'application/rss+xml': [
            { url: '/feed.xml', title: `${siteConfig.name} Latest Movies & Trailers RSS` },
          ],
          'text/plain': [
            { url: '/llms.txt', title: `${siteConfig.name} LLMs Guide` },
          ],
          'text/markdown': [
            { url: '/llms-full.txt', title: `${siteConfig.name} LLMs Full Catalog Guide` },
          ],
        },
      },
      robots: {
        index: !isNoindex,
        follow: true,
        googleBot: isNoindex
          ? {
              index: false,
              follow: true,
            }
          : {
              index: true,
              follow: true,
              'max-image-preview': 'large',
              'max-snippet': -1,
              'max-video-preview': -1,
            },
      },
      openGraph: {
        title: title,
        description: description,
        url: canonical,
        siteName: globalSettings.ogSiteName,
        ...(image ? { images: [image] } : {}),
        type: fallback.openGraphType || 'website',
      },
      twitter: {
        card: 'summary_large_image',
        title: title,
        description: description,
        ...(image ? { images: [image] } : {}),
        ...(globalSettings.twitterHandle ? { creator: globalSettings.twitterHandle } : {}),
      },
      ...(hasVerification
        ? {
            verification: {
              ...(googleCode ? { google: googleCode } : {}),
              ...(yandexCode ? { yandex: yandexCode } : {}),
              ...(bingCode ? { other: { 'msvalidate.01': bingCode } } : {}),
            },
          }
        : {}),
    };
  }

  /**
   * Generate JSON-LD Structured Data
   */
  static generateStructuredData(
    type: 'WebSite' | 'Movie' | 'Person' | 'CollectionPage' | 'BreadcrumbList',
    data: any
  ) {
    if (type === 'WebSite') {
      return {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: data.name,
        url: siteConfig.url,
        inLanguage: 'en',
        potentialAction: {
          '@type': 'SearchAction',
          target: absoluteUrl('/search?q={search_term_string}'),
          'query-input': 'required name=search_term_string',
        },
      };
    }

    if (type === 'Movie') {
      const schema: any = {
        '@context': 'https://schema.org',
        '@type': 'Movie',
        '@id': `${absoluteUrl(data.path)}#movie`,
        name: data.title,
        description: data.description,
        image: data.image,
        datePublished: data.releaseDate,
        director: data.directors?.map((director: any) => ({
          '@type': 'Person',
          name: director.name,
          ...(director.path ? { url: absoluteUrl(director.path) } : {}),
        })),
        actor: data.actors?.map((actor: any) => ({
          '@type': 'Person',
          name: actor.name,
          ...(actor.path ? { url: absoluteUrl(actor.path) } : {}),
        })),
        genre: Array.isArray(data.genres)
          ? data.genres.map((genre: any) => genre.name || genre)
          : data.genre?.name,
      };

      schema.trailer = trailerSchema({
        videoId: data.youtubeTrailerId,
        movieTitle: data.title,
        title: `${data.title} Official Trailer`,
        description: data.description || `Trailer for ${data.title}`,
        publishedDate: data.trailerPublishedDate,
      });
      // Imported third-party ratings remain visible catalog information, not
      // MovieFlix review-snippet claims (Google's review-snippet guidelines).

      return schema;
    }

    if (type === 'Person') {
      return {
        '@context': 'https://schema.org',
        '@type': 'Person',
        '@id': `${absoluteUrl(data.path)}#person`,
        url: absoluteUrl(data.path),
        mainEntityOfPage: absoluteUrl(data.path),
        name: data.name,
        description: data.description || undefined,
        image: data.image || undefined,
        gender: data.gender || undefined,
        birthDate: data.birthDate || undefined,
        deathDate: data.deathDate || undefined,
        birthPlace: data.birthPlace ? { '@type': 'Place', name: data.birthPlace } : undefined,
        jobTitle: data.jobTitle || undefined,
        sameAs: data.sameAs?.length ? data.sameAs : undefined,
      };
    }

    if (type === 'CollectionPage') {
      return {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: data.title,
        description: data.description,
        url: absoluteUrl(data.path),
      };
    }

    if (type === 'BreadcrumbList') {
      return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: data.items.map((item: any, index: number) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: absoluteUrl(item.path),
        })),
      };
    }

    return null;
  }

  /**
   * Generate Sitemap Data
   */
  static async generateSitemapData() {
    // Stage sitemap queries sequentially so core sitemap rebuilds never starve
    // a small PostgreSQL connection pool while public traffic is browsing.
    const { genres, collections } = await SeoRepository.getCoreSitemapData();
    const years = await MovieService.listPublishedReleaseYearStats();
    const [homepageLastModified, overrides] = await Promise.all([
      SeoRepository.getHomepageLastModified(),
      SeoRepository.listSitemapOverrides(),
    ]);
    const originCountMap = await MovieService.countOriginGroups(ORIGIN_CATALOG);
    // Strict mode: throw on transient DB error so generateSitemapWithFallback preserves
    // the previous healthy `v6-core.xml` snapshot instead of overwriting it with empty guides.
    const streamingCountMap = await MovieService.countStreamingGroups(STREAMING_CATALOG, {
      throwOnFailure: true,
    });
    const studioCountMap = await MovieService.countStudioGroups(STUDIO_CATALOG);
    const themeCountMap = await MovieService.countThemeGroups(THEME_CATALOG);
    const upcomingYears = await MovieService.listUpcomingReleaseYears();
    const upcomingMonths = await MovieService.listUpcomingReleaseMonths().catch(() => []);
    const territoryGuides = await MovieService.getIndexableStreamingTerritoryGuides({
      throwOnFailure: true,
    });
    const originCounts = ORIGIN_CATALOG.map((item) => ({ item, total: originCountMap.get(item.slug) || 0 }));
    const streamingCounts = STREAMING_CATALOG.map((item) => ({ item, total: streamingCountMap.get(item.slug) || 0 }));
    const studioCounts = STUDIO_CATALOG.map((item) => ({ item, total: studioCountMap.get(item.slug) || 0 }));
    const themeCounts = THEME_CATALOG.map((item) => ({ item, total: themeCountMap.get(item.slug) || 0 }));

    const sitemap: SitemapEntry[] = [
      { url: siteConfig.url, lastModified: homepageLastModified, changeFrequency: 'daily', priority: 1.0 },
      { url: absoluteUrl('/in-theaters'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: absoluteUrl('/stats'), lastModified: homepageLastModified, changeFrequency: 'weekly', priority: 0.9 },
      { url: absoluteUrl('/movies'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.8 },
      { url: absoluteUrl('/upcoming'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.8 },
      { url: absoluteUrl('/trailers'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: absoluteUrl('/trailers/upcoming'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.8 },
      { url: absoluteUrl('/directors'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/streaming/ad-supported'), changeFrequency: 'weekly', priority: 0.8 },
      ...AD_SUPPORTED_TERRITORIES.map((t) => ({
        url: absoluteUrl(`/streaming/ad-supported/in/${t.slug}`),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
      { url: absoluteUrl('/tonight'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/movies/under-90-minutes'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/movies/under-2-hours'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/movies/over-150-minutes'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/movies/pg-13'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/movies/r-rated'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/movies/family-friendly'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/collections'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/studios'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/themes'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/streaming'), changeFrequency: 'weekly', priority: 0.8 },
      { url: absoluteUrl('/genres'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/countries'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/years'), changeFrequency: 'weekly', priority: 0.7 },
      { url: absoluteUrl('/popular'), changeFrequency: 'daily', priority: 0.7 },
      { url: absoluteUrl('/about'), changeFrequency: 'monthly', priority: 0.4 },
      { url: absoluteUrl('/methodology'), changeFrequency: 'monthly', priority: 0.4 },
      ...(isValidContactEmail(siteConfig.contactEmail)
        ? [
            { url: absoluteUrl('/contact'), changeFrequency: 'monthly', priority: 0.3 },
            { url: absoluteUrl('/dmca'), changeFrequency: 'monthly', priority: 0.2 },
          ] satisfies SitemapEntry[]
        : []),
    ];

    genres.forEach((g) =>
      sitemap.push({
        url: absoluteUrl(`/genre/${g.slug}`),
        lastModified: g.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.7,
      })
    );
    collections.forEach((c) =>
      sitemap.push({
        url: absoluteUrl(`/collection/${c.slug}`),
        lastModified: c.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.7,
      })
    );
    POPULAR_CATALOG.forEach((item) =>
      sitemap.push({
        url: absoluteUrl(`/popular/${item.slug}`),
        ...(item.slug === 'trending' || item.slug === 'latest-releases'
          ? { lastModified: homepageLastModified }
          : {}),
        changeFrequency: 'daily',
        priority: item.slug === 'trending' ? 0.9 : 0.7,
      })
    );
    streamingCounts.filter(({ total }) => total >= 3).forEach(({ item, total }) => {
      sitemap.push({
        url: absoluteUrl(`/streaming/${item.slug}`),
        changeFrequency: 'weekly',
        priority: 0.7,
      });
      if (total >= 5 && isTopTier1StreamingPlatform(item.slug)) {
        sitemap.push(
          {
            url: absoluteUrl(`/streaming/${item.slug}/new`),
            lastModified: homepageLastModified,
            changeFrequency: 'daily',
            priority: 0.8,
          },
          {
            url: absoluteUrl(`/streaming/${item.slug}/top-rated`),
            changeFrequency: 'weekly',
            priority: 0.8,
          },
        );
      }
    });
    studioCounts.filter(({ total }) => total >= 3).forEach(({ item }) =>
      sitemap.push({
        url: absoluteUrl(`/studio/${item.slug}`),
        changeFrequency: 'weekly',
        priority: 0.7,
      })
    );
    themeCounts.filter(({ total }) => total >= MIN_INDEXABLE_GUIDE_MOVIES).forEach(({ item }) =>
      sitemap.push({
        url: absoluteUrl(`/theme/${item.slug}`),
        changeFrequency: 'weekly',
        priority: 0.7,
      })
    );
    originCounts.filter(({ total }) => total >= 3).forEach(({ item }) =>
      sitemap.push({
        url: absoluteUrl(`/origin/${item.slug}`),
        changeFrequency: 'weekly',
        priority: 0.6,
      })
    );
    years.filter((item) => Number(item.count) >= 3 && item.year >= 2000).forEach((item) =>
      sitemap.push({
        url: absoluteUrl(`/year/${item.year}`),
        lastModified: item.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.6,
      })
    );
    const yearCountByYear = new Map(years.map((item) => [item.year, Number(item.count)]));
    listAnnualHubYears().forEach((annualYear) => {
      if ((yearCountByYear.get(annualYear) || 0) >= 5) {
        sitemap.push(
          {
            url: absoluteUrl(`/box-office/${annualYear}`),
            changeFrequency: annualYear >= new Date().getUTCFullYear() - 1 ? 'weekly' : 'monthly',
            priority: 0.8,
          },
          {
            url: absoluteUrl(`/best-movies/${annualYear}`),
            changeFrequency: annualYear >= new Date().getUTCFullYear() - 1 ? 'weekly' : 'monthly',
            priority: 0.8,
          },
        );
      }
    });
    DECADE_CATALOG.forEach((item) => {
      let decadeTotal = 0;
      for (let y = item.startYear; y <= item.endYear; y += 1) {
        decadeTotal += yearCountByYear.get(y) || 0;
      }
      if (decadeTotal >= 3) {
        sitemap.push({
          url: absoluteUrl(`/decade/${item.slug}`),
          changeFrequency: 'weekly',
          priority: 0.7,
        });
      }
    });
    upcomingYears.forEach((item) =>
      sitemap.push({
        url: absoluteUrl(`/upcoming/${item.year}`),
        lastModified: item.updatedAt,
        changeFrequency: 'daily',
        priority: 0.7,
      })
    );
    upcomingMonths.forEach((item) =>
      sitemap.push({
        url: absoluteUrl(upcomingMonthPath(item.year, item.month)),
        lastModified: item.updatedAt,
        changeFrequency: 'daily',
        priority: 0.8,
      })
    );

    // High-CPM Tier-1 Territory-Verified Streaming Guides (/streaming/[platform]/in/[country])
    territoryGuides.forEach((entry) => {
      const territory = getTier1StreamingTerritoryByCode(entry.countryCode);
      if (!territory) return;
      sitemap.push({
        url: absoluteUrl(streamingTerritoryPath(entry.streamingSlug, territory.slug)),
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    });

    const entityPaths = new Map<string, string>([
      ...genres.map((genre) => [`Genre:${genre.id}`, `/genre/${genre.slug}`] as const),
      ...collections.map((collection) => [`Collection:${collection.id}`, `/collection/${collection.slug}`] as const),
    ]);
    const pageIdToPath: Record<string, string> = {
      home: '/',
      'in-theaters': '/in-theaters',
      stats: '/stats',
      'movies-under-90-minutes': '/movies/under-90-minutes',
      'movies-under-2-hours': '/movies/under-2-hours',
      'movies-over-150-minutes': '/movies/over-150-minutes',
      'movies-pg-13': '/movies/pg-13',
      'movies-r-rated': '/movies/r-rated',
      'movies-family-friendly': '/movies/family-friendly',
    };
    const excludedUrls = new Set(overrides.flatMap((override) => {
      let path = override.routePath || entityPaths.get(`${override.seoableType}:${override.seoableId}`);
      if (!path && override.seoableType === 'Page') {
        path = pageIdToPath[override.seoableId] ?? `/${override.seoableId.replace(/^\//, '')}`;
      }
      if (!path && override.seoableType === 'OriginCatalog') path = `/origin/${override.seoableId}`;
      if (!path && override.seoableType === 'StreamingCatalog') path = `/streaming/${override.seoableId}`;
      if (!path && override.seoableType === 'StudioCatalog') path = `/studio/${override.seoableId}`;
      if (!path && override.seoableType === 'ThemeCatalog') path = `/theme/${override.seoableId}`;
      if (!path && override.seoableType === 'Decade') path = `/decade/${override.seoableId}`;
      if (!path && override.seoableType === 'YearCatalog') path = `/year/${override.seoableId}`;
      if (!path && override.seoableType === 'UpcomingCatalog') {
        const ymMatch = override.seoableId.match(/^(\d{4})-(\d{2})$/);
        path = ymMatch
          ? upcomingMonthPath(Number(ymMatch[1]), Number(ymMatch[2]))
          : `/upcoming/${override.seoableId}`;
      }
      if (!path && override.seoableType === 'PopularCatalog') path = `/popular/${override.seoableId}`;
      if (!path && override.seoableType === 'StreamingGenreGuide') path = `/streaming/${override.seoableId}`;
      if (!path && override.seoableType === 'StreamingTerritoryGuide') path = `/streaming/${override.seoableId}`;
      if (!path && override.seoableType === 'GenreYearGuide') path = `/genre/${override.seoableId}`;
      if (!path && override.seoableType === 'OriginGenreGuide') path = `/origin/${override.seoableId}`;
      return path ? [absoluteUrl(path)] : [];
    }));
    return sitemap.filter((entry) => !excludedUrls.has(entry.url));
  }

  /**
   * High-velocity priority sitemap shard (`/sitemaps/fresh`, <= 300 URLs).
   * Listed first in `/sitemap.xml` so Googlebot crawls breaking trailers, live trending titles,
   * theatrical releases, and active monthly schedules within hours (even before votes accrue).
   */
  static async generateFreshSitemapData(): Promise<SitemapEntry[]> {
    const [homepageLastModified, upcomingMonths, freshMovies] = await Promise.all([
      SeoRepository.getHomepageLastModified(),
      MovieService.listUpcomingReleaseMonths().catch(() => []),
      SeoRepository.listFreshMoviesForSitemap(220),
    ]);

    const entries: SitemapEntry[] = [
      { url: siteConfig.url, lastModified: homepageLastModified, changeFrequency: 'daily', priority: 1.0 },
      { url: absoluteUrl('/trailers'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: absoluteUrl('/trailers/upcoming'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: absoluteUrl('/in-theaters'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: absoluteUrl('/popular/trending'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      { url: absoluteUrl('/upcoming'), lastModified: homepageLastModified, changeFrequency: 'daily', priority: 0.9 },
      ...upcomingMonths.slice(0, 6).map((item) => ({
        url: absoluteUrl(upcomingMonthPath(item.year, item.month)),
        lastModified: item.updatedAt,
        changeFrequency: 'daily' as const,
        priority: 0.8,
      })),
    ];

    for (const movie of freshMovies) {
      const trailer = movie.trailers[0];
      const youtubeId =
        extractYouTubeId(trailer?.sourceId || '') ||
        extractYouTubeId(movie.youtubeTrailerId || '');
      const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
      const titleWithYear = year ? `${movie.title} (${year})` : movie.title;
      const description = normalizeMetaDescription(
        movie.synopsis,
        `Watch the official trailer for ${movie.title} on MovieFlix.`,
      );
      const images: SitemapImage[] = [];
      if (movie.posterUrl) {
        images.push({
          loc: getTmdbImageUrl(movie.posterUrl, 780),
          title: `${titleWithYear} Official Movie Poster`,
        });
      }
      if (movie.backdropUrl) {
        images.push({
          loc: getTmdbImageUrl(movie.backdropUrl, 1280),
          title: `${titleWithYear} Official HD Wallpaper`,
        });
      }

      entries.push({
        url: absoluteUrl(moviePath(movie.slug)),
        lastModified: movie.updatedAt,
        changeFrequency: 'daily',
        priority: 0.9,
        ...(images.length > 0 ? { images } : {}),
        ...(youtubeId
          ? {
              video: {
                thumbnailLoc: pickVideoSitemapThumbnailUrl({
                  videoId: youtubeId,
                  backdropUrl: movie.backdropUrl,
                  thumbnailUrl: trailer?.thumbnailUrl,
                }),
                title: formatTrailerTitle(movie.title, trailer?.title, year),
                description,
                playerLoc: `https://www.youtube.com/embed/${youtubeId}`,
                publicationDate: trailer?.publishedDate || undefined,
                duration: trailer?.durationSeconds ?? undefined,
                familyFriendly: !movie.adult,
              },
            }
          : {}),
      });
    }

    return entries.slice(0, 300);
  }

  /**
   * Dedicated 2-facet programmatic sitemap shard (`/sitemaps/guides`).
   * Keeps `/sitemaps/core` ultra-focused on cornerstone hubs while filtering
   * 2-facet programmatic URLs strictly to high-demand Tier-1 markets & modern years.
   * Pre-2000 classic cinema is handled cleanly by `/decade/*` rather than single-year archives.
   */
  static async generateGuidesSitemapData(): Promise<SitemapEntry[]> {
    const [overrides, facetGuides] = await Promise.all([
      SeoRepository.listSitemapOverrides(),
      MovieService.getIndexableFacetGuides({ throwOnFailure: true }),
    ]);

    const tier1StreamingSlugs = new Set<string>([
      ...TIER1_MULTI_COUNTRY_PLATFORM_SLUGS,
      ...STREAMING_CATALOG.filter((item) => item.regionFocus !== 'asia-tier1' || ['u-next', 'watcha', 'tving'].includes(item.slug))
        .slice(0, 22)
        .map((item) => item.slug),
    ]);
    const tier1OriginSlugs = new Set<string>(
      ORIGIN_CATALOG.filter((item) => item.tier === 1).map((item) => item.slug),
    );

    const sitemap: SitemapEntry[] = [];

    // High-CPM Streaming x Genre guides (Tier-1 platforms only, >= 15 movies)
    (facetGuides?.streamingGenre || [])
      .filter((entry) => tier1StreamingSlugs.has(entry.streamingSlug) && entry.count >= 15)
      .forEach((entry) =>
        sitemap.push({
          url: absoluteUrl(`/streaming/${entry.streamingSlug}/${entry.genreSlug}`),
          changeFrequency: 'weekly',
          priority: 0.7,
        }),
      );

    // Modern Genre x Year guides (year >= 2000, >= 20 movies)
    (facetGuides?.genreYear || [])
      .filter((entry) => entry.year >= 2000 && entry.count >= 20)
      .forEach((entry) =>
        sitemap.push({
          url: absoluteUrl(`/genre/${entry.genreSlug}/${entry.year}`),
          changeFrequency: 'weekly',
          priority: 0.7,
        }),
      );

    // Tier-1 Origin x Genre guides (Tier-1 markets only, >= 20 movies)
    (facetGuides?.originGenre || [])
      .filter((entry) => tier1OriginSlugs.has(entry.originSlug) && entry.count >= 20)
      .forEach((entry) =>
        sitemap.push({
          url: absoluteUrl(`/origin/${entry.originSlug}/${entry.genreSlug}`),
          changeFrequency: 'weekly',
          priority: 0.6,
        }),
      );

    const excludedUrls = new Set(
      overrides.flatMap((override) => {
        let p = override.routePath;
        if (!p && override.seoableType === 'StreamingGenreGuide') p = `/streaming/${override.seoableId}`;
        if (!p && override.seoableType === 'GenreYearGuide') p = `/genre/${override.seoableId}`;
        if (!p && override.seoableType === 'OriginGenreGuide') p = `/origin/${override.seoableId}`;
        return p ? [absoluteUrl(p)] : [];
      }),
    );

    return sitemap.filter((entry) => !excludedUrls.has(entry.url));
  }

  static async getMovieSitemapPageCount() {
    const total = await SeoRepository.countIndexableMovies();
    return Math.ceil(total / MOVIE_SITEMAP_PAGE_SIZE);
  }

  static async generateMovieSitemapData(page: number): Promise<SitemapEntry[]> {
    if (!Number.isSafeInteger(page) || page < 0) return [];
    const movies = await SeoRepository.listIndexableMoviesForSitemap({
      skip: page * MOVIE_SITEMAP_PAGE_SIZE,
      take: MOVIE_SITEMAP_PAGE_SIZE,
    });

    return movies.map((movie) => {
      const trailer = movie.trailers[0];
      const youtubeId =
        extractYouTubeId(trailer?.sourceId || '') ||
        extractYouTubeId(movie.youtubeTrailerId || '');
      const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
      const titleWithYear = year ? `${movie.title} (${year})` : movie.title;
      const description = normalizeMetaDescription(
        movie.synopsis,
        `Watch the official trailer for ${movie.title} on MovieFlix.`
      );

      const images: SitemapImage[] = [];
      if (movie.posterUrl) {
        images.push({
          loc: getTmdbImageUrl(movie.posterUrl, 780),
          title: `${titleWithYear} Official Movie Poster`,
        });
      }
      if (movie.backdropUrl) {
        images.push({
          loc: getTmdbImageUrl(movie.backdropUrl, 1280),
          title: `${titleWithYear} Official HD Wallpaper`,
        });
      }
      const galleryBackdrops = Array.isArray(movie.images) ? movie.images : [];
      galleryBackdrops.forEach((img, idx) => {
        if (!img?.imageUrl) return;
        images.push({
          loc: getTmdbImageUrl(img.imageUrl, 1280),
          title: `${titleWithYear} HD Wallpaper & Still ${idx + 1}`,
        });
      });

      return {
        url: absoluteUrl(moviePath(movie.slug)),
        lastModified: movie.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.8,
        ...(images.length > 0 ? { images } : {}),
        ...(youtubeId
          ? {
              video: {
                thumbnailLoc: pickVideoSitemapThumbnailUrl({
                  videoId: youtubeId,
                  backdropUrl: movie.backdropUrl,
                  thumbnailUrl: trailer?.thumbnailUrl,
                }),
                title: formatTrailerTitle(movie.title, trailer?.title, year),
                description,
                playerLoc: `https://www.youtube.com/embed/${youtubeId}`,
                publicationDate: trailer?.publishedDate || undefined,
                duration: trailer?.durationSeconds ?? undefined,
                familyFriendly: !movie.adult,
              },
            }
          : {}),
      };
    });
  }

  static async getMoviesLikeSitemapPageCount() {
    const total = await MovieRepository.countIndexableMoviesLike();
    return Math.ceil(total / MOVIES_LIKE_SITEMAP_PAGE_SIZE);
  }

  static async generateMoviesLikeSitemapData(page: number): Promise<SitemapEntry[]> {
    if (!Number.isSafeInteger(page) || page < 0) return [];
    const movies = await MovieRepository.listIndexableMoviesLikeForSitemap({
      skip: page * MOVIES_LIKE_SITEMAP_PAGE_SIZE,
      take: MOVIES_LIKE_SITEMAP_PAGE_SIZE,
    });

    return movies.map((movie) => ({
      url: absoluteUrl(moviesLikePath(movie.slug)),
      lastModified: movie.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.7,
      ...(movie.posterUrl
        ? { image: { loc: getTmdbImageUrl(movie.posterUrl, 500), title: `Movies like ${movie.title}` } }
        : {}),
    }));
  }

  static async getPersonSitemapPageCount() {
    const total = await PersonRepository.countIndexableForSitemap();
    return Math.ceil(total / PERSON_SITEMAP_PAGE_SIZE);
  }

  static async generatePersonSitemapData(page: number): Promise<SitemapEntry[]> {
    if (!Number.isSafeInteger(page) || page < 0) return [];

    const people = await PersonRepository.listIndexableForSitemap({
      skip: page * PERSON_SITEMAP_PAGE_SIZE,
      take: PERSON_SITEMAP_PAGE_SIZE,
    });

    return people.map((person) => ({
      url: absoluteUrl(personPath(person.slug)),
      lastModified: person.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
      ...(person.headshotUrl
        ? {
            image: {
              loc: getTmdbImageUrl(person.headshotUrl, 500),
              title: `${person.name} portrait`,
            },
          }
        : {}),
    }));
  }

  /**
   * Generate RSS Feed XML
   */
  static async generateRssFeed() {
    return rssFeedCache.getOrLoad('rss-feed-v4', async () => {
      const movies = await SeoRepository.getRssFeedData();
      const feedUrl = absoluteUrl('/feed.xml');
      const now = new Date();
      const latestActivity = movies.reduce<Date | null>((latest, movie) => {
        const candidate = movie.updatedAt || movie.createdAt;
        return !latest || candidate > latest ? candidate : latest;
      }, null);
      const lastBuildDate = (latestActivity || now).toUTCString();

      const items = movies
        .map((m) => {
          const year = m.releaseDate ? new Date(m.releaseDate).getUTCFullYear() : null;
          const isUpcoming = Boolean(m.releaseDate && m.releaseDate > now);
          const itemTitle = year ? `${m.title} (${year})` : m.title;
          const itemUrl = escapeXml(absoluteUrl(moviePath(m.slug)));
          const poster = m.posterUrl ? getTmdbImageUrl(m.posterUrl, 500) : null;
          const youtubeId = extractYouTubeId(m.youtubeTrailerId || '');
          // Use updatedAt when fresher than releaseDate/createdAt for newly trending or newly promoted trailers,
          // clamped to `now` so RSS feeds never publish future timestamps.
          const candidateDate = isUpcoming
            ? m.updatedAt || m.createdAt
            : m.releaseDate && m.releaseDate <= now
              ? m.updatedAt > m.releaseDate
                ? m.updatedAt
                : m.releaseDate
              : m.updatedAt || m.createdAt;
          const stableDate = candidateDate > now ? now : candidateDate;
          const pubDate = stableDate.toUTCString();
          const genreNames = (m.genres || []).map((g) => g.genre.name).filter(Boolean);
          const categories = genreNames
            .map((name) => `<category><![CDATA[${escapeCdata(name)}]]></category>`)
            .join('');
          const mediaTags = [
            poster ? `<media:thumbnail url="${escapeXml(poster)}" width="500" />` : '',
            poster
              ? `<media:content url="${escapeXml(poster)}" medium="image" type="image/jpeg" width="500" />`
              : '',
            youtubeId
              ? `<media:player url="https://www.youtube.com/embed/${escapeXml(youtubeId)}" />`
              : '',
          ]
            .filter(Boolean)
            .join('\n        ');
          const factBits = [
            isUpcoming && m.releaseDate
              ? `Upcoming release: ${m.releaseDate.toISOString().slice(0, 10)}`
              : year
                ? `Released: ${year}`
                : null,
            m.runtimeMinutes && m.runtimeMinutes > 0 ? `Runtime: ${m.runtimeMinutes}m` : null,
            m.mpaaRating ? `Rated: ${m.mpaaRating}` : null,
            typeof m.voteAverage === 'number' && m.voteAverage > 0
              ? `TMDB Score: ${m.voteAverage.toFixed(1)}/10`
              : null,
            genreNames.length > 0 ? `Genres: ${genreNames.join(', ')}` : null,
          ].filter(Boolean);
          const factPrefix = factBits.length > 0 ? `${factBits.join(' · ')}. ` : '';
          const trailerNote = youtubeId
            ? ` Official YouTube trailer preview & licensed streaming guide available on ${siteConfig.name}.`
            : '';

          return `
      <item>
        <title><![CDATA[${escapeCdata(itemTitle)}]]></title>
        <link>${itemUrl}</link>
        <guid isPermaLink="true">${itemUrl}</guid>
        <pubDate>${escapeXml(pubDate)}</pubDate>
        <description><![CDATA[${escapeCdata(factPrefix + (m.synopsis || `Preview the official trailer for ${itemTitle} on MovieFlix.`) + trailerNote)}]]></description>
        ${categories}
        ${mediaTags}
      </item>`;
        })
        .join('');

      return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(siteConfig.name)} — Trending &amp; Latest Official Movie Trailers</title>
    <link>${escapeXml(siteConfig.url)}</link>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(siteConfig.description)}</description>
    <language>en</language>
    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>${items}
  </channel>
</rss>`;
    });
  }
}
