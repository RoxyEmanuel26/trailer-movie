-- Forensic 57014 Statement Timeout Remediation:
-- 1. Two ultra-compact PUBLISHED-only Materialized Views eliminating 80.5% DRAFT bloat & accessType duplication
--    on the 5.73M-row (2.3 GB) movie_watch_provider_links table, with zero-lock CONCURRENTLY refresh via SECURITY DEFINER.
-- 2. Three compact partial covering indexes on movies (~10 MB total) fixing 14.3s /movies/pg-13,
--    10.8s /popular/highest-grossing, 15.1s getHubVisualDataPool, 9.0s /origin/us?sort=title,
--    6.5s /streaming/...?sort=rating, and 5.4s StatsReportService.decadeRows.
-- 3. Multi-column extended statistics on movie_watch_provider_links ("providerId", "countryCode").
-- 4. Drop ~110 MB of unused (0-scan) and strictly redundant single-column indexes to relieve 128 MB shared_buffers.

SET LOCAL work_mem = '64MB';
SET LOCAL maintenance_work_mem = '128MB';
SET LOCAL jit = off;

-- 1. Published-only Materialized Views for streaming discovery & territory guides
CREATE MATERIALIZED VIEW IF NOT EXISTS "public"."public_provider_movies" AS
SELECT DISTINCT wp."tmdbId" AS "providerTmdbId", mwpl."movieId"
FROM "public"."movie_watch_provider_links" mwpl
JOIN "public"."watch_providers" wp ON wp."id" = mwpl."providerId"
JOIN "public"."movies" m ON m."id" = mwpl."movieId"
WHERE m."status" = 'PUBLISHED'::"MovieStatus"
  AND m."deletedAt" IS NULL
  AND wp."tmdbId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "idx_pub_provider_movies_pk"
  ON "public"."public_provider_movies" USING btree ("providerTmdbId", "movieId");

CREATE MATERIALIZED VIEW IF NOT EXISTS "public"."public_provider_territory_movies" AS
SELECT DISTINCT wp."tmdbId" AS "providerTmdbId", mwpl."countryCode", mwpl."movieId"
FROM "public"."movie_watch_provider_links" mwpl
JOIN "public"."watch_providers" wp ON wp."id" = mwpl."providerId"
JOIN "public"."movies" m ON m."id" = mwpl."movieId"
WHERE m."status" = 'PUBLISHED'::"MovieStatus"
  AND m."deletedAt" IS NULL
  AND wp."tmdbId" IS NOT NULL
  AND mwpl."countryCode" IN (
    'US','CA','AU','NZ','GB','IE','DE','FR','ES','IT','NL','SE','CH','AT','JP','KR','SG'
  );

CREATE UNIQUE INDEX IF NOT EXISTS "idx_pub_provider_territory_movies_pk"
  ON "public"."public_provider_territory_movies" USING btree ("providerTmdbId", "countryCode", "movieId");

-- Zero-lock CONCURRENTLY refresh wrapper callable by least-privilege movieflix_app
CREATE OR REPLACE FUNCTION "public"."refresh_public_provider_views"()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY "public"."public_provider_movies";
  REFRESH MATERIALIZED VIEW CONCURRENTLY "public"."public_provider_territory_movies";
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'movieflix_app') THEN
    GRANT SELECT ON "public"."public_provider_movies", "public"."public_provider_territory_movies" TO "movieflix_app";
    GRANT EXECUTE ON FUNCTION "public"."refresh_public_provider_views"() TO "movieflix_app";
  END IF;
END
$$;

-- 2. Compact partial covering indexes on movies (~10 MB total for ~81k PUBLISHED rows)
CREATE INDEX IF NOT EXISTS "movies_public_id_catalog_idx"
  ON "public"."movies" USING btree ("id")
  INCLUDE ("releaseDate", "popularity", "voteAverage", "voteCount", "createdAt", "runtimeMinutes", "revenue", "title")
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL);

CREATE INDEX IF NOT EXISTS "movies_public_revenue_desc_idx"
  ON "public"."movies" USING btree ("revenue" DESC, "popularity" DESC, "id" ASC)
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL AND "revenue" IS NOT NULL AND "revenue" >= 1);

CREATE INDEX IF NOT EXISTS "movies_public_mpaa_popularity_idx"
  ON "public"."movies" USING btree ("mpaaRating", "popularity" DESC, "releaseDate" DESC, "id" ASC)
  INCLUDE ("voteAverage", "voteCount", "createdAt", "title")
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL AND "mpaaRating" IS NOT NULL);

-- 3. Multi-column extended statistics to eliminate 14x planner underestimates on (providerId, countryCode)
CREATE STATISTICS IF NOT EXISTS "stats_mwpl_provider_country"
  ON "providerId", "countryCode" FROM "public"."movie_watch_provider_links";

-- 4. Drop ~110 MB of unused (0-scan) and strictly redundant single-column indexes
DROP INDEX IF EXISTS "public"."movies_public_id_stats_idx";
DROP INDEX IF EXISTS "public"."movies_status_deletedAt_importQualityStatus_popularity_idx";
DROP INDEX IF EXISTS "public"."movies_status_releaseDate_idx";
DROP INDEX IF EXISTS "public"."movies_originalTitle_gin_idx";
DROP INDEX IF EXISTS "public"."movie_keywords_keywordId_idx";
DROP INDEX IF EXISTS "public"."movie_companies_companyId_idx";
DROP INDEX IF EXISTS "public"."movie_genres_genreId_idx";
DROP INDEX IF EXISTS "public"."movie_languages_languageId_idx";
DROP INDEX IF EXISTS "public"."movie_countries_countryId_idx";
