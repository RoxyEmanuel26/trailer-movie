-- Lower per-session work_mem / maintenance_work_mem inside the SECURITY DEFINER
-- Materialized View refresh helpers from 64MB/128MB down to 24MB/48MB so
-- constrained RAM PostgreSQL containers never trip the Linux OOM killer (signal 9)
-- during concurrent daily refreshes.

CREATE OR REPLACE FUNCTION "public"."refresh_public_provider_movies"()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET work_mem = '24MB'
SET maintenance_work_mem = '48MB'
SET jit = off
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY "public"."public_provider_movies";
END;
$$;

CREATE OR REPLACE FUNCTION "public"."refresh_public_provider_territory_movies"()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET work_mem = '24MB'
SET maintenance_work_mem = '48MB'
SET jit = off
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY "public"."public_provider_territory_movies";
END;
$$;

CREATE OR REPLACE FUNCTION "public"."refresh_public_provider_views"()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET work_mem = '24MB'
SET maintenance_work_mem = '48MB'
SET jit = off
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY "public"."public_provider_movies";
  REFRESH MATERIALIZED VIEW CONCURRENTLY "public"."public_provider_territory_movies";
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'movieflix_app') THEN
    GRANT EXECUTE ON FUNCTION "public"."refresh_public_provider_movies"() TO "movieflix_app";
    GRANT EXECUTE ON FUNCTION "public"."refresh_public_provider_territory_movies"() TO "movieflix_app";
    GRANT EXECUTE ON FUNCTION "public"."refresh_public_provider_views"() TO "movieflix_app";
  END IF;
END
$$;
