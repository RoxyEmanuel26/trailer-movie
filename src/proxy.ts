import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { siteConfig } from '@/lib/site-config';
import { MovieRepository } from '@/lib/repositories/MovieRepository';
import { PersonRepository } from '@/lib/repositories/PersonRepository';
import { moviePath, personPath } from '@/lib/public-routes';
import { hasValidOriginToken, ORIGIN_GATE_HEADER } from '@/lib/security/origin-gate';
import { isValidNextRouterStateTreeHeader } from '@/lib/security/router-state';

const legacyIdPattern = /^c[a-z0-9]{20,}$/i;
const paginatedPublicPath =
  /^\/(?:movies(?:\/(?:under-90-minutes|under-2-hours|over-150-minutes|pg-13|r-rated|family-friendly))?|in-theaters|upcoming(?:\/\d{4}(?:\/[a-z]+)?)?|search|collections|genre\/[^/]+(?:\/\d{4})?|origin\/[^/]+(?:\/[^/]+)?|streaming\/[^/]+(?:\/(?:in\/[^/]+|[^/]+))?|studio\/[^/]+|theme\/[^/]+|decade\/[^/]+|year\/[^/]+|popular\/[^/]+|collection\/[^/]+|tag\/[^/]+)$/;

function invalidPaginationResponse() {
  return new NextResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Page Not Found | MovieFlix</title><style>body{margin:0;background:#0d0e0c;color:#f8f4ec;font:16px/1.6 system-ui,sans-serif}main{min-height:100dvh;display:grid;place-content:center;text-align:center;padding:24px}p{max-width:480px;color:#aaa79f}a{display:inline-block;margin-top:16px;padding:12px 18px;border-radius:12px;background:#e65335;color:white;text-decoration:none;font-weight:700}</style></head><body><main><h1>Page Not Found</h1><p>The page number must be a positive whole number. Return to the MovieFlix catalog and choose an available page.</p><a href="/movies">Browse movies</a></main></body></html>',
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

  if (process.env.NODE_ENV === 'production' && requestHost === 'movieflix.site' && canonicalHost === 'www.movieflix.site') {
    const canonical = new URL(siteConfig.url);
    canonical.pathname = `/${pathname.replace(/^\/+/, '')}`;
    canonical.search = request.nextUrl.search;
    const redirectResponse = NextResponse.redirect(canonical, 308);
    redirectResponse.headers.set('Cache-Control', 'no-store');
    return redirectResponse;
  }

  if (request.nextUrl.searchParams.has('page')) {
    const page = request.nextUrl.searchParams.get('page') || '';
    if (paginatedPublicPath.test(pathname)) {
      if (!/^[1-9]\d*$/.test(page)) {
        return invalidPaginationResponse();
      }
      if (page === '1' && pathname !== '/search') {
        const cleanUrl = new URL(`${pathname}${request.nextUrl.search}`, redirectBase);
        cleanUrl.searchParams.delete('page');
        return NextResponse.redirect(cleanUrl, 308);
      }
    }
  }

  if (pathname.startsWith('/embed/watch/')) {
    const rawSlugPart = pathname.slice('/embed/watch/'.length).replace(/\/$/, '');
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
        return NextResponse.redirect(
          new URL(`/embed/movie/${encodeURIComponent(targetSlug)}`, redirectBase),
          308,
        );
      }
    }
  }

  if (pathname.startsWith('/watch/')) {
    const rawWatchParam = pathname.slice('/watch/'.length).replace(/\/$/, '');
    if (rawWatchParam && !rawWatchParam.includes('/')) {
      let decodedWatchParam = rawWatchParam;
      try {
        decodedWatchParam = decodeURIComponent(rawWatchParam);
      } catch {
        // Keep raw segment if malformed percent-encoding
      }
      if (decodedWatchParam !== '.' && decodedWatchParam !== '..' && !decodedWatchParam.includes('/')) {
        let targetPath = moviePath(decodedWatchParam);
        if (legacyIdPattern.test(decodedWatchParam)) {
          try {
            const canonicalSlug = await MovieRepository.resolveCanonicalSlug(decodedWatchParam);
            if (canonicalSlug) targetPath = moviePath(canonicalSlug);
          } catch {
            // Fall back to direct slug migration if DB is momentarily unavailable
          }
        }
        return NextResponse.redirect(new URL(targetPath, redirectBase), 308);
      }
    }
  }

  const movieParam = pathname.startsWith('/movie/') ? pathname.slice('/movie/'.length) : '';
  if (/^-\d+$/.test(movieParam)) {
    return NextResponse.redirect(new URL(moviePath(movieParam), redirectBase), 308);
  }
  if (legacyIdPattern.test(movieParam)) {
    try {
      const canonicalSlug = await MovieRepository.resolveCanonicalSlug(movieParam);
      if (canonicalSlug) {
        const targetPath = moviePath(canonicalSlug);
        if (targetPath !== pathname) {
          return NextResponse.redirect(new URL(targetPath, redirectBase), 308);
        }
      }
    } catch {
      // Fall through to page handler if DB is momentarily unavailable
    }
  }

  const personParam = pathname.startsWith('/person/') ? pathname.slice('/person/'.length) : '';
  if (legacyIdPattern.test(personParam)) {
    try {
      const canonicalSlug = await PersonRepository.resolveCanonicalSlug(personParam);
      if (canonicalSlug) {
        const targetPath = personPath(canonicalSlug);
        if (targetPath !== pathname) {
          return NextResponse.redirect(new URL(targetPath, redirectBase), 308);
        }
      }
    } catch {
      // Fall through to page handler if DB is momentarily unavailable
    }
  }

  // Only protect admin routes for now.
  // Note: This is a "soft" redirect check for UX. It does not cryptographically verify 
  // the session token at the edge (due to database/crypto limitations in Edge runtime). 
  // Cryptographic and DB validation is enforced securely inside `requireAdmin()` on API 
  // routes and Server Components (like AdminLayout).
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
        // If it's an API request, return 401
        if (pathname.startsWith('/api/admin')) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        // Redirect to login for UI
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
  const nonIndexableRoute =
    pathname.startsWith('/api/') ||
    pathname.startsWith('/admin') ||
    pathname === '/login' ||
    pathname === '/search' ||
    pathname === '/monitoring' ||
    pathname === '/person-not-found';
  if (!siteConfig.indexingEnabled || requestHost !== canonicalHost || nonIndexableRoute) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  } else if (pathname.startsWith('/tag/') || pathname === '/watchlist') {
    response.headers.set('X-Robots-Tag', 'noindex, follow');
  }
  return response;
}

export const config = {
  // The origin is publicly reachable; protect assets and API routes too.
  matcher: '/:path*',
};
