import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Calendar, Clock, Flame, ShieldCheck, Star, Users, Film } from 'lucide-react';

import { MovieService } from '@/lib/services/MovieService';
import { SeoService } from '@/lib/services/SeoService';
import { YouTubePlayer } from '@/components/public/YouTubePlayer';
import { TrailerGalleryPlayer, type TrailerGalleryItem } from '@/components/movie/TrailerGalleryPlayer';
import { getTmdbTrendingRankMap } from '@/lib/tmdb/trending';
import { MovieCard } from '@/components/public/MovieCard';
import { WatchProviders } from '@/components/movie/dynamic/WatchProviders';
import { AdSlot } from '@/components/monetization/AdSlot';
import { MovieReviews } from '@/components/movie/dynamic/MovieReviews';
import { MovieExtraInfo } from '@/components/movie/dynamic/MovieExtraInfo';
import { MovieGallery } from '@/components/movie/dynamic/MovieGallery';
import { ResponsiveDetails } from '@/components/public/ResponsiveDetails';
import { badgeVariants } from '@/components/ui/badge';
import { moviesLikePath, personPath } from '@/lib/public-routes';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  absoluteUrl,
  normalizeMetaDescription,
  organizationSchemaId,
  siteConfig,
  websiteSchemaId,
} from '@/lib/site-config';
import { buildSpeakableJsonLd, buildWatchMetaTitle } from '@/lib/seo-metadata';
import { ORIGIN_CATALOG } from '@/lib/public-catalog';
import { getOriginAdjective } from '@/lib/programmatic-guides';
import { cleanFranchiseName } from '@/lib/franchise-guides';
import { matchMovieStudios } from '@/lib/studio-catalog';
import { matchMovieThemes } from '@/lib/theme-catalog';
import { isEligibleForMoviesLikeIndex, MOVIES_LIKE_MIN_VOTES } from '@/lib/movies-like';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import { EntityViewTracker } from '@/components/public/EntityViewTracker';
import { trailerSchema } from '@/lib/trailer-schema';
import { ShareMovieButton } from '@/components/public/ShareMovieButton';
import { WatchlistButton } from '@/components/public/WatchlistButton';
import { EmbedCodeButton } from '@/components/public/EmbedCodeButton';
import { extractYouTubeId } from '@/lib/utils/youtube';
import { MovieFaqSection, MovieQuickAnswerBox } from '@/components/movie/MovieQuickFactsFaq';
import {
  buildFaqJsonLd,
  buildMovieMetaDescription,
  buildMovieQuickFactsAndFaq,
  buildRegionalStreamingSummary,
  extractUniqueProviders,
} from '@/lib/movie-aeo';
import {
  formatReleaseCountdown,
  formatUpcomingMonthName,
  isUpcomingReleaseDate,
  upcomingMonthPath,
} from '@/lib/upcoming-guides';
import { isMovieIndexableForPublicSeo } from '@/lib/seo-indexability';
import {
  getTier1StreamingTerritoryByCode,
  isTier1MultiCountryPlatform,
  streamingTerritoryPath,
} from '@/lib/tier1-geo';
import { matchStreamingCatalogSlug } from '@/lib/streaming-catalog';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await MovieService.getPublicMovie(slug);
  if (!result) notFound();
  if (result.shouldRedirect) permanentRedirect(result.canonicalPath);
  const { movie, canonicalPath } = result;
  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
  const isUpcoming = isUpcomingReleaseDate(movie.releaseDate);
  const { names: providerNames } = extractUniqueProviders(
    movie.watchProviderLinks as any,
    movie.watchProviders,
  );
  const leadActor = movie.people.find((p) => p.roleType === 'ACTOR')?.person?.name || null;
  const metaDescription = buildMovieMetaDescription({
    title: movie.title,
    year,
    releaseDate: movie.releaseDate,
    isUpcoming,
    runtimeMinutes: movie.runtimeMinutes,
    voteAverage: movie.voteAverage,
    voteCount: movie.voteCount,
    leadCast: leadActor,
    topProviders: providerNames,
    synopsis: movie.synopsis,
  });

  return SeoService.generateMetadata('Movie', movie.id, {
    title: buildWatchMetaTitle(movie.title, year, {
      isUpcoming,
      hasStreaming: providerNames.length > 0,
    }),
    description: normalizeMetaDescription(
      metaDescription,
      `Official trailer, cast, ratings, and licensed streaming guide for ${movie.title}${year ? ` (${year})` : ''} on MovieFlix.`,
    ),
    useRouteOpenGraphImage: true,
    path: canonicalPath,
    indexable: isMovieIndexableForPublicSeo(movie),
  });
}

export const revalidate = 3600;

// Generate movie pages on first visit and reuse the result until revalidation.
// Returning no build-time paths avoids a database-heavy production build.
export async function generateStaticParams() {
  return [];
}

export default async function MovieDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const result = await MovieService.getPublicMovie(slug);
  if (!result) notFound();
  if (result.shouldRedirect) permanentRedirect(result.canonicalPath);
  const { movie, canonicalPath } = result;

  const genreIds = movie.genres.map((g) => g.genreId);
  const canCheckMoviesLike =
    movie.importQualityStatus === 'READY' && (movie.voteCount ?? 0) >= MOVIES_LIKE_MIN_VOTES;
  const [relatedMovies, facetGuides, directRecCount] = await Promise.all([
    MovieService.getRelatedMovies(movie.id, genreIds),
    MovieService.getCachedIndexableFacetGuides().catch(() => null),
    canCheckMoviesLike
      ? MovieService.countPublishedDirectRecommendations(movie.id).catch(() => 0)
      : Promise.resolve(0),
  ]);
  const hasMoviesLikeGuide = isEligibleForMoviesLikeIndex({
    importQualityStatus: movie.importQualityStatus,
    voteCount: movie.voteCount,
    recommendationCount: directRecCount,
  });

  // Deduplicate and group crew members by personId to prevent duplicate React keys
  const directorMap = new Map<string, (typeof movie.people)[0]>();
  for (const d of movie.people) {
    if (d.roleType === 'DIRECTOR' && !directorMap.has(d.personId)) {
      directorMap.set(d.personId, d);
    }
  }
  const directors = Array.from(directorMap.values());

  const castMap = new Map<string, (typeof movie.people)[0]>();
  for (const c of movie.people) {
    if (c.roleType === 'ACTOR' && !castMap.has(c.personId)) {
      castMap.set(c.personId, c);
    }
  }
  const cast = Array.from(castMap.values());

  const crewMap = new Map<
    string,
    {
      personId: string;
      person: (typeof movie.people)[0]['person'];
      roles: string[];
    }
  >();
  for (const p of movie.people) {
    if (['WRITER', 'COMPOSER', 'CINEMATOGRAPHER', 'EDITOR'].includes(p.roleType)) {
      const roleLabel = p.roleType.toLowerCase().replace('_', ' ');
      const existing = crewMap.get(p.personId);
      if (existing) {
        if (!existing.roles.includes(roleLabel)) {
          existing.roles.push(roleLabel);
        }
      } else {
        crewMap.set(p.personId, {
          personId: p.personId,
          person: p.person,
          roles: [roleLabel],
        });
      }
    }
  }
  const otherCrew = Array.from(crewMap.values());

  const year = movie.releaseDate ? new Date(movie.releaseDate).getUTCFullYear() : null;
  const isUpcoming = isUpcomingReleaseDate(movie.releaseDate);
  const upcomingCountdown = isUpcoming ? formatReleaseCountdown(movie.releaseDate) : null;
  const trendingRankMap = await getTmdbTrendingRankMap({ coldTimeoutMs: 500 }).catch(() => new Map<number, number>());
  const liveTrendingRank =
    typeof movie.tmdbId === 'number' ? (trendingRankMap.get(movie.tmdbId) ?? null) : null;

  const trailerPriority: Record<string, number> = {
    TRAILER: 1,
    TEASER: 2,
    FEATURETTE: 3,
    CLIP: 4,
    BEHIND_THE_SCENES: 5,
    BLOOPERS: 6,
  };
  const activeYoutubeTrailers = movie.trailers
    .filter((trailer) => trailer.status === 'ACTIVE' && trailer.sourceType === 'YOUTUBE' && Boolean(extractYouTubeId(trailer.sourceId)))
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return (trailerPriority[a.videoType] ?? 9) - (trailerPriority[b.videoType] ?? 9);
    });
  const primaryTrailer = activeYoutubeTrailers[0];
  const youtubeId =
    extractYouTubeId(primaryTrailer?.sourceId || '') ||
    extractYouTubeId(movie.youtubeTrailerId || '');

  const galleryTrailers: TrailerGalleryItem[] = [];
  const seenTrailerKeys = new Set<string>();
  for (const trailer of activeYoutubeTrailers) {
    const cleanId = extractYouTubeId(trailer.sourceId);
    if (!cleanId || seenTrailerKeys.has(cleanId)) continue;
    seenTrailerKeys.add(cleanId);
    galleryTrailers.push({
      id: trailer.id,
      sourceId: cleanId,
      title: trailer.title || `${movie.title} Official Trailer`,
      videoType: trailer.videoType,
      isPrimary: trailer.isPrimary || galleryTrailers.length === 0,
    });
    if (galleryTrailers.length >= 8) break;
  }
  const legacyReviews = Array.isArray(movie.reviews)
    ? movie.reviews.filter((review) => Boolean(review && typeof review === 'object'))
    : [];
  const resolvedReviews =
    movie.movieReviews && movie.movieReviews.length > 0 ? movie.movieReviews : legacyReviews;
  const movieUrl = absoluteUrl(canonicalPath);
  const description = normalizeMetaDescription(movie.synopsis, `Official trailer, cast, ratings, and licensed streaming guide for ${movie.title} on MovieFlix.`);
  const matchingOrigins = ORIGIN_CATALOG.filter((origin) =>
    origin.countryCodes.some((code) => movie.countries.some(({ country }) => country.isoCode === code)) ||
    origin.languageCodes.some((code) => movie.languages.some(({ language }) => language.isoCode === code))
  );
  const matchedStudios = matchMovieStudios(movie.companies, 2);
  const matchedThemes = matchMovieThemes(movie.keywords, 3);
  const { names: providerNames, hubLinks } = extractUniqueProviders(
    movie.watchProviderLinks as any,
    movie.watchProviders,
  );
  const regionalSummary = buildRegionalStreamingSummary(movie.watchProviderLinks as any);
  const activeCollections = movie.collections.filter(
    (c) => c.collection.isActive && Boolean(c.collection.slug?.trim()),
  );
  const { quickSummary, faqs, postCreditsLabel } = buildMovieQuickFactsAndFaq({
    title: movie.title,
    year,
    releaseDate: movie.releaseDate,
    runtimeMinutes: movie.runtimeMinutes,
    ageRating: movie.ageRating,
    mpaaRating: movie.mpaaRating,
    voteAverage: movie.voteAverage,
    voteCount: movie.voteCount,
    genres: movie.genres.map(({ genre }) => genre.name),
    directors: directors.map(({ person }) => person.name),
    cast: cast.map((c) => ({ name: c.person.name, characterName: c.characterName })),
    countries: movie.countries.map(({ country }) => country.name),
    languages: movie.languages.map(({ language }) => language.name),
    hasActiveTrailer: Boolean(youtubeId),
    providerNames,
    keywords: movie.keywords.map(({ keyword }) => keyword.name),
    franchises: activeCollections.map((c) => ({
      name: cleanFranchiseName(c.collection.title),
      slug: c.collection.slug,
    })),
    relatedTitles: relatedMovies.map((rm) => rm.title),
    budget: typeof movie.budget === 'number' ? movie.budget : null,
    revenue: typeof movie.revenue === 'number' ? movie.revenue : null,
    regionalSummary,
  });
  const faqSchema = buildFaqJsonLd(movieUrl, faqs);
  const primaryGenre = movie.genres[0]?.genre || null;
  const breadcrumbItems = [
    { name: 'Home', path: '/' },
    { name: 'Movies', path: '/movies' },
    ...(primaryGenre ? [{ name: primaryGenre.name, path: `/genre/${primaryGenre.slug}` }] : []),
    { name: movie.title, path: canonicalPath },
  ];
  const safeHomepageUrl = (() => {
    const raw = movie.homepage?.trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  })();
  const sameAs = [
    movie.imdbId && /^tt\d+$/.test(movie.imdbId.trim())
      ? `https://www.imdb.com/title/${movie.imdbId.trim()}/`
      : null,
    movie.tmdbId ? `https://www.themoviedb.org/movie/${movie.tmdbId}` : null,
    safeHomepageUrl,
  ].filter((value): value is string => Boolean(value));
  const alternateName =
    movie.originalTitle?.trim() &&
    movie.originalTitle.trim().toLowerCase() !== movie.title.trim().toLowerCase()
      ? movie.originalTitle.trim()
      : undefined;
  const countryOfOrigin = movie.countries.length
    ? movie.countries.map(({ country }) => ({ '@type': 'Country', name: country.name }))
    : undefined;
  const inLanguage = (() => {
    const original = movie.originalLanguage?.trim().toLowerCase();
    if (original && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(original)) {
      return original;
    }
    const isoCodes = movie.languages
      .map(({ language }) => language.isoCode?.trim().toLowerCase())
      .filter((code): code is string => Boolean(code && /^[a-z]{2,3}$/.test(code)));
    if (isoCodes.length === 1) return isoCodes[0];
    if (isoCodes.length > 1) return [...new Set(isoCodes)];
    return 'en';
  })();

  const contextualGuideLinks: Array<{ href: string; label: string }> = [];
  const seenTerritoryHrefs = new Set<string>();
  const movieOriginCodes = movie.countries
    .map(({ country }) => country.isoCode?.trim().toUpperCase())
    .filter((code): code is string => Boolean(code));
  const defaultPriorityCodes = ['US', 'GB', 'CA', 'AU', 'DE', 'FR', 'ES', 'IT', 'JP', 'KR'];
  const priorityTerritoryCodes = Array.from(
    new Set([...movieOriginCodes, ...defaultPriorityCodes]),
  );
  const providerLinksList = Array.isArray(movie.watchProviderLinks) ? movie.watchProviderLinks : [];
  for (const code of priorityTerritoryCodes) {
    if (seenTerritoryHrefs.size >= 4) break;
    const territory = getTier1StreamingTerritoryByCode(code);
    if (!territory) continue;
    for (const link of providerLinksList) {
      if (link.countryCode !== code || !link.provider?.name) continue;
      const platformSlug = matchStreamingCatalogSlug(link.provider.name);
      if (!platformSlug || !isTier1MultiCountryPlatform(platformSlug)) continue;
      const href = streamingTerritoryPath(platformSlug, territory.slug);
      if (seenTerritoryHrefs.has(href)) continue;
      seenTerritoryHrefs.add(href);
      const hubMatch = hubLinks.find((h) => h.slug === platformSlug);
      contextualGuideLinks.push({
        href,
        label: `${hubMatch?.name || link.provider.name} ${territory.shortName}`,
      });
      break;
    }
  }
  if (primaryGenre && facetGuides) {
    if (
      year &&
      facetGuides.genreYear.some(
        (entry) => entry.genreSlug === primaryGenre.slug && entry.year === year,
      )
    ) {
      contextualGuideLinks.push({
        href: `/genre/${primaryGenre.slug}/${year}`,
        label: `${year} ${primaryGenre.name} movies`,
      });
    }
    for (const hub of hubLinks.slice(0, 2)) {
      if (
        facetGuides.streamingGenre.some(
          (entry) => entry.streamingSlug === hub.slug && entry.genreSlug === primaryGenre.slug,
        )
      ) {
        contextualGuideLinks.push({
          href: `/streaming/${hub.slug}/${primaryGenre.slug}`,
          label: `${primaryGenre.name} on ${hub.name}`,
        });
      }
    }
    const firstOrigin = matchingOrigins[0];
    if (
      firstOrigin &&
      facetGuides.originGenre.some(
        (entry) => entry.originSlug === firstOrigin.slug && entry.genreSlug === primaryGenre.slug,
      )
    ) {
      contextualGuideLinks.push({
        href: `/origin/${firstOrigin.slug}/${primaryGenre.slug}`,
        label: `${getOriginAdjective(firstOrigin)} ${primaryGenre.name} movies`,
      });
    }
  }

  const titleWithYear = year ? `${movie.title} (${year})` : movie.title;
  const seenImageUrls = new Set<string>();
  const movieImageObjects: Array<Record<string, unknown>> = [];
  const pushImageObject = (
    rawUrl: string | null | undefined,
    widthTier: number,
    caption: string,
    dims?: { width?: number | null; height?: number | null },
  ) => {
    if (!rawUrl?.trim()) return;
    const resolved = getTmdbImageUrl(rawUrl.trim(), widthTier);
    if (!resolved || seenImageUrls.has(resolved)) return;
    seenImageUrls.add(resolved);
    movieImageObjects.push({
      '@type': 'ImageObject',
      url: resolved,
      contentUrl: resolved,
      caption,
      ...(dims?.width && dims.width > 0 ? { width: dims.width } : {}),
      ...(dims?.height && dims.height > 0 ? { height: dims.height } : {}),
    });
  };

  pushImageObject(movie.posterUrl, 780, `${titleWithYear} Official Movie Poster`);
  pushImageObject(movie.backdropUrl, 1280, `${titleWithYear} Official HD Wallpaper`);
  const gallerySchemaImages = (movie.images || [])
    .filter((img) => img.imageType === 'BACKDROP' || img.imageType === 'POSTER')
    .slice(0, 6);
  gallerySchemaImages.forEach((img, idx) => {
    const isPoster = img.imageType === 'POSTER';
    const targetWidth = isPoster ? 780 : 1280;
    const scaledDims =
      img.width && img.height && img.width > 0 && img.height > 0
        ? img.width > targetWidth
          ? { width: targetWidth, height: Math.round((img.height * targetWidth) / img.width) }
          : { width: img.width, height: img.height }
        : undefined;
    pushImageObject(
      img.imageUrl,
      targetWidth,
      isPoster
        ? `${titleWithYear} Official Movie Poster ${idx + 1}`
        : `${titleWithYear} Official HD Wallpaper & Still ${idx + 1}`,
      scaledDims,
    );
  });

  const writers = movie.people.filter((p) => p.roleType === 'WRITER');
  const composers = movie.people.filter((p) => p.roleType === 'COMPOSER');
  const editors = movie.people.filter((p) => p.roleType === 'EDITOR');
  const dedupeSchemaPeople = (list: typeof movie.people) => {
    const seen = new Set<string>();
    return list.flatMap(({ personId, person }) => {
      if (seen.has(personId)) return [];
      seen.add(personId);
      const url = absoluteUrl(personPath(person.slug));
      return [{ '@type': 'Person', '@id': `${url}#person`, name: person.name, url }];
    });
  };
  const writerNodes = dedupeSchemaPeople(writers);
  const composerNodes = dedupeSchemaPeople(composers);
  const editorNodes = dedupeSchemaPeople(editors);

  const movieSchemaDescription = (() => {
    const clean = (movie.synopsis || '').replace(/\s+/g, ' ').trim();
    if (!clean) return description;
    if (clean.length <= 450) return clean;
    const cut = clean.slice(0, 447);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 320 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:\-—]+$/, '')}...`;
  })();
  const movieIsoDuration = (() => {
    if (!movie.runtimeMinutes || movie.runtimeMinutes <= 0) return undefined;
    const hours = Math.floor(movie.runtimeMinutes / 60);
    const mins = movie.runtimeMinutes % 60;
    if (hours > 0 && mins > 0) return `PT${hours}H${mins}M`;
    if (hours > 0) return `PT${hours}H`;
    return `PT${mins}M`;
  })();
  const studioSlugByTmdbId = new Map<number, string>();
  for (const studio of matchedStudios) {
    for (const id of studio.tmdbIds) {
      studioSlugByTmdbId.set(id, studio.slug);
    }
  }

  const videoGraphNodes = activeYoutubeTrailers
    .slice(0, 4)
    .map((trailer, index) => {
      const videoId = extractYouTubeId(trailer.sourceId);
      if (!videoId) return undefined;
      const typeLabel = trailer.videoType.toLowerCase().replace(/_/g, ' ');
      const trailerDesc = `Official ${typeLabel} for ${titleWithYear}. ${description}`;
      return trailerSchema({
        id: index === 0 ? `${movieUrl}#trailer` : `${movieUrl}#trailer-${index + 1}`,
        aboutId: `${movieUrl}#movie`,
        videoId,
        movieTitle: movie.title,
        year,
        title: trailer.title || `${movie.title} Official Trailer`,
        description: trailerDesc,
        backdropUrl: movie.backdropUrl,
        thumbnailUrl: trailer.thumbnailUrl,
        publishedDate: trailer.publishedDate,
        fallbackCreatedAt: trailer.createdAt ?? movie.createdAt,
        durationSeconds: trailer.durationSeconds,
        isFamilyFriendly: !movie.adult,
        inLanguage: typeof inLanguage === 'string' ? inLanguage : inLanguage?.[0],
      });
    })
    .filter((node): node is NonNullable<ReturnType<typeof trailerSchema>> => Boolean(node));
  const fallbackTrailerNode =
    videoGraphNodes.length === 0
      ? trailerSchema({
          id: `${movieUrl}#trailer`,
          aboutId: `${movieUrl}#movie`,
          videoId: youtubeId,
          movieTitle: movie.title,
          year,
          title: primaryTrailer?.title || `${movie.title} Official Trailer`,
          description: `Official trailer for ${titleWithYear}. ${description}`,
          backdropUrl: movie.backdropUrl,
          thumbnailUrl: primaryTrailer?.thumbnailUrl,
          publishedDate: primaryTrailer?.publishedDate,
          fallbackCreatedAt: primaryTrailer?.createdAt ?? movie.createdAt,
          durationSeconds: primaryTrailer?.durationSeconds,
          isFamilyFriendly: !movie.adult,
          inLanguage: typeof inLanguage === 'string' ? inLanguage : inLanguage?.[0],
        })
      : undefined;
  const resolvedVideoGraphNodes =
    videoGraphNodes.length > 0
      ? videoGraphNodes
      : fallbackTrailerNode
        ? [fallbackTrailerNode]
        : [];
  const primaryVideoGraphNode = resolvedVideoGraphNodes[0];
  const resolvedTrailerRefs =
    resolvedVideoGraphNodes.length > 1
      ? resolvedVideoGraphNodes.map((node) => ({ '@id': node['@id'] }))
      : primaryVideoGraphNode
        ? { '@id': primaryVideoGraphNode['@id'] }
        : undefined;
  const hasWatchProviders = Boolean(
    movie.watchProviders || (movie.watchProviderLinks && movie.watchProviderLinks.length > 0),
  );

  const runtimeGuideHref =
    movie.runtimeMinutes && movie.runtimeMinutes >= 60 && movie.runtimeMinutes <= 90
      ? '/movies/under-90-minutes'
      : movie.runtimeMinutes && movie.runtimeMinutes > 90 && movie.runtimeMinutes <= 120
        ? '/movies/under-2-hours'
        : movie.runtimeMinutes && movie.runtimeMinutes >= 150
          ? '/movies/over-150-minutes'
          : null;
  const effectiveCert = (movie.mpaaRating || movie.ageRating || '').trim().toUpperCase();
  const mpaaGuideHref =
    effectiveCert === 'PG-13'
      ? '/movies/pg-13'
      : effectiveCert === 'R'
        ? '/movies/r-rated'
        : effectiveCert === 'G' || effectiveCert === 'PG'
          ? '/movies/family-friendly'
          : null;
  const decadeStart = year ? Math.floor(year / 10) * 10 : null;
  const decadeSlug =
    decadeStart && decadeStart >= 1950 && decadeStart <= 2020 ? `${decadeStart}s` : null;
  const upcomingMonthHref =
    isUpcoming && movie.releaseDate && year
      ? upcomingMonthPath(year, new Date(movie.releaseDate).getUTCMonth() + 1)
      : null;
  const upcomingMonthLabel =
    isUpcoming && movie.releaseDate && year
      ? `${formatUpcomingMonthName(new Date(movie.releaseDate).getUTCMonth() + 1)} ${year}`
      : null;

  const syncedAtDate = movie.tmdbSyncedAt || movie.updatedAt;
  const syncedAtIso = syncedAtDate.toISOString();
  const formattedSyncedAt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(syncedAtDate);
  const releaseDateIso = movie.releaseDate ? movie.releaseDate.toISOString().slice(0, 10) : undefined;
  const breadcrumbId = `${movieUrl}#breadcrumb`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${movieUrl}#webpage`,
        url: movieUrl,
        name: movie.title,
        description,
        inLanguage: 'en',
        dateModified: syncedAtIso,
        isPartOf: { '@id': websiteSchemaId() },
        publisher: { '@id': organizationSchemaId() },
        breadcrumb: { '@id': breadcrumbId },
        mainEntity: { '@id': `${movieUrl}#movie` },
        speakable: buildSpeakableJsonLd(),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumbId,
        itemListElement: breadcrumbItems.map((item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: absoluteUrl(item.path),
        })),
      },
      {
        '@type': 'Movie',
        '@id': `${movieUrl}#movie`,
        url: movieUrl,
        mainEntityOfPage: { '@id': `${movieUrl}#webpage` },
        name: movie.title,
        alternateName,
        ...(movie.tagline?.trim() ? { slogan: movie.tagline.trim() } : {}),
        description: movieSchemaDescription,
        dateModified: syncedAtIso,
        image:
          movieImageObjects.length > 1
            ? movieImageObjects
            : movieImageObjects[0] || movie.posterUrl || movie.backdropUrl || undefined,
        datePublished: releaseDateIso,
        ...(releaseDateIso
          ? {
              releasedEvent: {
                '@type': 'PublicationEvent',
                startDate: releaseDateIso,
                ...(movie.countries[0]
                  ? { location: { '@type': 'Country', name: movie.countries[0].country.name } }
                  : {}),
              },
            }
          : {}),
        duration: movieIsoDuration,
        contentRating: movie.ageRating || movie.mpaaRating || undefined,
        countryOfOrigin,
        inLanguage,
        sameAs: sameAs.length ? sameAs : undefined,
        genre: movie.genres.length ? movie.genres.map(({ genre }) => genre.name) : undefined,
        director: directors.length
          ? directors.map(({ person }) => ({ '@type': 'Person', '@id': `${absoluteUrl(personPath(person.slug))}#person`, name: person.name, url: absoluteUrl(personPath(person.slug)) }))
          : undefined,
        actor: cast.length
          ? cast.slice(0, 15).map(({ person }) => ({ '@type': 'Person', '@id': `${absoluteUrl(personPath(person.slug))}#person`, name: person.name, url: absoluteUrl(personPath(person.slug)) }))
          : undefined,
        ...(writerNodes.length ? { author: writerNodes } : {}),
        ...(composerNodes.length ? { musicBy: composerNodes } : {}),
        ...(editorNodes.length ? { editor: editorNodes } : {}),
        ...(activeCollections.length
          ? {
              isPartOf: activeCollections.map((c) => ({
                '@type': 'CreativeWorkSeries',
                name: cleanFranchiseName(c.collection.title),
                url: absoluteUrl(`/collection/${c.collection.slug}`),
              })),
            }
          : {}),
        productionCompany: movie.companies.length
          ? movie.companies.map(({ company }) => {
              const matchedSlug =
                typeof company.tmdbId === 'number' ? studioSlugByTmdbId.get(company.tmdbId) : undefined;
              return {
                '@type': 'Organization',
                name: company.name,
                ...(matchedSlug ? { url: absoluteUrl(`/studio/${matchedSlug}`) } : {}),
              };
            })
          : undefined,
        keywords: movie.keywords.map(({ keyword }) => keyword.name).join(', ') || undefined,
        ...(resolvedTrailerRefs ? { trailer: resolvedTrailerRefs } : {}),
      },
      ...resolvedVideoGraphNodes,
      ...(faqSchema ? [faqSchema] : []),
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <EntityViewTracker
        eventName="movie_view"
        entityId={movie.id}
        recentlyViewedMovie={{
          id: movie.id,
          slug: movie.slug,
          title: movie.title,
          posterUrl: movie.posterUrl,
          releaseYear: year,
          runtimeMinutes: movie.runtimeMinutes ?? null,
          voteAverage: movie.voteAverage ?? null,
        }}
      />

      {/* Official Trailer Preview Section */}
      <section className="w-full bg-[#080908]">
        <div className="mx-auto max-w-7xl py-0 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
          {galleryTrailers.length > 1 ? (
            <TrailerGalleryPlayer
              movieId={movie.id}
              movieTitle={movie.title}
              backdropUrl={movie.backdropUrl}
              trailers={galleryTrailers}
              className="rounded-none sm:rounded-xl"
            />
          ) : youtubeId ? (
            <YouTubePlayer
              videoId={youtubeId}
              movieId={movie.id}
              movieTitle={movie.title}
              backdropUrl={movie.backdropUrl}
              className="rounded-none sm:rounded-xl"
            />
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center border border-white/10 bg-[#151613] sm:rounded-2xl">
              <Film className="w-16 h-16 text-muted-foreground mb-4 opacity-50" />
              <p className="font-medium text-white/60">Official trailer not available yet</p>
            </div>
          )}

          <div
            role="note"
            aria-label="Official trailer and non-hosting notice"
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-y border-white/10 bg-white/[0.04] px-4 py-2 text-[11px] leading-relaxed text-white/75 sm:mt-3 sm:rounded-xl sm:border sm:py-2.5 sm:text-xs"
          >
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-white">Official Trailer Preview Only:</strong>{' '}
                MovieFlix is an informational movie database and does not host, upload, or stream full-length movies.{' '}
                <span className="hidden sm:inline">
                  Official trailers play directly via YouTube; use the licensed services listed below for full-film access.
                </span>
              </span>
            </p>
            <Link
              href="/dmca"
              prefetch={false}
              className="shrink-0 font-semibold text-[#f48a6f] hover:underline"
            >
              DMCA &amp; Rights Notice →
            </Link>
          </div>
        </div>
      </section>

      <article className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8 lg:py-14">
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground sm:mb-8"
        >
          {breadcrumbItems.map((item, index) => (
            <span key={item.path} className="flex items-center gap-2">
              {index > 0 ? <span aria-hidden="true">/</span> : null}
              {index === breadcrumbItems.length - 1 ? (
                <span aria-current="page" className="truncate text-foreground">
                  {item.name}
                </span>
              ) : (
                <Link href={item.path} prefetch={false} className="transition-colors hover:text-primary">
                  {item.name}
                </Link>
              )}
            </span>
          ))}
        </nav>

        <div className="grid gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-10">
          <div className="order-1 min-w-0 lg:col-start-2 lg:row-start-1">
            <div className="flex items-start gap-4 lg:block">
              {/* Compact Poster beside Title on Phone & Tablet (< lg) */}
              {movie.posterUrl ? (
                <div className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl bg-muted shadow-lg ring-1 ring-black/10 sm:w-28 lg:hidden dark:ring-white/10">
                  <Image
                    src={movie.posterUrl}
                    alt={`${titleWithYear} official movie poster`}
                    fill
                    sizes="(max-width: 639px) 96px, 112px"
                    className="object-cover"
                  />
                </div>
              ) : null}

              <div className="min-w-0 flex-1">
                {isUpcoming || liveTrendingRank ? (
                  <div className="mb-2.5 flex flex-wrap items-center gap-1.5 sm:mb-3 sm:gap-2">
                    {liveTrendingRank ? (
                      <Link
                        href="/popular/trending"
                        prefetch={false}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 transition hover:bg-amber-500/20 sm:px-3 sm:py-1 sm:text-xs dark:text-amber-400"
                      >
                        <Flame className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                        <span>#{liveTrendingRank} Trending</span>
                      </Link>
                    ) : null}
                    {isUpcoming ? (
                      <Link
                        href="/upcoming"
                        prefetch={false}
                        className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary transition hover:bg-primary/20 sm:px-3 sm:py-1 sm:text-xs"
                      >
                        <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                        <span>Upcoming{upcomingCountdown ? ` · ${upcomingCountdown}` : ''}</span>
                      </Link>
                    ) : null}
                  </div>
                ) : null}

                {movie.logoUrl ? (
                  <div className="relative mb-4 hidden h-14 w-full max-w-xs lg:block">
                    <Image
                      src={movie.logoUrl}
                      alt={`${movie.title} logo`}
                      fill
                      className="object-contain object-left"
                      sizes="320px"
                    />
                  </div>
                ) : null}

                <h1 className="break-words text-balance text-[1.6rem] font-semibold leading-[1.08] tracking-[-0.04em] sm:text-4xl lg:text-5xl xl:text-[3.5rem]">
                  {movie.title}{' '}
                  {year ? <span className="font-normal text-muted-foreground">({year})</span> : null}
                </h1>

                {movie.tagline ? (
                  <p className="mt-1.5 max-w-2xl text-pretty text-sm italic text-muted-foreground sm:mt-2 sm:text-base lg:text-lg">
                    “{movie.tagline}”
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground sm:mt-4 sm:gap-x-4 sm:text-sm">
                  {movie.voteAverage ? (
                    <div className="inline-flex items-center gap-1 rounded-lg border bg-muted/65 px-2 py-0.5 font-semibold text-foreground sm:px-2.5 sm:py-1">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 sm:h-4 sm:w-4" />
                      <span className="tabular-nums">{movie.voteAverage.toFixed(1)}</span>
                      {movie.voteCount ? (
                        <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
                          ({movie.voteCount.toLocaleString('en-US')} votes)
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {movie.releaseDate ? (
                    <div className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      <span>
                        {new Intl.DateTimeFormat('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          timeZone: 'UTC',
                        }).format(new Date(movie.releaseDate))}
                      </span>
                    </div>
                  ) : null}
                  {movie.runtimeMinutes ? (
                    runtimeGuideHref ? (
                      <Link
                        href={runtimeGuideHref}
                        prefetch={false}
                        className="flex items-center gap-1 transition-colors hover:text-primary hover:underline"
                      >
                        <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        <span className="tabular-nums">{movie.runtimeMinutes} min</span>
                      </Link>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        <span className="tabular-nums">{movie.runtimeMinutes} min</span>
                      </div>
                    )
                  ) : null}
                  {effectiveCert ? (
                    mpaaGuideHref ? (
                      <Link
                        href={mpaaGuideHref}
                        prefetch={false}
                        className="rounded border bg-muted/60 px-1.5 py-0.5 text-[11px] font-semibold text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                      >
                        {effectiveCert}
                      </Link>
                    ) : (
                      <span className="rounded border bg-muted/60 px-1.5 py-0.5 text-[11px] font-semibold text-foreground">
                        {effectiveCert}
                      </span>
                    )
                  ) : null}
                </div>
              </div>
            </div>

            {movie.genres.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-1.5 sm:gap-2">
                {movie.genres.map((g) => (
                  <Link
                    key={g.genreId}
                    href={`/genre/${g.genre.slug}`}
                    prefetch={false}
                    className={badgeVariants({ variant: 'secondary' })}
                  >
                    {g.genre.name}
                  </Link>
                ))}
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {hasWatchProviders ? (
                <a
                  href="#watch-providers"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 active:scale-[.98]"
                >
                  <span>Streaming Options</span>
                  <span aria-hidden="true">↓</span>
                </a>
              ) : null}
              <WatchlistButton
                movie={{
                  id: movie.id,
                  tmdbId: movie.tmdbId ?? null,
                  slug: movie.slug,
                  title: movie.title,
                  posterUrl: movie.posterUrl,
                  releaseYear: year,
                  runtimeMinutes: movie.runtimeMinutes ?? null,
                  voteAverage: movie.voteAverage ?? null,
                }}
              />
              <ShareMovieButton title={movie.title} year={year} url={movieUrl} variant="inline" />
              <EmbedCodeButton
                siteUrl={siteConfig.url}
                slug={movie.slug}
                title={movie.title}
                year={year}
              />
            </div>

            <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              <span>
                Metadata verified <time dateTime={syncedAtIso}>{formattedSyncedAt}</time>
              </span>
              {movie.tmdbId ? (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`https://www.themoviedb.org/movie/${movie.tmdbId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    TMDB ↗
                  </a>
                </>
              ) : null}
              {movie.imdbId && /^tt\d+$/.test(movie.imdbId.trim()) ? (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`https://www.imdb.com/title/${movie.imdbId.trim()}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    IMDb ↗
                  </a>
                </>
              ) : null}
            </p>
          </div>

          <div className="order-2 flex flex-col gap-6 max-w-none lg:col-start-2 lg:row-start-2 lg:prose-base dark:prose-invert">
            <section aria-labelledby="movie-story-heading">
              <h2 id="movie-story-heading" className="mb-3 text-2xl font-semibold tracking-[-0.035em]">The story</h2>
              <p className="max-w-[68ch] text-base leading-7 text-muted-foreground sm:leading-8">
                {movie.synopsis || 'A synopsis has not been added yet.'}
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-sm">
                {upcomingMonthHref && upcomingMonthLabel ? (
                  <Link href={upcomingMonthHref} prefetch={false} className="rounded-lg border border-primary/35 bg-primary/8 px-3 py-2 font-medium text-primary transition hover:border-primary hover:bg-primary/15">
                    {upcomingMonthLabel} releases
                  </Link>
                ) : null}
                {isUpcoming ? <Link href={year ? `/upcoming/${year}` : '/upcoming'} prefetch={false} className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 font-medium text-foreground transition hover:border-primary hover:text-primary">{year ? `Upcoming ${year} movies` : 'Upcoming releases'}</Link> : null}
                {year ? <Link href={`/year/${year}`} prefetch={false} className="rounded-lg border px-3 py-2 font-medium transition hover:border-primary hover:text-primary">More from {year}</Link> : null}
                {decadeSlug ? <Link href={`/decade/${decadeSlug}`} prefetch={false} className="rounded-lg border px-3 py-2 font-medium transition hover:border-primary hover:text-primary">{decadeSlug} movies</Link> : null}
                {matchingOrigins.map((origin) => <Link key={origin.slug} href={`/origin/${origin.slug}`} prefetch={false} className="rounded-lg border px-3 py-2 font-medium transition hover:border-primary hover:text-primary">{origin.label}</Link>)}
                {matchedStudios.map((studio) => (
                  <Link key={studio.slug} href={`/studio/${studio.slug}`} prefetch={false} className="rounded-lg border px-3 py-2 font-medium transition hover:border-primary hover:text-primary">
                    {studio.name} movies
                  </Link>
                ))}
                {matchedThemes.map((theme) => (
                  <Link key={theme.slug} href={`/theme/${theme.slug}`} prefetch={false} className="rounded-lg border px-3 py-2 font-medium transition hover:border-primary hover:text-primary">
                    {theme.label}
                  </Link>
                ))}
                {contextualGuideLinks.map((guide) => (
                  <Link key={guide.href} href={guide.href} prefetch={false} className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 font-medium text-foreground transition hover:border-primary hover:text-primary">
                    {guide.label}
                  </Link>
                ))}
              </div>
            </section>

            <MovieQuickAnswerBox
              movieTitle={movie.title}
              quickSummary={quickSummary}
              streamingHubLinks={hubLinks}
              regionalSummary={regionalSummary}
              postCreditsLabel={postCreditsLabel}
            />
          </div>

          {/* Sidebar / Poster (Flows naturally on desktop so tall WatchProviders + ExtraInfo cards never trap below the fold) */}
          <aside
            aria-labelledby="movie-sidebar-heading"
            className="order-3 flex flex-col lg:col-start-1 lg:row-span-3 lg:row-start-1"
          >
            <h2 id="movie-sidebar-heading" className="sr-only">Movie details and streaming options</h2>
            <div className="relative hidden aspect-[2/3] w-full overflow-hidden rounded-[1.35rem] shadow-2xl ring-1 ring-black/10 lg:order-1 lg:block dark:ring-white/10">
              {movie.posterUrl ? (
                <Image
                  src={movie.posterUrl}
                  alt={`${titleWithYear} official movie poster`}
                  fill
                  preload={!youtubeId}
                  fetchPriority={!youtubeId ? 'high' : undefined}
                  sizes="(max-width: 1279px) 25vw, 290px"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-muted">
                  <Film className="h-12 w-12 text-muted-foreground opacity-50" />
                </div>
              )}
            </div>

            {hasWatchProviders && (
              <div id="watch-providers" className="order-1 scroll-mt-24 lg:order-2 lg:mt-5">
                <WatchProviders
                  providers={movie.watchProviderLinks?.length ? undefined : movie.watchProviders}
                  links={movie.watchProviderLinks as any}
                  movieSlug={movie.slug}
                  movieTitle={movie.title}
                />
              </div>
            )}

            <div className="order-2 mt-4 sm:mt-5 lg:order-3 lg:mt-6">
              <ResponsiveDetails label="More movie details">
                {((movie.originalTitle && movie.originalTitle !== movie.title) ||
                  movie.mpaaRating ||
                  (movie.alternativeTitles && movie.alternativeTitles.length > 0)) && (
                  <div className="cinema-panel flex flex-col gap-4 rounded-2xl p-5">
                    <div>
                      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        Info
                      </h3>
                      <dl className="space-y-2 text-sm">
                        {movie.originalTitle && movie.originalTitle !== movie.title && (
                          <div className="flex flex-col">
                            <dt className="text-muted-foreground">Original Title</dt>
                            <dd className="font-medium">{movie.originalTitle}</dd>
                          </div>
                        )}
                        {movie.mpaaRating && (
                          <div className="flex flex-col">
                            <dt className="text-muted-foreground">Rating</dt>
                            <dd className="font-medium">
                              {mpaaGuideHref ? (
                                <Link href={mpaaGuideHref} prefetch={false} className="text-primary hover:underline">
                                  {movie.mpaaRating}
                                </Link>
                              ) : (
                                movie.mpaaRating
                              )}
                            </dd>
                          </div>
                        )}
                        {movie.alternativeTitles && movie.alternativeTitles.length > 0 && (
                          <div className="flex flex-col mt-2">
                            <dt className="text-muted-foreground">Also Known As</dt>
                            <dd className="font-medium text-xs text-muted-foreground line-clamp-2">
                              {movie.alternativeTitles
                                .slice(0, 4)
                                .map((a) => a.title)
                                .join(', ')}
                              {movie.alternativeTitles.length > 4 &&
                                ` +${movie.alternativeTitles.length - 4} more`}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </div>
                )}

                <MovieExtraInfo
                  budget={movie.budget}
                  revenue={movie.revenue}
                  ageRating={movie.ageRating}
                  companies={movie.companies}
                  keywords={movie.keywords}
                  countries={movie.countries}
                  languages={movie.languages}
                  homepage={movie.homepage}
                />
              </ResponsiveDetails>
            </div>
          </aside>

          {/* Main Content */}
          <div className="order-4 flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-start-3">
            <AdSlot slot="movie_mid" />
            {directors.length > 0 && (
              <section aria-labelledby="movie-directors-heading" className="order-5 lg:order-none">
                <h2 id="movie-directors-heading" className="text-xl font-semibold mb-3">Directed By</h2>
                <div className="flex flex-wrap gap-4">
                  {directors.map((d) => (
                    <Link
                      href={personPath(d.person.slug)}
                      prefetch={false}
                      key={d.personId}
                      className="flex min-h-11 items-center gap-3 rounded-full border bg-card pl-1 pr-4 py-1 transition-colors hover:bg-muted/50"
                    >
                      {d.person.headshotUrl ? (
                        <Image
                          src={d.person.headshotUrl}
                          alt={`${d.person.name}, director of ${movie.title}`}
                          width={32}
                          height={32}
                          className="rounded-full object-cover w-8 h-8"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
                          <Users className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                        </div>
                      )}
                      <span className="text-sm font-medium">{d.person.name}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {cast.length > 0 && (
              <section aria-labelledby="movie-cast-heading" className="order-6 lg:order-none">
                <div className="mb-3 flex items-end justify-between gap-3">
                  <h2 id="movie-cast-heading" className="text-xl font-semibold">Top Cast</h2>
                  <span className="text-xs text-muted-foreground sm:hidden">Swipe to explore</span>
                </div>
                <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
                  {cast.map((c) => (
                    <Link
                      href={personPath(c.person.slug)}
                      prefetch={false}
                      key={c.personId}
                      className="flex min-h-16 w-[78vw] max-w-[18rem] shrink-0 snap-start items-center gap-3 rounded-xl border bg-card p-2 transition-colors hover:bg-muted/50 sm:w-auto sm:max-w-none"
                    >
                      {c.person.headshotUrl ? (
                        <Image
                          src={c.person.headshotUrl}
                          alt={c.characterName ? `${c.person.name} as ${c.characterName} in ${movie.title}` : `${c.person.name} portrait`}
                          width={48}
                          height={48}
                          className="rounded-md object-cover w-12 h-12"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center">
                          <Users className="w-6 h-6 text-muted-foreground" aria-hidden="true" />
                        </div>
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-bold truncate">{c.person.name}</span>
                        <span className="text-xs text-muted-foreground truncate">
                          {c.characterName}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {otherCrew.length > 0 && (
              <section aria-labelledby="movie-crew-heading" className="order-7 lg:order-none">
                <div className="mb-3 flex items-end justify-between gap-3">
                  <h2 id="movie-crew-heading" className="text-xl font-semibold">Key Crew</h2>
                  <span className="text-xs text-muted-foreground sm:hidden">Swipe to explore</span>
                </div>
                <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
                  {otherCrew.map((c) => (
                    <Link
                      href={personPath(c.person.slug)}
                      prefetch={false}
                      key={c.personId}
                      className="flex min-h-16 w-[78vw] max-w-[18rem] shrink-0 snap-start items-center gap-3 rounded-xl border bg-card p-2 transition-colors hover:bg-muted/50 sm:w-auto sm:max-w-none"
                    >
                      {c.person.headshotUrl ? (
                        <Image
                          src={c.person.headshotUrl}
                          alt={`${c.person.name} (${c.roles.join(', ')})`}
                          width={48}
                          height={48}
                          className="rounded-md object-cover w-12 h-12"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center">
                          <Users className="w-6 h-6 text-muted-foreground" aria-hidden="true" />
                        </div>
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-bold truncate">{c.person.name}</span>
                        <span className="text-xs text-muted-foreground capitalize truncate">
                          {c.roles.join(', ')}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {movie.images && movie.images.length > 0 && (
              <div className="order-8 lg:order-none">
                <MovieGallery images={movie.images as any} movieTitle={movie.title} releaseYear={year} />
              </div>
            )}

            {activeCollections.length > 0 && (
              <section aria-labelledby="movie-franchise-heading" className="order-9 mt-4 lg:order-none">
                <h2 id="movie-franchise-heading" className="text-xl font-semibold mb-3">Franchise Watch Order</h2>
                <div className="flex flex-wrap gap-2">
                  {activeCollections.map((c) => (
                    <Link
                      key={c.collectionId}
                      href={`/collection/${c.collection.slug}`}
                      prefetch={false}
                      className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2 text-sm font-semibold text-primary transition hover:border-primary hover:bg-primary/10"
                    >
                      <span>{cleanFranchiseName(c.collection.title)}: Watch Order</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {resolvedReviews.length > 0 && (
              <div className="order-10 lg:order-none">
                <MovieReviews
                  reviews={resolvedReviews as any[]}
                  movieSlug={movie.slug}
                />
              </div>
            )}

            <div className="order-11 lg:order-none">
              <MovieFaqSection movieTitle={movie.title} faqs={faqs} />
            </div>

            <div className="order-12 lg:order-none">
              <AdSlot slot="movie_bottom" />
            </div>
          </div>
        </div>
      </article>

      {/* Related Movies */}
      {relatedMovies.length > 0 && (
        <section className="border-t bg-muted/30 py-10 sm:py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow mb-2">Similar picks</p>
                <h2 className="text-3xl font-semibold tracking-[-0.04em]">Movies similar to {movie.title}</h2>
              </div>
              {hasMoviesLikeGuide ? (
                <Link
                  href={moviesLikePath(movie.slug)}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary/35 bg-primary/5 px-4 py-2 text-sm font-semibold text-primary transition hover:border-primary hover:bg-primary/10"
                >
                  <span>Compare all movies like {movie.title}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              ) : null}
            </div>
            <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 md:grid-cols-4 lg:grid-cols-5">
              {relatedMovies.map((rm) => (
                <MovieCard
                  key={rm.id}
                  movie={rm}
                  className="w-[43vw] max-w-[10.75rem] shrink-0 snap-start sm:w-auto sm:max-w-none"
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
