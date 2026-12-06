-- Codify covering and partial catalog/sitemap/analytics indexes created to
-- prevent 57014 statement timeouts and temp-disk spills on 128 MB shared_buffers.

CREATE INDEX IF NOT EXISTS "movies_public_id_stats_idx"
  ON "public"."movies" USING btree ("id")
  INCLUDE ("releaseDate", "popularity", "voteAverage", "voteCount")
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL);

CREATE INDEX IF NOT EXISTS "movies_public_runtime_idx"
  ON "public"."movies" USING btree ("runtimeMinutes")
  INCLUDE ("id", "releaseDate", "popularity")
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL AND "runtimeMinutes" IS NOT NULL);

CREATE INDEX IF NOT EXISTS "movies_public_ready_updated_idx"
  ON "public"."movies" USING btree ("updatedAt" DESC)
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL AND "importQualityStatus" = 'READY'::"MovieQualityStatus");

CREATE INDEX IF NOT EXISTS "idx_movies_sitemap_chrono_updated"
  ON "public"."movies" USING btree ("createdAt" ASC, "id" ASC)
  INCLUDE ("updatedAt")
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL AND "importQualityStatus" = 'READY'::"MovieQualityStatus");

CREATE INDEX IF NOT EXISTS "movie_companies_company_movie_idx"
  ON "public"."movie_companies" USING btree ("companyId", "movieId");

CREATE INDEX IF NOT EXISTS "movie_keywords_keyword_movie_idx"
  ON "public"."movie_keywords" USING btree ("keywordId", "movieId");

CREATE INDEX IF NOT EXISTS "movie_people_person_movie_idx"
  ON "public"."movie_people" USING btree ("personId", "movieId");

CREATE INDEX IF NOT EXISTS "analytics_events_created_at_idx"
  ON "public"."analytics_events" USING btree ("createdAt");
