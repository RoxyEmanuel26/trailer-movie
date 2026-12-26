-- Scope public_provider_territory_movies strictly to the 12 Tier-1 multi-country streaming
-- platforms (28 TMDB provider IDs) x 17 Tier-1 markets so the MV stays compact (~40 MB vs 126 MB),
-- fits inside 128 MB shared_buffers, and refreshes CONCURRENTLY in < 60s with zero read locks.

SET LOCAL work_mem = '64MB';
SET LOCAL maintenance_work_mem = '128MB';
SET LOCAL jit = off;

DROP MATERIALIZED VIEW IF EXISTS "public"."public_provider_territory_movies";

CREATE MATERIALIZED VIEW "public"."public_provider_territory_movies" AS
SELECT DISTINCT wp."tmdbId" AS "providerTmdbId", mwpl."countryCode", mwpl."movieId"
FROM "public"."movie_watch_provider_links" mwpl
JOIN "public"."watch_providers" wp ON wp."id" = mwpl."providerId"
JOIN "public"."movies" m ON m."id" = mwpl."movieId"
WHERE m."status" = 'PUBLISHED'::"MovieStatus"
  AND m."deletedAt" IS NULL
  AND wp."tmdbId" IN (
    8, 175, 1796,
    9, 10, 119, 613, 2100,
    337, 122,
    350, 2,
    1899, 425,
    531, 1770, 2303, 2304, 2616,
    15, 283, 73, 300, 11,
    130, 29, 30, 39, 591
  )
  AND mwpl."countryCode" IN (
    'US','CA','AU','NZ','GB','IE','DE','FR','ES','IT','NL','SE','CH','AT','JP','KR','SG'
  );

CREATE UNIQUE INDEX "idx_pub_provider_territory_movies_pk"
  ON "public"."public_provider_territory_movies" USING btree ("providerTmdbId", "countryCode", "movieId");

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'movieflix_app') THEN
    GRANT SELECT ON "public"."public_provider_territory_movies" TO "movieflix_app";
  END IF;
END
$$;
