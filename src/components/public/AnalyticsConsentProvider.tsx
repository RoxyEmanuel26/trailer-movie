'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_SETTINGS_EVENT,
  AnalyticsConsent,
  readAnalyticsConsentCookie,
} from '@/lib/analytics/consent';

const AnalyticsConsentContext = createContext<AnalyticsConsent>('unknown');

export function useAnalyticsConsent() {
  return useContext(AnalyticsConsentContext);
}

export function AnalyticsConsentProvider({ children }: { children: React.ReactNode }) {
  const [consent, setConsent] = useState<AnalyticsConsent>('unknown');
  const [hydrated, setHydrated] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const hydrateConsent = window.setTimeout(() => {
      setConsent(readAnalyticsConsentCookie(document.cookie));
      setHydrated(true);
    }, 0);
    const openSettings = () => setSettingsOpen(true);
    window.addEventListener(ANALYTICS_SETTINGS_EVENT, openSettings);
    return () => {
      window.clearTimeout(hydrateConsent);
      window.removeEventListener(ANALYTICS_SETTINGS_EVENT, openSettings);
    };
  }, []);

  const choose = useCallback(async (analytics: boolean) => {
    try {
      const response = await fetch('/api/analytics/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analytics }),
      });
      if (!response.ok) return;
      const nextConsent: AnalyticsConsent = analytics ? 'granted' : 'denied';
      setConsent(nextConsent);
      setSettingsOpen(false);
      window.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_EVENT, { detail: nextConsent }));
    } catch {
      // Ignore offline/network errors silently
    }
  }, []);

  const contextValue = useMemo(() => consent, [consent]);
  const shouldShow = settingsOpen || (hydrated && consent === 'unknown');

  return (
    <AnalyticsConsentContext.Provider value={contextValue}>
      {children}
      {shouldShow ? (
        <section
          aria-label="Privacy choices"
          className="fixed inset-x-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-[90] mx-auto max-w-3xl rounded-2xl border border-border/85 bg-background/96 p-3.5 shadow-2xl backdrop-blur-xl md:inset-x-6 md:bottom-4 md:flex md:items-center md:gap-5 md:p-4"
        >
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold md:text-base">Your privacy choices</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground md:text-sm md:leading-6">
              MovieFlix uses optional, anonymous analytics to improve movie &amp; trailer discovery.
              Analytics stays off until you accept.
            </p>
          </div>
          <div className="mt-3 grid shrink-0 grid-cols-2 gap-2 md:mt-0">
            <Button variant="outline" size="sm" className="h-9 rounded-xl text-xs md:h-10 md:px-4 md:text-sm" onClick={() => void choose(false)}>
              Necessary only
            </Button>
            <Button size="sm" className="h-9 rounded-xl text-xs md:h-10 md:px-4 md:text-sm" onClick={() => void choose(true)}>
              Accept analytics
            </Button>
          </div>
        </section>
      ) : null}
    </AnalyticsConsentContext.Provider>
  );
}
