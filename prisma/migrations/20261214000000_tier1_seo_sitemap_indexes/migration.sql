-- Wave 1 & Wave 2 Tier-1 SEO indexes:
-- 1. Covering demand-sorted index for Tier-A movie sitemap v7 (popularity DESC, voteCount DESC)
-- 2. Compact partial index for notable stars in people sitemap v7 (popularity >= 2.0)
-- 3. Partial composite provider + Tier-1 country index for territory streaming guides (/streaming/[slug]/in/[country])

CREATE INDEX IF NOT EXISTS "idx_movies_sitemap_demand_v7"
  ON "public"."movies" USING btree ("popularity" DESC, "voteCount" DESC, "id" ASC)
  INCLUDE ("updatedAt", "runtimeMinutes", "releaseDate")
  WHERE (
    "status" = 'PUBLISHED'::"MovieStatus"
    AND "deletedAt" IS NULL
    AND "importQualityStatus" = 'READY'::"MovieQualityStatus"
  );

CREATE INDEX IF NOT EXISTS "idx_people_sitemap_notable_v7"
  ON "public"."people" USING btree ("popularity" DESC, "id" ASC)
  INCLUDE ("slug", "updatedAt")
  WHERE (
    "headshotUrl" IS NOT NULL
    AND btrim("headshotUrl") <> ''
    AND length(btrim(COALESCE("biography", ''))) >= 160
    AND "popularity" >= 2.0
  );

CREATE INDEX IF NOT EXISTS "idx_watch_provider_links_tier1_country_movie"
  ON "public"."movie_watch_provider_links" USING btree ("providerId", "countryCode", "movieId")
  WHERE ("countryCode" IN ('US','GB','CA','AU','DE','FR','ES','IT','JP','KR','NL','SE','SG','CH','AT','IE','NZ'));

DROP INDEX IF EXISTS "public"."idx_watch_provider_links_provider_country_movie";
