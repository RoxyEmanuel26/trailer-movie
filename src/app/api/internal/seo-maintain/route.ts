import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hasValidRevalidationSecret } from '@/lib/revalidation';
import { SeoGrowthService } from '@/lib/services/SeoGrowthService';
import { HOMEPAGE_CATALOG_TAG } from '@/lib/homepage-cache';
import { logger } from '@/lib/logger';

const SEO_MAINTAIN_LOCK_KEY = '__movieflixSeoMaintainInFlight';
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const payloadSchema = z.object({
  dryRun: z.boolean().default(false),
  submitIndexNow: z.boolean().default(true),
});

export async function POST(request: NextRequest) {
  const expected = process.env.REVALIDATION_SECRET;
  if (!expected) {
    return NextResponse.json(
      { error: 'Revalidation secret is not configured' },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  if (!hasValidRevalidationSecret(request)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = payloadSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid maintenance payload' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const g = globalThis as typeof globalThis & { [SEO_MAINTAIN_LOCK_KEY]?: boolean };
  if (g[SEO_MAINTAIN_LOCK_KEY]) {
    return NextResponse.json(
      { skipped: true, reason: 'already_running' },
      { status: 202, headers: NO_STORE_HEADERS },
    );
  }

  g[SEO_MAINTAIN_LOCK_KEY] = true;
  try {
    const summary = await SeoGrowthService.runDailyMaintenance({
      dryRun: parsed.data.dryRun,
      submitIndexNow: parsed.data.submitIndexNow,
    });

    if (!parsed.data.dryRun && (summary.upcoming.promotedCount > 0 || summary.franchises.updatedCount > 0)) {
      try {
        revalidateTag(HOMEPAGE_CATALOG_TAG, { expire: 0 });
        revalidatePath('/');
        revalidatePath('/movies', 'layout');
        revalidatePath('/upcoming', 'layout');
        revalidatePath('/popular', 'layout');
        revalidatePath('/decade', 'layout');
        revalidatePath('/collections');
        revalidatePath('/collection', 'layout');
        revalidatePath('/studios');
        revalidatePath('/studio', 'layout');
        revalidatePath('/themes');
        revalidatePath('/theme', 'layout');
        revalidatePath('/feed.xml');
        revalidatePath('/llms.txt');
        revalidatePath('/sitemap.xml');
        revalidatePath('/sitemaps', 'layout');
      } catch {
        // ignore if outside Next.js server store
      }
    }

    return NextResponse.json(summary, { headers: NO_STORE_HEADERS });
  } catch (error) {
    logger.error({ err: error }, '[seo-maintain] Failed to run daily SEO maintenance');
    return NextResponse.json(
      { error: 'Daily SEO maintenance failed' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  } finally {
    g[SEO_MAINTAIN_LOCK_KEY] = false;
  }
}
