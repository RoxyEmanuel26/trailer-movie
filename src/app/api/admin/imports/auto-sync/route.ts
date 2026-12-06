import { apiHandler } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { requireAdmin } from '@/lib/auth/utils';
import { ValidationError } from '@/lib/errors';
import { isLocalImportMode } from '@/lib/jobs/execution-mode';
import { DailyAutoImportService, getAutoImportConfig } from '@/lib/services/DailyAutoImportService';

export const GET = apiHandler(async () => {
  await requireAdmin('read:imports');
  const status = await DailyAutoImportService.getStatus();
  return successResponse(status);
});

export const POST = apiHandler(async () => {
  await requireAdmin('write:imports');

  if (isLocalImportMode()) {
    throw new ValidationError(
      'Server auto-sync is disabled while IMPORT_EXECUTION_MODE=local. Run pnpm import:process-local on your PC instead.',
    );
  }

  const config = getAutoImportConfig();
  if (!config.enabled) {
    throw new ValidationError(
      'Automated daily import is disabled on this server (ENABLE_AUTO_DAILY_IMPORT != true).',
    );
  }

  if (!process.env.TMDB_ACCESS_TOKEN?.trim()) {
    throw new ValidationError(
      'TMDB_ACCESS_TOKEN is not configured on the server; cannot start TMDB sync.',
    );
  }

  if (DailyAutoImportService.isRunning()) {
    const status = await DailyAutoImportService.getStatus();
    return successResponse(
      {
        started: false,
        alreadyRunning: true,
        message: 'A daily import & SEO sync cycle is already running in the background.',
        status,
      },
      202,
    );
  }

  // Trigger asynchronously so the admin browser request returns immediately without
  // hitting Cloudflare's 100s timeout; progress updates live via polling.
  void DailyAutoImportService.runCycle({ mode: 'manual' }).catch(() => undefined);

  const status = await DailyAutoImportService.getStatus();
  return successResponse(
    {
      started: true,
      alreadyRunning: false,
      message: 'Daily TMDB discovery, queue drain, and SEO sync started in the background.',
      status,
    },
    202,
  );
});
