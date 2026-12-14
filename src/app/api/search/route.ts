import { NextRequest } from 'next/server';
import { apiHandler } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { SearchSchema } from '@/lib/api/schemas';
import { MovieService } from '@/lib/services/MovieService';
import { enforceRateLimit, RateLimitTiers, resolveIp } from '@/lib/security/rateLimiter';

export const GET = apiHandler(async (request: NextRequest) => {
  await enforceRateLimit(resolveIp(request), RateLimitTiers.SEARCH, '/api/search');

  const { searchParams } = new URL(request.url);

  // Zod validation parses and typecasts the inputs
  const input = SearchSchema.parse({
    query: searchParams.get('query') || '',
    page: searchParams.get('page') || 1,
  });

  // Read from local database — NOT from TMDB API
  const results = await MovieService.searchMovies({
    search: input.query || undefined,
    skip: (Number(input.page) - 1) * 24,
    take: 24,
  });

  const response = successResponse(results);
  response.headers.set('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
  return response;
});

