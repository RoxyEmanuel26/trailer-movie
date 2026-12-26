import React from 'react';
import { ThemeProvider } from '@/components/theme-provider';
import { Navbar } from '@/components/public/Navbar';
import { Footer } from '@/components/public/Footer';
import { MobileBottomNav } from '@/components/public/MobileBottomNav';
import { AnalyticsTracker } from '@/components/public/AnalyticsTracker';
import { WebVitalsTracker } from '@/components/public/WebVitalsTracker';
import { AnalyticsConsentProvider } from '@/components/public/AnalyticsConsentProvider';
import { QuickTrailerModalProvider } from '@/components/public/QuickTrailerModalProvider';
import { LazyToaster } from '@/components/public/LazyToaster';
import { AdConfigProvider } from '@/components/monetization/AdConfigProvider';
import { JsonLd } from '@/components/seo/JsonLd';
import { getRuntimeAdConfig } from '@/lib/ad-config';
import { buildOrganizationJsonLd, buildWebSiteJsonLd } from '@/lib/seo-metadata';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const adConfig = getRuntimeAdConfig();
  const globalEntityGraph = {
    '@context': 'https://schema.org',
    '@graph': [buildOrganizationJsonLd(), buildWebSiteJsonLd()],
  };
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <JsonLd data={globalEntityGraph} />
      <AnalyticsConsentProvider>
        <AdConfigProvider config={adConfig}>
          <QuickTrailerModalProvider>
          <a href="#main-content" className="skip-link">Skip to content</a>
          <div className="site-shell relative flex min-h-screen flex-col bg-background text-foreground">
            <AnalyticsTracker />
            <WebVitalsTracker />
            <Navbar />
            <main id="main-content" className="flex-1">
              {children}
            </main>
            <Footer />
            <MobileBottomNav />
          </div>
          <LazyToaster />
          </QuickTrailerModalProvider>
        </AdConfigProvider>
      </AnalyticsConsentProvider>
    </ThemeProvider>
  );
}
