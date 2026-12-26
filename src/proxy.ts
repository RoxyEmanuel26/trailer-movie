import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { siteConfig } from '@/lib/site-config';
import { MovieRepository } from '@/lib/repositories/MovieRepository';
import { PersonRepository } from '@/lib/repositories/PersonRepository';
import { moviePath, personPath } from '@/lib/public-routes';
import { hasValidOriginToken, ORIGIN_GATE_HEADER } from '@/lib/security/origin-gate';
import { isValidNextRouterStateTreeHeader } from '@/lib/security/router-state';
import { buildRuntimeCspHeader } from '@/lib/security/csp';

const legacyIdPattern = /^c[a-z0-9]{20,}$/i;
const paginatedPublicPath =
  /^\/(?:movies(?:\/(?:under-90-minutes|under-2-hours|over-150-minutes|pg-13|r-rated|family-friendly))?|upcoming(?:\/\d{4})?|search|collections|genre\/[^/]+(?:\/\d{4})?|origin\/[^/]+(?:\/[^/]+)?|streaming\/[^/]+(?:\/(?:in\/[^/]+|new|top-rated|[^/]+))?|studio\/[^/]+|theme\/[^/]+|decade\/[^/]+|year\/[^/]+|popular\/[^/]+|collection\/[^/]+|tag\/[^/]+|box-office\/\d{4}|best-movies\/\d{4}|trailers(?:\/upcoming)?|directors)$/;

const nonPaginatedPublicPath = /^\/(?:in-theaters|upcoming\/\d{4}\/[a-z]+)$/;

const lowercaseCanonicalPrefix =
  /^\/(?:studio|theme|streaming|genre|origin|decade|popular|upcoming|box-office|best-movies|trailers)\//;

const VALID_SORT_VALUES = new Set(['popular', 'newest', 'top-rated', 'title', 'order']);
const VALID_WINDOW_VALUES = new Set(['day', 'week']);
const VALID_REGION_VALUES = new Set(['all', 'us', 'eu', 'asia']);

function getDefaultSortForPath(pathname: string): string | null {
  if (pathname === '/movies' || pathname.startsWith('/genre/') || pathname.startsWith('/year/')) {
    return 'newest';
  }
  if (pathname.startsWith('/collection/')) {
    return 'order';
  }
  if (pathname.startsWith('/streaming/') || pathname.startsWith('/decade/')) {
    return 'popular';
  }
  return null;
}

function invalidPaginationResponse(
  message = 'The page number must be a positive whole number. Return to the MovieFlix catalog and choose an available page.',
) {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Page Not Found | MovieFlix</title><style>body{margin:0;background:#0d0e0c;color:#f8f4ec;font:16px/1.6 system-ui,sans-serif}main{min-height:100dvh;display:grid;place-content:center;text-align:center;padding:24px}p{max-width:480px;color:#aaa79f}a{display:inline-block;margin-top:16px;padding:12px 18px;border-radius:12px;background:#e65335;color:white;text-decoration:none;font-weight:700}</style></head><body><main><h1>Page Not Found</h1><p>${message}</p><a href="/movies">Browse movies</a></main></body></html>`,
    {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (process.env.NODE_ENV === 'production' && !hasValidOriginToken(request.headers, process.env.ORIGIN_GATE_SECRET)) {
    return new NextResponse(null, {
      status: 403,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    });
  }

  const routerStateHeader = request.headers.get('next-router-state-tree');
  if (routerStateHeader !== null && !isValidNextRouterStateTreeHeader(routerStateHeader)) {
    if (request.headers.has('rsc')) {
      return new NextResponse('Invalid router state header', {
        status: 400,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    }
  }
  const rawRequestId = request.headers.get('x-request-id') || '';
  const requestId = /^[a-zA-Z0-9._-]{8,64}$/.test(rawRequestId) ? rawRequestId : crypto.randomUUID();
  const requestHost = (request.headers.get('host') || '').split(':')[0].toLowerCase();
  const canonicalHost = new URL(siteConfig.url).hostname.toLowerCase();
  const redirectBase = process.env.NODE_ENV === 'production' ? siteConfig.url : request.url;

  // Single-pass canonicalizer: combine apex->www, lowercase taxonomy paths, /watch->/movie,
  // legacy CUID->slug, ?page=1 stripping, and default sort/window/region stripping into ONE 308 hop.
  let targetPathname = pathname;
  const targetParams = new URLSearchParams(request.nextUrl.searchParams.toString());
  let needsRedirect =
    process.env.NODE_ENV === 'production' &&
    requestHost === 'movieflix.site' &&
    canonicalHost === 'www.movieflix.site';

  if (lowercaseCanonicalPrefix.test(targetPathname.toLowerCase())) {
    const lowered = targetPathname.toLowerCase();
    if (lowered !== targetPathname) {
      targetPathname = lowered;
      needsRedirect = true;
    }
  }

  // Reject garbage/invalid query parameters before any origin/DB work
  if (targetParams.has('page')) {
    const page = targetParams.get('page') || '';
    if (nonPaginatedPublicPath.test(targetPathname)) {
      return invalidPaginationResponse('This calendar or chart view does not use pagination.');
    }
    if (paginatedPublicPath.test(targetPathname)) {
      if (!/^[1-9]\d*$/.test(page)) {
        return invalidPaginationResponse();
      }
      if (page === '1' && targetPathname !== '/search') {
        targetParams.delete('page');
        needsRedirect = true;
      }
    }
  }

  if (targetParams.has('sort') && !targetPathname.startsWith('/api/') && !targetPathname.startsWith('/admin')) {
    const rawSort = (targetParams.get('sort') || '').trim().toLowerCase();
    if (!VALID_SORT_VALUES.has(rawSort)) {
      return invalidPaginationResponse('Invalid sort parameter.');
    }
    const defaultSort = getDefaultSortForPath(targetPathname);
    if (defaultSort && rawSort === defaultSort) {
      targetParams.delete('sort');
      needsRedirect = true;
    } else if (rawSort !== targetParams.get('sort')) {
      targetParams.set('sort', rawSort);
      needsRedirect = true;
    }
  }

  if (targetParams.has('window') && targetPathname === '/popular/trending') {
    const rawWindow = (targetParams.get('window') || '').trim().toLowerCase();
    if (!VALID_WINDOW_VALUES.has(rawWindow)) {
      return invalidPaginationResponse('Invalid trending window parameter.');
    }
    if (rawWindow === 'day') {
      targetParams.delete('window');
      needsRedirect = true;
    } else if (rawWindow !== targetParams.get('window')) {
      targetParams.set('window', rawWindow);
      needsRedirect = true;
    }
  }

  if (targetParams.has('region') && targetPathname === '/upcoming') {
    const rawRegion = (targetParams.get('region') || '').trim().toLowerCase();
    if (!VALID_REGION_VALUES.has(rawRegion)) {
      return invalidPaginationResponse('Invalid upcoming region parameter.');
    }
    if (rawRegion === 'all') {
      targetParams.delete('region');
      needsRedirect = true;
    } else if (rawRegion !== targetParams.get('region')) {
      targetParams.set('region', rawRegion);
      needsRedirect = true;
    }
  }

  if (targetPathname.startsWith('/embed/watch/')) {
    const rawSlugPart = targetPathname.slice('/embed/watch/'.length).replace(/\/$/, '');
    if (rawSlugPart && !rawSlugPart.includes('/')) {
      let decodedSlugPart = rawSlugPart;
      try {
        decodedSlugPart = decodeURIComponent(rawSlugPart);
      } catch {
        // Keep raw segment if malformed percent-encoding
      }
      if (decodedSlugPart !== '.' && decodedSlugPart !== '..' && !decodedSlugPart.includes('/')) {
        let targetSlug = decodedSlugPart;
        if (legacyIdPattern.test(decodedSlugPart)) {
          try {
            const canonicalSlug = await MovieRepository.resolveCanonicalSlug(decodedSlugPart);
            if (canonicalSlug) targetSlug = canonicalSlug;
          } catch {
            // Fall back to direct slug migration if DB is momentarily unavailable
          }
        }
        targetPathname = `/embed/movie/${encodeURIComponent(targetSlug)}`;
        needsRedirect = true;
      }
    }
  }

  if (targetPathname.startsWith('/watch/')) {
    const rawWatchParam = targetPathname.slice('/watch/'.length).replace(/\/$/, '');
    if (rawWatchParam && !rawWatchParam.includes('/')) {
      let decodedWatchParam = rawWatchParam;
      try {
        decodedWatchParam = decodeURIComponent(rawWatchParam);
      } catch {
        // Keep raw segment if malformed percent-encoding
      }
      if (decodedWatchParam !== '.' && decodedWatchParam !== '..' && !decodedWatchParam.includes('/')) {
        let nextMoviePath = moviePath(decodedWatchParam);
        if (legacyIdPattern.test(decodedWatchParam)) {
          try {
            const canonicalSlug = await MovieRepository.resolveCanonicalSlug(decodedWatchParam);
            if (canonicalSlug) nextMoviePath = moviePath(canonicalSlug);
          } catch {
            // Fall back to direct slug migration if DB is momentarily unavailable
          }
        }
        targetPathname = nextMoviePath;
        needsRedirect = true;
      }
    }
  }

  const movieParam = targetPathname.startsWith('/movie/') ? targetPathname.slice('/movie/'.length) : '';
  if (/^-\d+$/.test(movieParam)) {
    targetPathname = moviePath(movieParam);
    needsRedirect = true;
  } else if (legacyIdPattern.test(movieParam)) {
    try {
      const canonicalSlug = await MovieRepository.resolveCanonicalSlug(movieParam);
      if (canonicalSlug) {
        const resolved = moviePath(canonicalSlug);
        if (resolved !== targetPathname) {
          targetPathname = resolved;
          needsRedirect = true;
        }
      }
    } catch {
      // Fall through to page handler if DB is momentarily unavailable
    }
  }

  const personParam = targetPathname.startsWith('/person/') ? targetPathname.slice('/person/'.length) : '';
  if (legacyIdPattern.test(personParam)) {
    try {
      const canonicalSlug = await PersonRepository.resolveCanonicalSlug(personParam);
      if (canonicalSlug) {
        const resolved = personPath(canonicalSlug);
        if (resolved !== targetPathname) {
          targetPathname = resolved;
          needsRedirect = true;
        }
      }
    } catch {
      // Fall through to page handler if DB is momentarily unavailable
    }
  }

  if (needsRedirect) {
    const canonical = new URL(redirectBase);
    canonical.pathname = `/${targetPathname.replace(/^\/+/, '')}`;
    const qs = targetParams.toString();
    canonical.search = qs ? `?${qs}` : '';
    const redirectResponse = NextResponse.redirect(canonical, 308);
    redirectResponse.headers.set('Cache-Control', 'no-store');
    return redirectResponse;
  }

  // Only protect admin routes for now.
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin')) {
    const isCronBearerRoute =
      pathname === '/api/admin/cron/process-imports' &&
      Boolean(request.headers.get('authorization')?.trim());

    if (!isCronBearerRoute) {
      const sessionCookie =
        request.cookies.get('trailer-movie.session_token')?.value ||
        request.cookies.get('__Secure-trailer-movie.session_token')?.value ||
        request.cookies.get('better-auth.session_token')?.value;

      if (!sessionCookie) {
        if (pathname.startsWith('/api/admin')) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return NextResponse.redirect(new URL('/login', redirectBase));
      }
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(ORIGIN_GATE_HEADER);
  if (routerStateHeader !== null && !isValidNextRouterStateTreeHeader(routerStateHeader)) {
    requestHeaders.delete('next-router-state-tree');
  }
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('x-movieflix-release', process.env.APP_RELEASE_SHA || 'development');
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('X-Request-Id', requestId);
  response.headers.set('X-MovieFlix-Release', process.env.APP_RELEASE_SHA || 'development');

  // Dynamic runtime CSP (honors live ADS_ENABLED / NEXT_PUBLIC_AD_CSP_ORIGINS without rebuilds)
  if (!pathname.startsWith('/_next/') && !pathname.startsWith('/api/')) {
    response.headers.set('Content-Security-Policy', buildRuntimeCspHeader(pathname));
  }

  const nonIndexableRoute =
    pathname.startsWith('/api/') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/embed/') ||
    pathname === '/login' ||
    pathname === '/search' ||
    pathname === '/monitoring' ||
    pathname === '/person-not-found';

  const hasNonCanonicalPublicParam =
    (request.nextUrl.searchParams.has('page') && request.nextUrl.searchParams.get('page') !== '1') ||
    request.nextUrl.searchParams.has('sort') ||
    request.nextUrl.searchParams.has('window') ||
    request.nextUrl.searchParams.has('region') ||
    request.nextUrl.searchParams.has('room') ||
    request.nextUrl.searchParams.has('ids');

  if (!siteConfig.indexingEnabled || requestHost !== canonicalHost || nonIndexableRoute) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  } else if (pathname.startsWith('/tag/') || pathname === '/watchlist' || hasNonCanonicalPublicParam) {
    response.headers.set('X-Robots-Tag', 'noindex, follow');
  }
  return response;
}

export const config = {
  // The origin is publicly reachable; protect assets and API routes too.
  matcher: '/:path*',
};
