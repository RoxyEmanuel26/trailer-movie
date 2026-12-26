import { NextResponse } from 'next/server';
import { StatsReportService } from '@/lib/services/StatsReportService';
import { absoluteUrl, siteConfig } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const report = await StatsReportService.getGlobalCinemaStatsReport();
    if (!report || report.totalCatalogMovies <= 0) {
      return NextResponse.json(
        { error: 'Dataset snapshot temporarily unavailable' },
        {
          status: 503,
          headers: {
            'Cache-Control': 'no-store',
            'CDN-Cache-Control': 'no-store',
            'Cloudflare-CDN-Cache-Control': 'no-store',
            'Retry-After': '60',
          },
        },
      );
    }

    return NextResponse.json(
      {
        dataset: `${siteConfig.name} Global Cinema & Streaming Catalog Dataset`,
        sourceUrl: absoluteUrl('/stats'),
        license: 'https://creativecommons.org/licenses/by/4.0/',
        attribution: `Source: ${siteConfig.name} (${absoluteUrl('/stats')}), metadata via TMDB API & regional streaming via JustWatch.`,
        ...report,
      },
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
          'CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
          'Cloudflare-CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        },
      },
    );
  } catch (error) {
    console.error('Stats dataset API failed', error);
    return NextResponse.json(
      { error: 'Dataset temporarily unavailable' },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store',
          'CDN-Cache-Control': 'no-store',
          'Cloudflare-CDN-Cache-Control': 'no-store',
          'Retry-After': '60',
        },
      },
    );
  }
}
