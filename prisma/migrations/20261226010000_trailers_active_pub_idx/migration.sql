-- Optional compact partial index (~2 MB) accelerating `/trailers` and `/trailers/upcoming`
-- sorted by official trailer publication date without touching full table heap.
CREATE INDEX IF NOT EXISTS "trailers_active_yt_pub_idx"
  ON "public"."trailers" USING btree ("publishedDate" DESC NULLS LAST, "movieId")
  WHERE (
    "status" = 'ACTIVE'::"TrailerStatus"
    AND "sourceType" = 'YOUTUBE'::"TrailerSource"
  );
