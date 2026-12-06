'use client';

import * as React from 'react';
import {
  Play,
  Pause,
  RefreshCcw,
  Loader2,
  XCircle,
  History,
  CheckCircle2,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ConfirmationDialog } from '@/components/admin/global/ConfirmationDialog';
import type { AutoImportStatusSnapshot } from '@/lib/services/DailyAutoImportService';
import { useImportPolling } from './useImportPolling';

type ImportBatch = {
  id: string;
  status: 'PENDING' | 'RUNNING' | 'PAUSED' | 'IMPORTING' | 'COMPLETED' | 'FAILED' | 'CANCELED';
  startDate: string;
  endDate: string;
  countryCode: string | null;
  currentPage: number;
  totalPages: number;
  queuedCount: number;
  skippedCount: number;
  importedCount: number;
  failedCount: number;
  unavailableCount: number;
  errorMessage: string | null;
};

function formatWibScheduleHour(hourUtc: number): string {
  const wibHour = (hourUtc + 7) % 24;
  return `${String(wibHour).padStart(2, '0')}:00 WIB (${String(hourUtc).padStart(2, '0')}:00 UTC)`;
}

function formatWibClockOnly(hourUtc: number): string {
  const wibHour = (hourUtc + 7) % 24;
  return `${String(wibHour).padStart(2, '0')}:00 WIB`;
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return 'Belum pernah jalan';
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso))} WIB`;
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function BulkImportPanel({
  initialBatches = [],
  localMode = false,
  initialUnavailable = false,
  initialAutoSync = null,
  defaultEndDate = '2026-12-31',
}: {
  initialBatches?: ImportBatch[];
  localMode?: boolean;
  initialUnavailable?: boolean;
  initialAutoSync?: AutoImportStatusSnapshot | null;
  defaultEndDate?: string;
}) {
  const [startDate, setStartDate] = React.useState('2022-01-01');
  const [endDate, setEndDate] = React.useState(defaultEndDate);
  const [country, setCountry] = React.useState('');
  const [batches, setBatches] = React.useState<ImportBatch[]>(initialBatches);
  const [autoSync, setAutoSync] = React.useState<AutoImportStatusSnapshot | null>(initialAutoSync);
  const [busy, setBusy] = React.useState(false);
  const [triggeringAutoSync, setTriggeringAutoSync] = React.useState(false);
  const [cancelTarget, setCancelTarget] = React.useState<ImportBatch | null>(null);

  const autoImportEnabled = Boolean(autoSync?.enabled);

  // Single combined poll endpoint returns both `batches` and `autoSync`, eliminating
  // dual-poller rate-limit collisions on `/api/admin/imports`.
  const fetchBulkState = React.useCallback(async (signal: AbortSignal) => {
    const response = await fetch('/api/admin/imports/bulk', { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Failed to load bulk imports');
    const payload = await response.json();
    if (!Array.isArray(payload?.data?.batches)) throw new Error('Invalid bulk import response');
    return {
      batches: payload.data.batches as ImportBatch[],
      autoSync: (payload?.data?.autoSync ?? null) as AutoImportStatusSnapshot | null,
    };
  }, []);
  const applyBulkState = React.useCallback(
    (next: { batches: ImportBatch[]; autoSync: AutoImportStatusSnapshot | null }) => {
      setBatches(next.batches);
      if (next.autoSync) setAutoSync(next.autoSync);
    },
    [],
  );
  const { refresh: loadBatches, unavailable } = useImportPolling(
    fetchBulkState,
    applyBulkState,
    initialUnavailable,
  );

  const triggerManualDailySync = async () => {
    setTriggeringAutoSync(true);
    try {
      const response = await fetch('/api/admin/imports/auto-sync', { method: 'POST' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error?.message || 'Failed to trigger daily sync');
      }
      if (payload?.data?.status) {
        setAutoSync(payload.data.status as AutoImportStatusSnapshot);
      }
      toast.success(
        payload?.data?.alreadyRunning
          ? 'Daily auto-import & SEO sync sedang berjalan di latar belakang.'
          : 'Daily auto-import & SEO sync dimulai di server! Progres akan diperbarui otomatis.',
      );
      await loadBatches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to start daily sync');
    } finally {
      setTriggeringAutoSync(false);
    }
  };

  const createBatch = async () => {
    setBusy(true);
    try {
      const response = await fetch('/api/admin/imports/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate, endDate, country: country || undefined }),
      });
      if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        const errMsg =
          errPayload?.error?.message ||
          (typeof errPayload?.error === 'string' ? errPayload.error : null) ||
          errPayload?.message ||
          'Failed to create batch';
        throw new Error(errMsg);
      }
      toast.success(
        autoImportEnabled
          ? 'Bulk discovery queued. Server auto-worker will process it automatically.'
          : localMode
            ? 'Bulk discovery queued for the local worker.'
            : 'Bulk discovery queued. It will continue after this page is closed.',
      );
      await loadBatches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create batch');
    } finally {
      setBusy(false);
    }
  };

  const refreshReleasedDrafts = async () => {
    setBusy(true);
    try {
      const response = await fetch('/api/admin/imports/refresh-released', { method: 'POST' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error?.message || 'Failed to queue newly released drafts');
      }
      const queued = Number(payload?.data?.queued || 0);
      toast.success(
        queued > 0
          ? autoImportEnabled
            ? `Queued ${queued} newly released draft movie(s). Server auto-worker will process and publish them automatically.`
            : `Queued ${queued} newly released draft movie(s). Run the local worker to publish them.`
          : 'No newly released draft movies need refreshing right now.',
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to refresh released drafts');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (batch: ImportBatch, action: 'pause' | 'resume' | 'cancel') => {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/imports/bulk/${batch.id}/${action}`, { method: 'POST' });
      if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(
          errPayload?.error?.message ||
            (typeof errPayload?.error === 'string' ? errPayload.error : null) ||
            `Failed to ${action} batch`,
        );
      }
      toast.success(action === 'cancel' ? 'Bulk import canceled and moved to the log.' : `Bulk import ${action}d.`);
      await loadBatches();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Bulk import action failed');
    } finally {
      setBusy(false);
      if (action === 'cancel') setCancelTarget(null);
    }
  };

  const activeBatches = batches.filter((batch) => ['PENDING', 'RUNNING', 'PAUSED', 'IMPORTING'].includes(batch.status));
  const historyBatches = batches.filter((batch) => ['COMPLETED', 'FAILED', 'CANCELED'].includes(batch.status));

  const renderBatch = (batch: ImportBatch, history = false) => {
    const discoveryComplete = ['IMPORTING', 'COMPLETED'].includes(batch.status);
    const completedPages = discoveryComplete ? batch.totalPages : Math.max(0, batch.currentPage - 1);
    const progress = batch.totalPages > 0 ? Math.min(100, (completedPages / batch.totalPages) * 100) : 0;
    const phase = batch.status === 'IMPORTING'
      ? 'SAVING MOVIES TO DATABASE'
      : batch.status === 'PENDING' && batch.totalPages === 0
        ? autoImportEnabled
          ? 'QUEUED FOR AUTO-WORKER'
          : 'WAITING FOR LOCAL WORKER'
        : batch.status;
    const hasTrackedPersistence = batch.importedCount + batch.failedCount + batch.unavailableCount > 0 || batch.queuedCount === 0;
    return (
      <div key={batch.id} className="rounded-md border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-medium">{batch.startDate.slice(0, 10)} – {batch.endDate.slice(0, 10)} {batch.countryCode ? `· ${batch.countryCode}` : ''}</p>
            <p className="text-sm text-muted-foreground">{phase} · Page {batch.currentPage}{batch.totalPages ? ` of ${batch.totalPages}` : ''}</p>
          </div>
          {!history && (
            <div className="flex flex-wrap gap-2">
              {batch.status === 'PAUSED' ? (
                <Button size="sm" variant="outline" onClick={() => changeStatus(batch, 'resume')} disabled={busy}><RefreshCcw className="mr-2 h-4 w-4" />Resume</Button>
              ) : ['PENDING', 'RUNNING'].includes(batch.status) ? (
                <Button size="sm" variant="outline" onClick={() => changeStatus(batch, 'pause')} disabled={busy}><Pause className="mr-2 h-4 w-4" />Pause</Button>
              ) : null}
              <Button size="sm" variant="outline" className="text-destructive hover:bg-destructive/10" onClick={() => setCancelTarget(batch)} disabled={busy}>
                <XCircle className="mr-2 h-4 w-4" />Cancel
              </Button>
            </div>
          )}
        </div>
        <Progress value={progress} className="my-3 h-2" />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <span><strong>{batch.queuedCount}</strong> discovered</span>
          <span><strong>{batch.skippedCount}</strong> already existed</span>
          {hasTrackedPersistence && (discoveryComplete || batch.importedCount > 0) && <span className="text-emerald-700 dark:text-emerald-400"><strong>{batch.importedCount}</strong> saved</span>}
          {hasTrackedPersistence && (discoveryComplete || batch.unavailableCount > 0) && <span><strong>{batch.unavailableCount}</strong> unavailable</span>}
          {hasTrackedPersistence && (discoveryComplete || batch.failedCount > 0) && <span className={batch.failedCount ? 'text-destructive' : ''}><strong>{batch.failedCount}</strong> failed</span>}
          {!hasTrackedPersistence && history && <span className="text-muted-foreground">Legacy run · detailed save counts were not tracked</span>}
        </div>
        {batch.errorMessage && <p className="mt-3 text-sm text-destructive">{batch.errorMessage}</p>}
      </div>
    );
  };

  const lastSummary = autoSync?.state.lastSummary ?? null;

  return (
    <div className="space-y-6">
      {autoSync && (
        <div className="rounded-lg border bg-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <CalendarClock className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold">Automatic Daily Import &amp; SEO Sync</h2>
                <span
                  className={
                    autoSync.inProgress
                      ? 'inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300'
                      : autoSync.enabled
                        ? 'inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300'
                        : 'inline-flex items-center gap-1.5 rounded-full border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground'
                  }
                >
                  {autoSync.inProgress ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Running Now
                    </>
                  ) : autoSync.enabled ? (
                    'Active · 24/7 Server Worker'
                  ) : (
                    'Disabled'
                  )}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Menemukan film baru, memperbarui draft yang sudah rilis, mempromosikan trailer upcoming, mengaktifkan franchise baru, me-rebuild sitemap panas, dan mengirim ping IndexNow secara otomatis tanpa perlu menyalakan PC.
              </p>
            </div>
            <Button
              size="sm"
              onClick={triggerManualDailySync}
              disabled={triggeringAutoSync || autoSync.inProgress || localMode || !autoSync.enabled}
            >
              {triggeringAutoSync || autoSync.inProgress ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              {autoSync.inProgress ? 'Sync Running...' : 'Run Daily Sync Now'}
            </Button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Daily Schedule &amp; Window</p>
              <p className="mt-1 font-medium">{formatWibScheduleHour(autoSync.config.hourUtc)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Rolling H-{autoSync.config.lookbackDays} s/d H+{autoSync.config.lookaheadDays} ·{' '}
                {autoSync.config.country || 'All countries'} · Maks {autoSync.config.maxMoviesPerRun} film/siklus
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Last Automated Run</p>
              <p className="mt-1 font-medium">
                {formatShortTimestamp(
                  autoSync.state.lastError
                    ? autoSync.state.lastRunAt || autoSync.state.lastCompletedAt
                    : autoSync.state.lastCompletedAt || autoSync.state.lastRunAt,
                )}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {autoSync.state.lastMode
                  ? `Mode: ${autoSync.state.lastMode} · Slot harian: ${autoSync.state.lastDailyDate ?? 'belum'}`
                  : `Jadwal berikutnya: ${formatShortTimestamp(autoSync.nextScheduledRunAt)}`}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Last Catalog &amp; SEO Update</p>
              {lastSummary ? (
                <>
                  <p className="mt-1 font-medium">
                    {lastSummary.completed} job selesai · {lastSummary.publishedMovieCount} film terbit baru
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Upcoming +{lastSummary.seo.upcomingPromoted} · Franchise +{lastSummary.seo.franchisesActivated} ·
                    IndexNow {lastSummary.seo.indexNowSubmitted} URL
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Ringkasan hasil import &amp; SEO akan tampil di sini setelah siklus pertama selesai.
                </p>
              )}
            </div>
          </div>

          {autoSync.state.lastError && (
            <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Error terakhir: {autoSync.state.lastError}
            </p>
          )}
        </div>
      )}

      <div className="rounded-lg border bg-card p-6">
        {unavailable && <p role="status" className="mb-4 rounded-md border p-3 text-sm text-muted-foreground">Bulk import updates are temporarily unavailable. {batches.length ? 'Showing the last loaded runs.' : 'Import status has not loaded yet.'} Retrying automatically.</p>}
        <div className="mb-6">
          <h2 className="text-xl font-semibold">Persistent Bulk Discovery</h2>
          <p className="text-sm text-muted-foreground">
            {autoImportEnabled && autoSync
              ? `Custom batches queued here are drained automatically by the gentle server worker every 30 minutes (plus daily at ${formatWibClockOnly(autoSync.config.hourUtc)}). You can still run pnpm import:process-local on your PC for large historical backfills.`
              : localMode
                ? 'Discovery and movie jobs are stored in the database. Run pnpm import:process-local; it processes all current work and exits automatically when finished.'
                : 'Discovery progress is stored in the database and processed by the scheduled worker.'}
          </p>
        </div>
        <div className="mb-6 grid gap-4 md:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="import-start">Start date</Label><Input id="import-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="import-end">End date</Label><Input id="import-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></div>
          <div className="space-y-2">
            <Label htmlFor="import-country">Origin country</Label>
            <select id="import-country" value={country} onChange={(event) => setCountry(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
              <option value="">All countries</option><option value="US">United States</option><option value="GB">United Kingdom</option>
              <option value="ID">Indonesia</option><option value="JP">Japan</option><option value="KR">South Korea</option>
              <option value="CN">China</option><option value="IN">India</option><option value="FR">France</option><option value="TH">Thailand</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={createBatch} disabled={busy || !startDate || !endDate}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Queue bulk import
          </Button>
          <Button variant="outline" onClick={refreshReleasedDrafts} disabled={busy}>
            <RefreshCcw className="mr-2 h-4 w-4" /> Refresh released drafts
          </Button>
        </div>

        <div className="mt-8 space-y-4">
          <div className="flex items-center gap-2"><Play className="h-4 w-4 text-primary" /><h3 className="font-semibold">Active imports</h3></div>
          {activeBatches.map((batch) => renderBatch(batch))}
          {activeBatches.length === 0 && !unavailable && <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">No active bulk imports. Finished runs appear in the log below.</p>}

          <div className="flex items-center gap-2 pt-4"><History className="h-4 w-4 text-muted-foreground" /><h3 className="font-semibold">Bulk import log</h3></div>
          {historyBatches.map((batch) => renderBatch(batch, true))}
          {historyBatches.length === 0 && !unavailable && <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground"><CheckCircle2 className="mx-auto mb-2 h-5 w-5" />No finished bulk imports yet.</p>}
        </div>

        <ConfirmationDialog
          open={cancelTarget !== null}
          onOpenChange={(open) => { if (!open && !busy) setCancelTarget(null); }}
          title="Cancel this bulk import?"
          description="Discovery will stop and every linked movie job that has not started will be canceled. Jobs already running may finish safely. The run will remain in the log."
          confirmText="Cancel import"
          isDestructive
          isLoading={busy}
          onConfirm={() => { if (cancelTarget) void changeStatus(cancelTarget, 'cancel'); }}
        />
      </div>
    </div>
  );
}
