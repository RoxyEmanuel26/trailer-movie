import { getAllowedAdCspOrigins, isAdsEnabled } from '../ad-config';

function getSentryConnectOrigin(env: Record<string, string | undefined>): string {
  try {
    return env.NEXT_PUBLIC_SENTRY_DSN ? new URL(env.NEXT_PUBLIC_SENTRY_DSN).origin : '';
  } catch {
    return '';
  }
}

/**
 * Computes runtime Content-Security-Policy headers from live process.env so
 * toggling `ADS_ENABLED=true` or `NEXT_PUBLIC_AD_CSP_ORIGINS` takes effect
 * immediately on container restart without requiring a fresh `next build`.
 */
export function buildRuntimeCspHeader(
  pathname: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const sentryOrigin = getSentryConnectOrigin(env);
  const sentryPart = sentryOrigin ? ` ${sentryOrigin}` : '';

  const strictCsp = `default-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.youtube.com https://s.ytimg.com https://static.cloudflareinsights.com; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://image.tmdb.org https://i.ytimg.com; font-src 'self' data:; connect-src 'self' https://cloudflareinsights.com${sentryPart}`;

  if (pathname.startsWith('/embed/') || pathname === '/embed') {
    return `${strictCsp}; frame-ancestors *`;
  }

  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/login')
  ) {
    return `${strictCsp}; frame-ancestors 'none'`;
  }

  const adsActive = isAdsEnabled(env);
  if (!adsActive) {
    return `${strictCsp}; frame-ancestors 'none'`;
  }

  const extraAdOrigins = getAllowedAdCspOrigins(env).join(' ');
  const adOriginSuffix = extraAdOrigins ? ` ${extraAdOrigins}` : '';
  const publicCsp = `default-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:${adOriginSuffix}; frame-src 'self' https:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https:; img-src 'self' blob: data: https:; font-src 'self' data: https:; connect-src 'self' https:${sentryPart}${adOriginSuffix}`;
  return `${publicCsp}; frame-ancestors 'none'`;
}
