import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({
  path: process.platform === 'linux' ? ['.env.production.local', '.env'] : ['.env', '.env.production.local'],
  quiet: true,
});

function resolveDirectUrl(): string {
  const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || '';
  if (!raw) {
    throw new Error('DIRECT_DATABASE_URL or DATABASE_URL must be configured');
  }
  try {
    const url = new URL(raw);
    if (
      process.platform === 'linux' &&
      (url.hostname === 'nano-1.nurahost.com' || url.hostname === 'nano-1.nura.host')
    ) {
      url.hostname = process.env.INTERNAL_DB_HOST || '461b710f-642a-4ea8-af0a-668edcfa5d6a.pterodactyl_nw';
      return url.toString();
    }
  } catch {
    // Keep raw connection string
  }
  return raw;
}

const TABLES_TO_VACUUM_ANALYZE = [
  'public.movies',
  'public.watch_providers',
  'public.movie_watch_provider_links',
  'public.movie_genres',
  'public.movie_countries',
  'public.movie_languages',
  'public.movie_companies',
  'public.movie_keywords',
  'public.movie_recommendations',
  'public.movie_people',
  'public.public_provider_movies',
  'public.public_provider_territory_movies',
] as const;

async function main() {
  const client = new Client({
    connectionString: resolveDirectUrl(),
    statement_timeout: 0,
  });

  await client.connect();
  console.log('[db-vacuum-analyze] Connected via owner/direct connection.');

  for (const relation of TABLES_TO_VACUUM_ANALYZE) {
    const started = Date.now();
    try {
      await client.query(`VACUUM (ANALYZE) ${relation}`);
      console.log(`[db-vacuum-analyze] OK ${relation} (${Date.now() - started}ms)`);
    } catch (err) {
      console.warn(
        `[db-vacuum-analyze] Skipped ${relation}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  const sizes = await client.query(`
    SELECT
      c.relname AS name,
      c.relkind AS kind,
      c.reltuples::bigint AS est_rows,
      pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('public_provider_movies', 'public_provider_territory_movies', 'movies', 'movie_watch_provider_links')
    ORDER BY pg_total_relation_size(c.oid) DESC
  `);
  console.log('\n[db-vacuum-analyze] Post-maintenance relation sizes:');
  for (const r of sizes.rows) {
    console.log(`  ${String(r.name).padEnd(36)} kind=${r.kind} rows=${String(r.est_rows).padEnd(10)} total=${r.total_size}`);
  }

  const dbSize = await client.query(`SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size`);
  console.log(`[db-vacuum-analyze] Total database size: ${dbSize.rows[0]?.db_size}`);

  await client.end();
}

main().catch((err) => {
  console.error('[db-vacuum-analyze] Fatal error:', err);
  process.exit(1);
});
