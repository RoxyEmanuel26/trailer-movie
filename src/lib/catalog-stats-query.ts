import { Prisma } from '@prisma/client';
import { extractSearchTerms, type CatalogFilters } from './repositories/MovieRepository';
import {
  TIER1_STREAMING_TERRITORY_CODES,
  TIER1_TERRITORY_MV_PROVIDER_TMDB_IDS,
} from './tier1-geo';

const TIER1_STREAMING_TERRITORY_CODE_SET = new Set<string>(TIER1_STREAMING_TERRITORY_CODES);

/**
 * Literal public predicate + MATERIALIZED UNION/DISTINCT CTEs + compact PUBLISHED-only
 * streaming Materialized Views (`public_provider_movies`, `public_provider_territory_movies`)
 * let PostgreSQL use covering partial indexes (`movies_public_id_catalog_idx`,
 * `movie_countries_country_movie_idx`, `movie_languages_language_movie_idx`)
 * without scanning 5.73M raw provider rows or re-evaluating `eligible` 3 times.
 */
export function catalogStatsQuery(filters: CatalogFilters) {
  const ctes: Prisma.Sql[] = [];
  const joins: Prisma.Sql[] = [];
  const conditions = [Prisma.sql`m."status" = 'PUBLISHED' AND m."deletedAt" IS NULL`];

  if (filters.excludeId) conditions.push(Prisma.sql`m."id" <> ${filters.excludeId}`);

  if (filters.providerTmdbIds?.length) {
    const normalizedCountry = filters.providerCountryCode?.trim().toUpperCase();
    const isSingleProvider = filters.providerTmdbIds.length === 1;
    if (
      normalizedCountry &&
      TIER1_STREAMING_TERRITORY_CODE_SET.has(normalizedCountry) &&
      filters.providerTmdbIds.every((id) => TIER1_TERRITORY_MV_PROVIDER_TMDB_IDS.has(id))
    ) {
      const distinctKw = isSingleProvider ? Prisma.empty : Prisma.sql`DISTINCT `;
      ctes.push(Prisma.sql`
        provider_ids AS MATERIALIZED (
          SELECT ${distinctKw}pptm."movieId"
          FROM "public_provider_territory_movies" pptm
          WHERE pptm."providerTmdbId" IN (${Prisma.join(filters.providerTmdbIds)})
            AND pptm."countryCode" = ${normalizedCountry}
        )
      `);
    } else if (!normalizedCountry) {
      const distinctKw = isSingleProvider ? Prisma.empty : Prisma.sql`DISTINCT `;
      ctes.push(Prisma.sql`
        provider_ids AS MATERIALIZED (
          SELECT ${distinctKw}ppm."movieId"
          FROM "public_provider_movies" ppm
          WHERE ppm."providerTmdbId" IN (${Prisma.join(filters.providerTmdbIds)})
        )
      `);
    } else {
      ctes.push(Prisma.sql`
        provider_ids AS MATERIALIZED (
          SELECT DISTINCT mwpl."movieId"
          FROM "watch_providers" wp
          JOIN "movie_watch_provider_links" mwpl ON mwpl."providerId" = wp."id"
          WHERE wp."tmdbId" IN (${Prisma.join(filters.providerTmdbIds)})
            AND mwpl."countryCode" = ${normalizedCountry}
        )
      `);
    }
    joins.push(Prisma.sql`JOIN provider_ids p_ref ON p_ref."movieId" = m."id"`);
  }

  const originParts: Prisma.Sql[] = [];
  const singleCountryOnly =
    filters.countryCodes?.length === 1 && !filters.languageCodes?.length;
  const singleLanguageOnly =
    filters.languageCodes?.length === 1 && !filters.countryCodes?.length;
  if (filters.countryCodes?.length) {
    originParts.push(Prisma.sql`
      SELECT mc."movieId"
      FROM "countries" c
      JOIN "movie_countries" mc ON mc."countryId" = c."id"
      WHERE c."isoCode" IN (${Prisma.join(filters.countryCodes)})
    `);
  }
  if (filters.languageCodes?.length) {
    originParts.push(Prisma.sql`
      SELECT ml."movieId"
      FROM "languages" l
      JOIN "movie_languages" ml ON ml."languageId" = l."id"
      WHERE l."isoCode" IN (${Prisma.join(filters.languageCodes)})
    `);
  }
  if (originParts.length === 1) {
    // Single country or single language PK (movieId, countryId/languageId) already guarantees uniqueness.
    // Multiple codes still require DISTINCT so co-productions never duplicate rows.
    if (singleCountryOnly || singleLanguageOnly) {
      ctes.push(Prisma.sql`
        origin_ids AS MATERIALIZED (
          ${originParts[0]}
        )
      `);
    } else {
      ctes.push(Prisma.sql`
        origin_ids AS MATERIALIZED (
          SELECT DISTINCT sub."movieId"
          FROM (${originParts[0]}) sub
        )
      `);
    }
    joins.push(Prisma.sql`JOIN origin_ids o_ref ON o_ref."movieId" = m."id"`);
  } else if (originParts.length > 1) {
    ctes.push(Prisma.sql`
      origin_ids AS MATERIALIZED (
        ${Prisma.join(originParts, ' UNION ')}
      )
    `);
    joins.push(Prisma.sql`JOIN origin_ids o_ref ON o_ref."movieId" = m."id"`);
  }

  if (filters.genreIds?.length) {
    const distinctKw = filters.genreIds.length === 1 ? Prisma.empty : Prisma.sql`DISTINCT `;
    ctes.push(Prisma.sql`
      genre_ids AS MATERIALIZED (
        SELECT ${distinctKw}mg."movieId"
        FROM "movie_genres" mg
        WHERE mg."genreId" IN (${Prisma.join(filters.genreIds)})
      )
    `);
    joins.push(Prisma.sql`JOIN genre_ids g_ref ON g_ref."movieId" = m."id"`);
  } else if (filters.genreSlug) {
    // Single unique genre slug + PK (movieId, genreId) guarantees unique movieIds without HashAggregate DISTINCT.
    ctes.push(Prisma.sql`
      genre_ids AS MATERIALIZED (
        SELECT mg."movieId"
        FROM "genres" g
        JOIN "movie_genres" mg ON mg."genreId" = g."id"
        WHERE g."slug" = ${filters.genreSlug}
      )
    `);
    joins.push(Prisma.sql`JOIN genre_ids g_ref ON g_ref."movieId" = m."id"`);
  }

  if (filters.collectionSlug) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "collection_movies" cm JOIN "collections" c ON c."id" = cm."collectionId" WHERE cm."movieId" = m."id" AND c."slug" = ${filters.collectionSlug})`,
    );
  }
  if (filters.tagSlug) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "movie_tags" mt JOIN "tags" t ON t."id" = mt."tagId" WHERE mt."movieId" = m."id" AND t."slug" = ${filters.tagSlug})`,
    );
  }
  if (filters.companyTmdbIds?.length) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "movie_companies" mc JOIN "production_companies" pc ON pc."id" = mc."companyId" WHERE mc."movieId" = m."id" AND pc."tmdbId" IN (${Prisma.join(filters.companyTmdbIds)}))`,
    );
  }
  if (filters.keywordTmdbIds?.length) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "movie_keywords" mk JOIN "keywords" k ON k."id" = mk."keywordId" WHERE mk."movieId" = m."id" AND k."tmdbId" IN (${Prisma.join(filters.keywordTmdbIds)}))`,
    );
  }
  if (filters.releaseYear) {
    conditions.push(
      Prisma.sql`m."releaseDate" >= ${new Date(Date.UTC(filters.releaseYear, 0, 1))} AND m."releaseDate" < ${new Date(Date.UTC(filters.releaseYear + 1, 0, 1))}`,
    );
  }
  if (filters.releaseYearFrom !== undefined) {
    conditions.push(Prisma.sql`m."releaseDate" >= ${new Date(Date.UTC(filters.releaseYearFrom, 0, 1))}`);
  }
  if (filters.releaseYearTo !== undefined) {
    conditions.push(Prisma.sql`m."releaseDate" < ${new Date(Date.UTC(filters.releaseYearTo + 1, 0, 1))}`);
  }
  if (filters.releaseDateGte) {
    conditions.push(Prisma.sql`m."releaseDate" >= ${filters.releaseDateGte}`);
  }
  if (filters.releaseDateLt) {
    conditions.push(Prisma.sql`m."releaseDate" < ${filters.releaseDateLt}`);
  }
  if (filters.upcomingOnly) {
    conditions.push(Prisma.sql`m."releaseDate" IS NOT NULL AND m."releaseDate" > (NOW() AT TIME ZONE 'UTC')`);
  } else if (filters.latestReleasesOnly) {
    conditions.push(Prisma.sql`m."releaseDate" IS NOT NULL AND m."releaseDate" <= (NOW() AT TIME ZONE 'UTC')`);
  } else if (filters.releaseDateLte) {
    conditions.push(Prisma.sql`m."releaseDate" IS NOT NULL AND m."releaseDate" <= ${filters.releaseDateLte}`);
  }
  if (filters.minimumVotes) {
    conditions.push(Prisma.sql`m."voteAverage" IS NOT NULL AND m."voteCount" >= ${filters.minimumVotes}`);
  }
  if (filters.minRuntimeMinutes !== undefined) {
    conditions.push(Prisma.sql`m."runtimeMinutes" IS NOT NULL AND m."runtimeMinutes" >= ${filters.minRuntimeMinutes}`);
  }
  if (filters.maxRuntimeMinutes !== undefined) {
    conditions.push(Prisma.sql`m."runtimeMinutes" IS NOT NULL AND m."runtimeMinutes" <= ${filters.maxRuntimeMinutes}`);
  }
  if (filters.mpaaRatings?.length) {
    conditions.push(Prisma.sql`m."mpaaRating" IN (${Prisma.join(filters.mpaaRatings)})`);
  }
  if (filters.minRevenue !== undefined) {
    conditions.push(Prisma.sql`m."revenue" IS NOT NULL AND m."revenue" >= ${BigInt(Math.floor(filters.minRevenue))}`);
  }

  const terms = filters.search ? extractSearchTerms(filters.search) : [];
  if (terms.length) {
    for (const term of terms) {
      const escaped = term.replace(/[\\%_]/g, '\\$&');
      if (term.length < 3) {
        const prefixPattern = `${escaped}%`;
        const wordPattern = `% ${escaped}%`;
        conditions.push(
          Prisma.sql`(m."title" ILIKE ${prefixPattern} OR m."title" ILIKE ${wordPattern} OR m."originalTitle" ILIKE ${prefixPattern} OR m."originalTitle" ILIKE ${wordPattern})`,
        );
      } else {
        const containsPattern = `%${escaped}%`;
        conditions.push(
          Prisma.sql`(m."title" ILIKE ${containsPattern} OR m."originalTitle" ILIKE ${containsPattern})`,
        );
      }
    }
  }

  const eligibleCte = Prisma.sql`
    eligible AS MATERIALIZED (
      SELECT m."id", m."releaseDate", m."popularity", m."voteAverage"
      FROM "movies" m
      ${joins.length ? Prisma.join(joins, ' ') : Prisma.empty}
      WHERE ${Prisma.join(conditions, ' AND ')}
    )
  `;

  const allCtes = [
    ...ctes,
    eligibleCte,
    Prisma.sql`
      genre_counts AS (
        SELECT g."name", COUNT(*)::int AS "count"
        FROM eligible e
        JOIN "movie_genres" mg ON mg."movieId" = e."id"
        JOIN "genres" g ON g."id" = mg."genreId"
        GROUP BY g."id", g."name"
        ORDER BY COUNT(*) DESC, g."name" ASC
        LIMIT 3
      )
    `,
    Prisma.sql`
      top_movies AS (
        SELECT m."title", m."slug", m."voteAverage"
        FROM (
          SELECT e."id", e."popularity", e."voteAverage"
          FROM eligible e
          ORDER BY e."popularity" DESC NULLS LAST, e."voteAverage" DESC NULLS LAST, e."id" ASC
          LIMIT 3
        ) top_ids
        JOIN "movies" m ON m."id" = top_ids."id"
        ORDER BY top_ids."popularity" DESC NULLS LAST, top_ids."voteAverage" DESC NULLS LAST, top_ids."id" ASC
      )
    `,
  ];

  return Prisma.sql`
    WITH ${Prisma.join(allCtes, ', ')}
    SELECT COUNT(*)::int AS "total",
      EXTRACT(YEAR FROM MIN(e."releaseDate"))::int AS "earliestYear",
      EXTRACT(YEAR FROM MAX(e."releaseDate"))::int AS "latestYear",
      COALESCE((SELECT jsonb_agg(row_to_json(g)) FROM genre_counts g), '[]'::jsonb) AS "dominantGenres",
      COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM top_movies t), '[]'::jsonb) AS "highlights"
    FROM eligible e
  `;
}
