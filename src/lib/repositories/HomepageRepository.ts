import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { DbClient } from './base.types';
import { AnalyticsRepository } from './AnalyticsRepository';
import { chooseDailyHero, rankTrendingCandidates } from '../homepage-ranking';
import { runBoundedQueries } from '../bounded-queries';
import { buildTmdbTrendingRankMap, getTmdbTrendingRankMap, getTmdbTrendingSnapshot } from '../tmdb/trending';

const homepageMovieInclude = {
  genres: { include: { genre: true } },
  trailers: {
    where: { sourceType: 'YOUTUBE' as const, status: 'ACTIVE' as const },
    select: { id: true, sourceId: true },
    take: 1,
  },
} satisfies Prisma.MovieInclude;

// The ranking pools do not need the full Movie row (large text and JSON fields).
const homepageMovieSelect = {
  id: true,
  tmdbId: true,
  title: true,
  slug: true,
  posterUrl: true,
  backdropUrl: true,
  synopsis: true,
  releaseDate: true,
  runtimeMinutes: true,
  voteAverage: true,
  voteCount: true,
  popularity: true,
  status: true,
  deletedAt: true,
  importQualityStatus: true,
  youtubeTrailerId: true,
  ...homepageMovieInclude,
} satisfies Prisma.MovieSelect;

const publicHomepageMovieWhere: Prisma.MovieWhereInput = {
  status: 'PUBLISHED',
  deletedAt: null,
  importQualityStatus: 'READY',
  posterUrl: { not: null },
};

const qualityRecentFeatureFilter: Prisma.MovieWhereInput = {
  AND: [
    { OR: [{ runtimeMinutes: null }, { runtimeMinutes: { gte: 50 } }] },
    { OR: [{ voteCount: { gte: 5 } }, { popularity: { gte: 8 } }] },
  ],
};

const SYSTEM_SECTION_KEYS = {
  trending: 'trending',
  latest: 'latest-releases',
  horror: 'latest-horror',
  drama: 'latest-drama',
  comedy: 'latest-comedy',
} as const;

function isEffectiveHomepageMovie(movie: any) {
  return movie?.status === 'PUBLISHED'
    && movie.deletedAt === null
    && movie.importQualityStatus === 'READY'
    && Boolean(movie.posterUrl)
    && Boolean(movie.youtubeTrailerId || movie.trailers?.length);
}

function takeUniqueMovies<T extends { id: string }>(movies: T[], seen: Set<string>, take = 6) {
  const result: T[] = [];
  for (const movie of movies) {
    if (seen.has(movie.id)) continue;
    seen.add(movie.id);
    result.push(movie);
    if (result.length === take) break;
  }
  return result;
}

export class HomepageRepository {
  // ---------------------------------------------------------------------------
  // Homepage Sections
  // ---------------------------------------------------------------------------

  static async listSections(db: DbClient = prisma) {
    return db.homepageSection.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        collection: {
          select: { id: true, title: true, slug: true },
        },
        genre: {
          select: { id: true, name: true, slug: true },
        },
      },
    });
  }

  static async ensureSystemSections(db: DbClient = prisma) {
    const genres = await db.genre.findMany({
      where: { slug: { in: ['horror', 'drama', 'comedy'] } },
      select: { id: true, slug: true },
    });
    const genreIds = new Map(genres.map((genre) => [genre.slug, genre.id]));
    const defaults = [
      { systemKey: SYSTEM_SECTION_KEYS.trending, title: 'Trending now', type: 'AUTO_TRENDING' as const, sortOrder: 10 },
      { systemKey: SYSTEM_SECTION_KEYS.latest, title: 'Latest releases', type: 'AUTO_RECENT' as const, sortOrder: 20 },
      { systemKey: SYSTEM_SECTION_KEYS.horror, title: 'Latest in Horror', type: 'GENRE_BASED' as const, sortOrder: 30, genreId: genreIds.get('horror') },
      { systemKey: SYSTEM_SECTION_KEYS.drama, title: 'Latest in Drama', type: 'GENRE_BASED' as const, sortOrder: 40, genreId: genreIds.get('drama') },
      { systemKey: SYSTEM_SECTION_KEYS.comedy, title: 'Latest in Comedy', type: 'GENRE_BASED' as const, sortOrder: 50, genreId: genreIds.get('comedy') },
    ];

    await Promise.all(defaults.map((section) => db.homepageSection.upsert({
      where: { systemKey: section.systemKey },
      update: {},
      create: section,
    })));

    await Promise.all(
      defaults
        .filter((section) => section.type === 'GENRE_BASED' && Boolean(section.genreId))
        .map((section) =>
          db.homepageSection.updateMany({
            where: { systemKey: section.systemKey, type: 'GENRE_BASED', genreId: null },
            data: { genreId: section.genreId },
          }),
        ),
    );
  }

  static async getSection(id: string, db: DbClient = prisma) {
    return db.homepageSection.findUnique({
      where: { id },
      include: {
        collection: {
          select: { id: true, title: true, slug: true },
        },
        genre: {
          select: { id: true, name: true, slug: true },
        },
      },
    });
  }

  static async createSection(data: Prisma.HomepageSectionUncheckedCreateInput, db: DbClient = prisma) {
    return db.homepageSection.create({ data });
  }

  static async updateSection(id: string, data: Prisma.HomepageSectionUncheckedUpdateInput, db: DbClient = prisma) {
    return db.homepageSection.update({
      where: { id },
      data,
    });
  }

  static async deleteSection(id: string, db: DbClient = prisma) {
    return db.homepageSection.delete({ where: { id } });
  }

  static async updateSectionOrder(updates: { id: string; sortOrder: number }[], db: DbClient = prisma) {
    const ops = updates.map((update) =>
      db.homepageSection.update({
        where: { id: update.id },
        data: { sortOrder: update.sortOrder },
      })
    );
    if (db === prisma) {
      return prisma.$transaction(ops);
    }
    return Promise.all(ops);
  }

  // ---------------------------------------------------------------------------
  // Featured Items
  // ---------------------------------------------------------------------------

  static async listFeaturedItems(db: DbClient = prisma) {
    return db.featuredItem.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        movie: {
          select: {
            id: true,
            title: true,
            slug: true,
            backdropUrl: true,
            posterUrl: true,
            releaseDate: true,
            status: true,
            deletedAt: true,
            importQualityStatus: true,
            youtubeTrailerId: true,
            synopsis: true,
            voteAverage: true,
            trailers: {
              where: { sourceType: 'YOUTUBE', status: 'ACTIVE' },
              select: { id: true, sourceId: true },
              take: 1,
            },
            genres: {
              include: { genre: true }
            }
          },
        },
      },
    });
  }

  static async getPublicDiscoveryData(db: DbClient = prisma) {
    const movieWhere = { status: 'PUBLISHED' as const, deletedAt: null };

    const [hero, totalMovies, trailersAvailable, genres] = await runBoundedQueries(
      [
        () =>
          db.movie.findFirst({
            where: {
              ...movieWhere,
              backdropUrl: { not: null },
              youtubeTrailerId: { not: null },
            },
            orderBy: [{ popularity: 'desc' }, { voteCount: 'desc' }],
            select: homepageMovieSelect,
          }),
        () => db.movie.count({ where: movieWhere }),
        () => db.movie.count({ where: { ...movieWhere, youtubeTrailerId: { not: null } } }),
        () =>
          db.genre.findMany({
            orderBy: { movies: { _count: 'desc' } },
            take: 12,
            include: {
              _count: {
                select: {
                  movies: { where: { movie: movieWhere } },
                },
              },
            },
          }),
      ] as const,
      2,
    );

    return { hero, totalMovies, trailersAvailable, genres };
  }

  static async getSmartHomepageData(db: DbClient = prisma) {
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 6);
    sevenDaysAgo.setUTCHours(0, 0, 0, 0);
    const releasedWhere: Prisma.MovieWhereInput = {
      AND: [publicHomepageMovieWhere, { releaseDate: { not: null, lte: now } }],
    };
    const recentQualityCutoff = new Date(now.getTime() - 90 * 86_400_000);
    const genreQualityCutoff = new Date(now.getTime() - 180 * 86_400_000);

    const [popularCandidates, qualityLatestCandidates, configuredSections, featuredItems, signals, systemGenres, browseGenres, tmdbTrendingSnapshot] = await runBoundedQueries([
      () => db.movie.findMany({
        where: releasedWhere,
        orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
        take: 240,
        select: homepageMovieSelect,
      }),
      () => db.movie.findMany({
        where: {
          AND: [
            publicHomepageMovieWhere,
            { releaseDate: { gte: recentQualityCutoff, lte: now } },
            qualityRecentFeatureFilter,
          ],
        },
        orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
        take: 60,
        select: homepageMovieSelect,
      }),
      () => this.listSections(db),
      () => this.listFeaturedItems(db),
      () => AnalyticsRepository.getHomepageEngagementSignals(sevenDaysAgo, db),
      () => db.genre.findMany({
        where: { slug: { in: ['horror', 'drama', 'comedy'] } },
        select: { id: true, name: true, slug: true },
      }),
      () => db.genre.findMany({
        select: { id: true, name: true, slug: true },
        orderBy: { name: 'asc' },
      }),
      () => getTmdbTrendingSnapshot().catch(() => null),
    ] as const, 2);

    const tmdbTrendingMap = buildTmdbTrendingRankMap(tmdbTrendingSnapshot);
    let latestCandidates = qualityLatestCandidates;
    if (latestCandidates.filter(isEffectiveHomepageMovie).length < 12) {
      const fallbackLatest = await db.movie.findMany({
        where: releasedWhere,
        orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
        take: 60,
        select: homepageMovieSelect,
      });
      const seenLatest = new Set(latestCandidates.map((m) => m.id));
      latestCandidates = [...latestCandidates, ...fallbackLatest.filter((m) => !seenLatest.has(m.id))];
    }

    const trendingTmdbIds = [...tmdbTrendingMap.keys()];
    const activeSignalIds = [...signals.keys()];
    const [tmdbTrendingCandidates, activeCandidates] = await runBoundedQueries([
      () =>
        trendingTmdbIds.length
          ? db.movie.findMany({
              where: { AND: [releasedWhere, { tmdbId: { in: trendingTmdbIds } }] },
              select: homepageMovieSelect,
            })
          : Promise.resolve([]),
      () =>
        activeSignalIds.length
          ? db.movie.findMany({
              where: { AND: [releasedWhere, { id: { in: activeSignalIds } }] },
              select: homepageMovieSelect,
            })
          : Promise.resolve([]),
    ] as const, 2);
    // Check the effective trailer after fetching a small indexed candidate pool.
    // The relation OR here forced expensive scans of the entire movie catalog.
    const eligibleLatestCandidates = latestCandidates.filter(isEffectiveHomepageMovie);
    const candidateMap = new Map([...tmdbTrendingCandidates, ...popularCandidates, ...activeCandidates]
      .filter(isEffectiveHomepageMovie)
      .map((movie) => [movie.id, movie]));
    const ranked = rankTrendingCandidates(
      [...candidateMap.values()].map((movie) => ({
        ...movie,
        tmdbTrendingRank: typeof movie.tmdbId === 'number' ? (tmdbTrendingMap.get(movie.tmdbId) ?? null) : null,
        views: signals.get(movie.id)?.views || 0,
        trailerPlays: signals.get(movie.id)?.trailerPlays || 0,
      })),
      now,
    );

    const configuredHero = featuredItems.find((item) =>
      item.isActive
      && isEffectiveHomepageMovie(item.movie)
      && (!item.startDate || item.startDate <= now)
      && (!item.endDate || item.endDate >= now),
    );
    const automaticHero = chooseDailyHero(ranked.filter((movie) => Boolean(movie.backdropUrl)), now);
    const hero = configuredHero?.movie || automaticHero || ranked[0] || eligibleLatestCandidates[0] || null;

    const genresBySlug = new Map(systemGenres.map((genre) => [genre.slug, genre]));
    const genrePools = new Map<string, typeof latestCandidates>();
    await runBoundedQueries(
      ['horror', 'drama', 'comedy'].map((slug) => async () => {
        const genre = genresBySlug.get(slug);
        if (!genre) return;
        const qualityMovies = await db.movie.findMany({
          where: {
            AND: [
              publicHomepageMovieWhere,
              { releaseDate: { gte: genreQualityCutoff, lte: now } },
              qualityRecentFeatureFilter,
              { genres: { some: { genreId: genre.id } } },
            ],
          },
          orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
          take: 48,
          select: homepageMovieSelect,
        });
        let eligible = qualityMovies.filter(isEffectiveHomepageMovie);
        if (eligible.length < 10) {
          const fallbackMovies = await db.movie.findMany({
            where: { AND: [releasedWhere, { genres: { some: { genreId: genre.id } } }] },
            orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
            take: 48,
            select: homepageMovieSelect,
          });
          const seenIds = new Set(eligible.map((m) => m.id));
          eligible = [...eligible, ...fallbackMovies.filter((m) => !seenIds.has(m.id) && isEffectiveHomepageMovie(m))];
        }
        genrePools.set(slug, eligible);
      }), 2,
    );

    const defaults = [
      { key: SYSTEM_SECTION_KEYS.trending, title: 'Trending now', type: 'AUTO_TRENDING' as const, sortOrder: 10, source: ranked, viewAllLink: '/popular/trending' },
      { key: SYSTEM_SECTION_KEYS.latest, title: 'Latest releases', type: 'AUTO_RECENT' as const, sortOrder: 20, source: eligibleLatestCandidates, viewAllLink: '/popular/latest-releases' },
      { key: SYSTEM_SECTION_KEYS.horror, title: 'Latest in Horror', type: 'GENRE_BASED' as const, sortOrder: 30, source: genrePools.get('horror') || [], genre: genresBySlug.get('horror'), viewAllLink: '/genre/horror' },
      { key: SYSTEM_SECTION_KEYS.drama, title: 'Latest in Drama', type: 'GENRE_BASED' as const, sortOrder: 40, source: genrePools.get('drama') || [], genre: genresBySlug.get('drama'), viewAllLink: '/genre/drama' },
      { key: SYSTEM_SECTION_KEYS.comedy, title: 'Latest in Comedy', type: 'GENRE_BASED' as const, sortOrder: 50, source: genrePools.get('comedy') || [], genre: genresBySlug.get('comedy'), viewAllLink: '/genre/comedy' },
    ];
    const consumedSectionIds = new Set<string>();
    const resolveOverride = (definition: (typeof defaults)[number]) => {
      const match = configuredSections.find((section) => {
        if (section.systemKey === definition.key) return true;
        if (section.systemKey) return false;
        if (definition.key === SYSTEM_SECTION_KEYS.trending) return section.type === 'AUTO_TRENDING';
        if (definition.key === SYSTEM_SECTION_KEYS.latest) return section.type === 'AUTO_RECENT';
        return section.type === 'GENRE_BASED' && section.genre?.slug === definition.genre?.slug;
      });
      if (match) consumedSectionIds.add(match.id);
      return match;
    };

    const preparedDefinitions = defaults
      .map((definition) => ({ definition, override: resolveOverride(definition) }))
      .filter(({ override }) => override?.isActive !== false)
      .map(({ definition, override }) => {
        const defaultGenreId = 'genre' in definition ? definition.genre?.id || null : null;
        const overrideChangedQuery = Boolean(
          override &&
          (override.type !== definition.type ||
            (override.type === 'GENRE_BASED' && override.genreId && override.genreId !== defaultGenreId))
        );
        return {
          ...definition,
          id: override?.id || `system-${definition.key}`,
          title: override?.title || definition.title,
          type: override?.type || definition.type,
          sortOrder: override?.sortOrder ?? definition.sortOrder,
          collectionId: override?.collectionId || null,
          genreId: override?.genreId || defaultGenreId,
          genre: override?.genre || ('genre' in definition ? definition.genre : null) || null,
          collection: override?.collection || null,
          source: overrideChangedQuery ? null : definition.source,
        };
      });

    const customDefinitions = configuredSections
      .filter((section) => section.isActive && !consumedSectionIds.has(section.id))
      .map((section) => ({
        ...section,
        key: section.systemKey || `custom-${section.id}`,
        source: null,
        viewAllLink: '',
      }));
    const definitions = [...preparedDefinitions, ...customDefinitions].sort((left, right) => left.sortOrder - right.sortOrder);
    const seen = new Set<string>(hero ? [hero.id] : []);
    const sections = [];

    for (const definition of definitions) {
      const { source: _unusedSource, ...sectionMeta } = definition;
      if (definition.type === 'AD_SLOT') {
        sections.push({ ...sectionMeta, movies: [], viewAllLink: '' });
        continue;
      }
      let source = definition.source;
      let viewAllLink = definition.viewAllLink;
      if (!source) {
        const custom = await this.getSectionData(definition, db, 36);
        source = custom.movies.filter(isEffectiveHomepageMovie);
        viewAllLink = custom.viewAllLink;
      }
      const movies = takeUniqueMovies(source, seen, 6);
      if (movies.length) sections.push({ ...sectionMeta, movies, viewAllLink });
    }

    const genres = browseGenres;
    const trendingSectionMovies = sections.find((section) => section.key === SYSTEM_SECTION_KEYS.trending)?.movies || [];
    // Include #1 hero in JSON-LD `ItemList#trending` while keeping visual rows deduplicated
    const trendingForSchema = ranked.length > 0 ? ranked.slice(0, 10) : trendingSectionMovies;

    return {
      hero,
      heroHeadline: configuredHero?.customHeadline || hero?.title || null,
      heroBackdrop: configuredHero?.customBackdropUrl || hero?.backdropUrl || null,
      heroTrendingRank: hero && 'tmdbId' in hero && typeof hero.tmdbId === 'number'
        ? (tmdbTrendingMap.get(hero.tmdbId) ?? null)
        : null,
      trendingUpdatedAt: tmdbTrendingSnapshot?.fetchedAt ?? null,
      sections,
      genres,
      trending: trendingForSchema,
    };
  }

  static async getFeaturedItem(id: string, db: DbClient = prisma) {
    return db.featuredItem.findUnique({
      where: { id },
      include: {
        movie: {
          select: {
            id: true,
            title: true,
            backdropUrl: true,
          },
        },
      },
    });
  }

  static async createFeaturedItem(data: Prisma.FeaturedItemUncheckedCreateInput, db: DbClient = prisma) {
    return db.featuredItem.create({ data });
  }

  static async updateFeaturedItem(id: string, data: Prisma.FeaturedItemUncheckedUpdateInput, db: DbClient = prisma) {
    return db.featuredItem.update({
      where: { id },
      data,
    });
  }

  static async deleteFeaturedItem(id: string, db: DbClient = prisma) {
    return db.featuredItem.delete({ where: { id } });
  }

  static async updateFeaturedItemOrder(updates: { id: string; sortOrder: number }[], db: DbClient = prisma) {
    const ops = updates.map((update) =>
      db.featuredItem.update({
        where: { id: update.id },
        data: { sortOrder: update.sortOrder },
      })
    );
    if (db === prisma) {
      return prisma.$transaction(ops);
    }
    return Promise.all(ops);
  }

  // ---------------------------------------------------------------------------
  // UI Data Retrieval
  // ---------------------------------------------------------------------------

  static async getSectionData(section: any, db: DbClient = prisma, take = 6) {
    let movies: any[] = [];
    let viewAllLink = '';
    const now = new Date();

    switch (section.type) {
      case 'AUTO_RECENT': {
        const recentCutoff = new Date(now.getTime() - 90 * 86_400_000);
        const recentQuality = await db.movie.findMany({
          where: {
            AND: [
              publicHomepageMovieWhere,
              { releaseDate: { gte: recentCutoff, lte: now } },
              qualityRecentFeatureFilter,
            ],
          },
          orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
          take,
          select: homepageMovieSelect,
        });
        if (recentQuality.length >= take) {
          movies = recentQuality;
        } else {
          const fallback = await db.movie.findMany({
            where: {
              AND: [publicHomepageMovieWhere, { releaseDate: { not: null, lte: now } }],
            },
            orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
            take,
            select: homepageMovieSelect,
          });
          const seenIds = new Set(recentQuality.map((m) => m.id));
          movies = [...recentQuality, ...fallback.filter((m) => !seenIds.has(m.id))].slice(0, take);
        }
        viewAllLink = '/popular/latest-releases';
        break;
      }

      case 'AUTO_UPCOMING': {
        const upcoming = await db.movie.findMany({
          where: {
            AND: [publicHomepageMovieWhere, { releaseDate: { gt: now } }],
          },
          orderBy: { releaseDate: 'asc' },
          take,
          select: homepageMovieSelect,
        });
        movies = upcoming;
        viewAllLink = '/upcoming';
        break;
      }

      case 'AUTO_TRENDING': {
        const tmdbTrendingMap = await getTmdbTrendingRankMap().catch(() => new Map<number, number>());
        const trendingTmdbIds = [...tmdbTrendingMap.keys()];
        const [tmdbMatches, popularFallback] = await runBoundedQueries([
          () =>
            trendingTmdbIds.length
              ? db.movie.findMany({
                  where: {
                    AND: [publicHomepageMovieWhere, { releaseDate: { not: null, lte: now } }, { tmdbId: { in: trendingTmdbIds } }],
                  },
                  select: homepageMovieSelect,
                })
              : Promise.resolve([]),
          () =>
            db.movie.findMany({
              where: {
                AND: [publicHomepageMovieWhere, { releaseDate: { not: null, lte: now } }],
              },
              orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }, { id: 'asc' }],
              take: Math.max(take, 24),
              select: homepageMovieSelect,
            }),
        ] as const, 2);
        const merged = new Map(
          [...tmdbMatches, ...popularFallback].map((movie) => [movie.id, movie]),
        );
        movies = rankTrendingCandidates(
          [...merged.values()].map((movie) => ({
            ...movie,
            tmdbTrendingRank: typeof movie.tmdbId === 'number' ? (tmdbTrendingMap.get(movie.tmdbId) ?? null) : null,
            views: 0,
            trailerPlays: 0,
          })),
          now,
        ).slice(0, take);
        viewAllLink = '/popular/trending';
        break;
      }

      case 'MANUAL_COLLECTION': {
        if (section.collectionId) {
          const collection = await db.collection.findFirst({
            where: { id: section.collectionId, isActive: true },
            select: {
              id: true,
              slug: true,
              movies: {
                where: { movie: publicHomepageMovieWhere },
                select: { movie: { select: homepageMovieSelect } },
                orderBy: { sortOrder: 'asc' },
                take,
              },
            },
          });
          if (collection) {
            movies = collection.movies.map((cm) => cm.movie);
            viewAllLink = collection.slug?.trim() ? `/collection/${collection.slug.trim()}` : '';
          }
        }
        break;
      }

      case 'GENRE_BASED': {
        if (section.genreId) {
          const [genreRecord, genreMovies] = await Promise.all([
            section.genre?.slug
              ? Promise.resolve(section.genre)
              : db.genre.findUnique({ where: { id: section.genreId }, select: { slug: true } }),
            db.movie.findMany({
              where: {
                AND: [
                  publicHomepageMovieWhere,
                  { releaseDate: { not: null, lte: now } },
                  { genres: { some: { genreId: section.genreId } } },
                ],
              },
              orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
              take,
              select: homepageMovieSelect,
            }),
          ]);
          movies = genreMovies;
          viewAllLink = genreRecord?.slug?.trim() ? `/genre/${genreRecord.slug.trim()}` : '';
        }
        break;
      }
    }

    return { movies, viewAllLink };
  }
}
