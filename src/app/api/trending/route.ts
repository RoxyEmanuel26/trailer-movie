import { NextRequest, NextResponse } from 'next/server';
import { MovieService } from '@/lib/services/MovieService';
import { enforceRateLimit, resolveIp } from '@/lib/security/rateLimiter';
import { AppError } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    await enforceRateLimit(resolveIp(request), 120, '/api/trending');

    const rawLimit = Number(request.nextUrl.searchParams.get('limit') || '8');
    const limit = Number.isSafeInteger(rawLimit) ? Math.max(1, Math.min(20, rawLimit)) : 8;
    const rawWindow = (request.nextUrl.searchParams.get('window') || 'day').toLowerCase();
    const window: 'day' | 'week' | 'theaters' =
      rawWindow === 'week' ? 'week' : rawWindow === 'theaters' ? 'theaters' : 'day';

    const live = await MovieService.getLiveTrendingCatalog(window, limit);

    return NextResponse.json(
      {
        data: live.movies.map((movie) => ({
          id: movie.id,
          title: movie.title,
          slug: movie.slug,
          posterUrl: movie.posterUrl,
          releaseDate: movie.releaseDate ? movie.releaseDate.toISOString() : null,
          voteAverage: movie.voteAverage,
          trendingRank: movie.trendingRank,
        })),
        fetchedAt: live.fetchedAt,
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600',
          'CDN-Cache-Control': 'public, max-age=900, stale-while-revalidate=3600',
        },
      },
    );
  } catch (error) {
    if (error instanceof AppError) {
      const headers = (error as AppError & { headers?: Record<string, string> }).headers;
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode, headers: { 'Cache-Control': 'no-store', ...headers } },
      );
    }
    return NextResponse.json(
      { error: 'Failed to load trending movies' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
