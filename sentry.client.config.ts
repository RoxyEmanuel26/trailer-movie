import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
Sentry.init({
  dsn,
  enabled: Boolean(dsn),

  // Keep public client bundle lean (~60 KB gzipped saved vs Replay/rrweb) and avoid
  // MutationObserver main-thread overhead that degrades mobile INP.
  tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || '0.05'),
  debug: false,
});
