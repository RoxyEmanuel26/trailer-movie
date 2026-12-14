-- Optimize public /search sort indexes and covering runtime stats index,
-- and remove redundant/0-scan indexes to reduce write amplification and keep
-- hot indexes resident inside 128 MB shared_buffers.

CREATE INDEX IF NOT EXISTS "movies_public_vote_avg_desc_idx"
  ON "public"."movies" USING btree ("voteAverage" DESC NULLS LAST, "voteCount" DESC NULLS LAST, "id" ASC)
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL);

CREATE INDEX IF NOT EXISTS "movies_public_title_asc_idx"
  ON "public"."movies" USING btree ("title" ASC, "id" ASC)
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL);

CREATE INDEX IF NOT EXISTS "movies_public_runtime_stats_idx"
  ON "public"."movies" USING btree ("runtimeMinutes")
  INCLUDE ("id", "releaseDate", "popularity", "voteAverage")
  WHERE ("status" = 'PUBLISHED'::"MovieStatus" AND "deletedAt" IS NULL AND "runtimeMinutes" IS NOT NULL);

DROP INDEX IF EXISTS "public"."movies_public_runtime_idx";
DROP INDEX IF EXISTS "public"."movie_people_personId_idx";
DROP INDEX IF EXISTS "public"."people_name_trgm_idx";
DROP INDEX IF EXISTS "public"."movies_public_fts_idx";
