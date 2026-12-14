import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.production.local' });

const INDEX_STATEMENTS: Array<{ name: string; sql: string }> = [
  {
    name: 'idx_movies_sitemap_demand_v7',
    sql: `
      CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_movies_sitemap_demand_v7"
      ON "public"."movies" USING btree ("popularity" DESC, "voteCount" DESC, "id" ASC)
      INCLUDE ("updatedAt", "runtimeMinutes", "releaseDate")
      WHERE (
        "status" = 'PUBLISHED'::"MovieStatus"
        AND "deletedAt" IS NULL
        AND "importQualityStatus" = 'READY'::"MovieQualityStatus"
      )
    `,
  },
  {
    name: 'idx_people_sitemap_notable_v7',
    sql: `
      CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_people_sitemap_notable_v7"
      ON "public"."people" USING btree ("popularity" DESC, "id" ASC)
      INCLUDE ("slug", "updatedAt")
      WHERE (
        "headshotUrl" IS NOT NULL
        AND btrim("headshotUrl") <> ''
        AND length(btrim(COALESCE("biography", ''))) >= 160
        AND "popularity" >= 2.0
      )
    `,
  },
  {
    name: 'idx_watch_provider_links_tier1_country_movie',
    sql: `
      CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_watch_provider_links_tier1_country_movie"
      ON "public"."movie_watch_provider_links" USING btree ("providerId", "countryCode", "movieId")
      WHERE ("countryCode" IN ('US','GB','CA','AU','DE','FR','ES','IT','JP','KR','NL','SE','SG','CH','AT','IE','NZ'))
    `,
  },
];

async function main() {
  const connectionString = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL or DIRECT_DATABASE_URL must be configured');
  }

  const pool = new Pool({
    connectionString,
    statement_timeout: 180_000,
    connectionTimeoutMillis: 20_000,
  });

  try {
    for (const item of INDEX_STATEMENTS) {
      const start = Date.now();
      console.log(`[Tier1-SEO-Indexes] Ensuring ${item.name}...`);
      await pool.query(item.sql);
      console.log(`[Tier1-SEO-Indexes] Ready: ${item.name} (${Date.now() - start}ms)`);
    }

    await pool.query('DROP INDEX CONCURRENTLY IF EXISTS "public"."idx_watch_provider_links_provider_country_movie";');
    await pool.query('ANALYZE "public"."movies";');
    await pool.query('ANALYZE "public"."people";');
    await pool.query('ANALYZE "public"."movie_watch_provider_links";');
    console.log('[Tier1-SEO-Indexes] ANALYZE completed on movies, people, movie_watch_provider_links.');

    const check = await pool.query<{ indexname: string; size: string }>(`
      SELECT indexname, pg_size_pretty(pg_relation_size(quote_ident(indexname)::regclass)) AS size
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'idx_movies_sitemap_demand_v7',
          'idx_people_sitemap_notable_v7',
          'idx_watch_provider_links_tier1_country_movie'
        )
      ORDER BY indexname
    `);
    console.table(check.rows);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[Tier1-SEO-Indexes] Failed:', err);
  process.exit(1);
});
