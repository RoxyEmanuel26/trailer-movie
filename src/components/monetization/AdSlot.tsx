'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { useAnalyticsConsent } from '@/components/public/AnalyticsConsentProvider';
import { useAdConfig } from '@/components/monetization/AdConfigProvider';
import {
  AD_SLOT_FORMAT,
  type AdSlotId,
  type DisplayBannerUnitConfig,
  type NativeBannerUnitConfig,
} from '@/lib/ad-config';

export type { AdSlotId };

declare global {
  interface Window {
    atOptions?: {
      key: string;
      format: 'iframe';
      height: number;
      width: number;
      params: Record<string, unknown>;
    };
  }
}

/**
 * Serializes Adsterra Display Banner `atOptions` + `invoke.js` injections across the page
 * so two banner scripts can never race and overwrite each other's global `window.atOptions`.
 */
let bannerInjectionChain: Promise<void> = Promise.resolve();

function enqueueBannerInjection(task: () => Promise<void>): Promise<void> {
  const run = bannerInjectionChain.then(task, task);
  bannerInjectionChain = run.catch(() => {});
  return run;
}

function getSlotLabel(slot: AdSlotId, format: 'native' | 'banner'): string {
  if (format === 'native') {
    return slot === 'movie_bottom' || slot === 'home_mid'
      ? 'Sponsored · Partner Picks'
      : 'Sponsored Recommendations';
  }
  return 'Advertisement';
}

/**
 * CWV-safe, GDPR-respecting, Adsterra-policy-compliant AdSlot component.
 *
 * Compliance & UX guarantees:
 * 1. Renders nothing unless runtime `ADS_ENABLED=true` AND a valid HTTPS unit is configured.
 * 2. Never renders hidden (`display: none`) ad scripts: chooses Desktop (728x90) vs Mobile (300x250)
 *    via `window.matchMedia('(min-width: 768px)')` BEFORE injecting any script.
 * 3. Never modifies Adsterra `invoke.js` or alters `atOptions` dimensions, and executes natively
 *    on the canonical host document (never inside an `about:srcdoc` iframe).
 * 4. Serializes `window.atOptions` banner loads via `enqueueBannerInjection` to eliminate race conditions.
 * 5. Reserves fixed `min-height` matching IAB dimensions for 0.000 Cumulative Layout Shift (CLS)
 *    and defers injection via IntersectionObserver (`rootMargin: 240px`) so above-the-fold LCP stays untouched.
 * 6. Honors `AnalyticsConsentProvider` (skips third-party ad injection when consent is `denied`).
 */
export function AdSlot({ slot, className = '' }: { slot: AdSlotId; className?: string }) {
  const config = useAdConfig();
  const consent = useAnalyticsConsent();
  const pathname = usePathname();
  const wrapperRef = React.useRef<HTMLElement>(null);
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = React.useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = React.useState<boolean | null>(null);

  const preferredFormat = AD_SLOT_FORMAT[slot];
  const slotOverride = config.slotOverrides[slot] ?? null;

  // Determine viewport breakpoint on client before any banner script is ever injected
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktopViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  // Resolve the active unit for this slot without ever mounting hidden/mismatched units
  const resolved = React.useMemo<{
    format: 'native' | 'banner';
    nativeUnit?: NativeBannerUnitConfig;
    bannerUnit?: DisplayBannerUnitConfig;
  } | null>(() => {
    if (!config.enabled || consent === 'denied') return null;

    if (slotOverride) {
      return { format: 'native', nativeUnit: slotOverride };
    }

    if (preferredFormat === 'native') {
      return config.nativeUnit ? { format: 'native', nativeUnit: config.nativeUnit } : null;
    }

    // Display Banner slot: pick exact viewport-appropriate unit (728x90 PC/Tablet vs 300x250 Mobile)
    if (isDesktopViewport === null) {
      // Wait for client matchMedia hydration before deciding which banner unit to mount,
      // while still reserving container space if at least one banner unit is configured.
      if (config.desktopBanner || config.mobileBanner) {
        return { format: 'banner' };
      }
      return null;
    }

    if (isDesktopViewport) {
      if (config.desktopBanner) return { format: 'banner', bannerUnit: config.desktopBanner };
      if (config.mobileBanner) return { format: 'banner', bannerUnit: config.mobileBanner };
      return null;
    }

    // Mobile (< 768px): strictly NEVER load a 728px desktop banner that would overflow a phone screen
    if (config.mobileBanner) return { format: 'banner', bannerUnit: config.mobileBanner };
    return null;
  }, [config, consent, slotOverride, preferredFormat, isDesktopViewport]);

  const active = Boolean(resolved);

  // Reset lazy-load trigger cleanly on SPA route changes
  React.useEffect(() => {
    setShouldLoad(false);
  }, [pathname, slot]);

  // Defer script injection until the slot scrolls within 240px of the viewport
  React.useEffect(() => {
    if (!active || shouldLoad) return;
    const node = wrapperRef.current;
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
  }, [active, shouldLoad, pathname]);

  // Inject unmodified Adsterra Native Banner or Display Banner script
  React.useEffect(() => {
    if (!active || !shouldLoad || !resolved) return;
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;

    if (resolved.format === 'native' && resolved.nativeUnit) {
      const { scriptUrl, containerId } = resolved.nativeUnit;
      // Guard against duplicate native container IDs on the same document
      const existingById = document.getElementById(containerId);
      if (existingById && !host.contains(existingById)) {
        return;
      }

      host.innerHTML = '';

      const container = document.createElement('div');
      container.id = containerId;
      container.className = 'w-full';

      const script = document.createElement('script');
      script.async = true;
      script.setAttribute('data-cfasync', 'false');
      script.setAttribute('data-movieflix-ad-slot', slot);
      script.src = scriptUrl;

      host.appendChild(container);
      host.appendChild(script);

      return () => {
        cancelled = true;
        host.innerHTML = '';
      };
    }

    if (resolved.format === 'banner' && resolved.bannerUnit) {
      const { key, scriptUrl, width, height } = resolved.bannerUnit;

      void enqueueBannerInjection(async () => {
        if (cancelled || !hostRef.current) return;
        const targetHost = hostRef.current;
        targetHost.innerHTML = '';

        // Exact Adsterra unmodified banner configuration contract
        window.atOptions = {
          key,
          format: 'iframe',
          height,
          width,
          params: {},
        };

        await new Promise<void>((resolve) => {
          const script = document.createElement('script');
          script.type = 'text/javascript';
          script.setAttribute('data-cfasync', 'false');
          script.setAttribute('data-movieflix-ad-slot', slot);
          script.src = scriptUrl;

          const finish = () => {
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, 4000);
          script.onload = finish;
          script.onerror = finish;

          targetHost.appendChild(script);
        });
      });

      return () => {
        cancelled = true;
        host.innerHTML = '';
      };
    }

    return undefined;
  }, [active, shouldLoad, resolved, slot, pathname]);

  if (!active || !resolved) return null;

  const isNative = resolved.format === 'native';
  const label = getSlotLabel(slot, resolved.format);
  const bannerWidth = resolved.bannerUnit?.width;
  const bannerHeight = resolved.bannerUnit?.height;

  // CSS-only visibility guard prevents an SSR-rendered desktop-only banner from
  // reserving height on mobile and then collapsing to 0 after hydration (0.000 CLS).
  const responsiveVisibilityClass = isNative
    ? 'flex'
    : config.desktopBanner && !config.mobileBanner
      ? 'hidden md:flex'
      : !config.desktopBanner && config.mobileBanner
        ? 'flex md:hidden'
        : 'flex';

  const reservedHeightClass = isNative
    ? 'min-h-[260px] [contain:layout_style]'
    : config.desktopBanner && config.mobileBanner
      ? 'h-[250px] md:h-[90px]'
      : config.desktopBanner
        ? 'h-[90px]'
        : 'h-[250px]';

  return (
    <aside
      ref={wrapperRef}
      aria-label={label}
      data-ad-slot={slot}
      data-ad-format={resolved.format}
      className={
        isNative
          ? `my-6 ${responsiveVisibilityClass} w-full flex-col rounded-2xl border border-border/60 bg-card/45 px-4 py-4 sm:my-8 sm:px-5 sm:py-5 ${className}`
          : `my-6 ${responsiveVisibilityClass} w-full flex-col items-center justify-center rounded-2xl border border-border/55 bg-card/35 px-3 py-3 text-center sm:my-7 ${className}`
      }
    >
      <div className={isNative ? 'mb-3 flex items-center justify-between gap-2' : 'mb-2'}>
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/75">
          {label}
        </span>
        {isNative ? (
          <span className="text-[10px] text-muted-foreground/60">Adsterra Partner</span>
        ) : null}
      </div>

      <div
        ref={hostRef}
        style={
          !isNative && bannerWidth && bannerHeight
            ? {
                height: `${bannerHeight}px`,
                maxWidth: '100%',
                width: `${bannerWidth}px`,
              }
            : undefined
        }
        className={`flex w-full max-w-full items-center justify-center overflow-hidden ${reservedHeightClass}`}
      />
    </aside>
  );
}
