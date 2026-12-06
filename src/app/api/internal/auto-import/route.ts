import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hasValidRevalidationSecret } from '@/lib/revalidation';
import {
  DailyAutoImportService,
  getAutoImportConfig,
} from '@/lib/services/DailyAutoImportService';

export const maxDuration = 1800; // Allow up to 30 minutes for bounded gentle cycles

const payloadSchema = z.object({
  mode: z.enum(['daily', 'drain', 'manual']).default('daily'),
  maxMoviesPerRun: z.number().int().min(1).max(500).optional(),
  maxPersonsPerRun: z.number().int().min(1).max(800).optional(),
  maxDurationMs: z.number().int().min(10_000).max(1_800_000).optional(),
});

function unauthorizedResponse() {
  return NextResponse.json(
    { error: 'Unauthorized' },
    { status: 401, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET(request: NextRequest) {
  if (!process.env.REVALIDATION_SECRET) {
    return NextResponse.json(
      { error: 'Revalidation secret is not configured' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!hasValidRevalidationSecret(request)) {
    return unauthorizedResponse();
  }

  const status = await DailyAutoImportService.getStatus();
  return NextResponse.json(status, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: NextRequest) {
  if (!process.env.REVALIDATION_SECRET) {
    return NextResponse.json(
      { error: 'Revalidation secret is not configured' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!hasValidRevalidationSecret(request)) {
    return unauthorizedResponse();
  }

  const config = getAutoImportConfig();
  if (!config.enabled) {
    return NextResponse.json(
      { error: 'Automated daily import is disabled (ENABLE_AUTO_DAILY_IMPORT != true)' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = payloadSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid auto-import payload' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const summary = await DailyAutoImportService.runCycle({
    mode: parsed.data.mode,
    config: {
      ...(parsed.data.maxMoviesPerRun !== undefined ? { maxMoviesPerRun: parsed.data.maxMoviesPerRun } : {}),
      ...(parsed.data.maxPersonsPerRun !== undefined ? { maxPersonsPerRun: parsed.data.maxPersonsPerRun } : {}),
      ...(parsed.data.maxDurationMs !== undefined ? { maxDurationMs: parsed.data.maxDurationMs } : {}),
    },
  });

  return NextResponse.json(summary, {
    status: summary.error ? 500 : 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
