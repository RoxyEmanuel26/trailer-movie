import { NextResponse } from 'next/server';
import { SeoService } from '@/lib/services/SeoService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const xml = await SeoService.generateRssFeed();

    return new NextResponse(xml, {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600',
        'CDN-Cache-Control': 'public, max-age=1800, stale-while-revalidate=3600',
        'Cloudflare-CDN-Cache-Control': 'public, max-age=1800, stale-while-revalidate=3600',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
    });
  } catch (error) {
    console.error('RSS feed generation failed', error);
    return new NextResponse(
      '<?xml version="1.0" encoding="UTF-8"?>\n<error><message>RSS feed temporarily unavailable</message></error>',
      {
        status: 503,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'no-store',
          'CDN-Cache-Control': 'no-store',
          'Cloudflare-CDN-Cache-Control': 'no-store',
          'Retry-After': '60',
        },
      },
    );
  }
}
