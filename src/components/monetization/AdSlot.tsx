'use client';

import * as React from 'react';
import { useAnalyticsConsent } from '@/components/public/AnalyticsConsentProvider';

export type AdSlotId = 'movie_mid' | 'catalog_bottom';

interface AdSlotConfig {
  scriptUrl: string | undefined;
  containerId: string | undefined;
  minHeightClass: string;
}

function getSlotConfig(slot: AdSlotId): AdSlotConfig {
  if (slot === 'movie_mid') {
    return {
      scriptUrl: process.env.NEXT_PUBLIC_AD_SLOT_MOVIE_MID_URL?.trim(),
      containerId: process.env.NEXT_PUBLIC_AD_SLOT_MOVIE_MID_CONTAINER?.trim(),
      minHeightClass: 'min-h-[100px] sm:min-h-[90px]',
    };
  }
  return {
    scriptUrl: process.env.NEXT_PUBLIC_AD_SLOT_CATALOG_BOTTOM_URL?.trim(),
    containerId: process.env.NEXT_PUBLIC_AD_SLOT_CATALOG_BOTTOM_CONTAINER?.trim(),
    minHeightClass: 'min-h-[250px]',
  };
}

function isSafeHttpsScriptUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * CWV-safe, GDPR-respecting ad slot container (Adsterra Native/Display or AdSense).
 * - Renders nothing unless `NEXT_PUBLIC_ADS_ENABLED=true` AND an HTTPS script URL is configured.
 * - Reserves fixed min-height to guarantee 0.000 Cumulative Layout Shift (CLS).
 * - Defers script injection via IntersectionObserver until the slot approaches viewport
 *   so above-the-fold LCP and INP remain untouched.
 * - Honors `AnalyticsConsentProvider` (skips third-party ad injection when consent is denied).
 */
export function AdSlot({ slot, className = '' }: { slot: AdSlotId; className?: string }) {
  const enabled = process.env.NEXT_PUBLIC_ADS_ENABLED === 'true';
  const config = getSlotConfig(slot);
  const consent = useAnalyticsConsent();
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = React.useState(false);

  const validUrl = isSafeHttpsScriptUrl(config.scriptUrl) ? config.scriptUrl : null;
  const active = Boolean(enabled && validUrl && consent !== 'denied');

  React.useEffect(() => {
    if (!active || shouldLoad) return;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [active, shouldLoad]);

  React.useEffect(() => {
    if (!active || !shouldLoad || !validUrl) return;
    const host = hostRef.current;
    if (!host) return;
    if (host.querySelector(`script[data-movieflix-ad-slot="${slot}"]`)) return;

    const script = document.createElement('script');
    script.src = validUrl;
    script.async = true;
    script.setAttribute('data-cfasync', 'false');
    script.setAttribute('data-movieflix-ad-slot', slot);
    host.appendChild(script);
  }, [active, shouldLoad, validUrl, slot]);

  if (!active) return null;

  return (
    <aside
      aria-label="Advertisement"
      className={`my-6 flex w-full flex-col items-center justify-center rounded-2xl border border-border/60 bg-card/40 px-3 py-3 text-center ${config.minHeightClass} ${className}`}
    >
      <span className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground/70">
        Advertisement
      </span>
      <div
        ref={hostRef}
        id={config.containerId || `movieflix-ad-${slot}`}
        className="flex w-full max-w-[728px] items-center justify-center overflow-hidden"
      />
    </aside>
  );
}
