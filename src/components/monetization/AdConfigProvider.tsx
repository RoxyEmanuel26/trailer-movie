'use client';

import * as React from 'react';
import type { RuntimeAdConfig } from '@/lib/ad-config';

const DEFAULT_AD_CONFIG: RuntimeAdConfig = {
  enabled: false,
  nativeUnit: null,
  desktopBanner: null,
  mobileBanner: null,
  slotOverrides: {},
};

const AdConfigContext = React.createContext<RuntimeAdConfig>(DEFAULT_AD_CONFIG);

export function AdConfigProvider({
  config,
  children,
}: {
  config: RuntimeAdConfig;
  children: React.ReactNode;
}) {
  return <AdConfigContext.Provider value={config}>{children}</AdConfigContext.Provider>;
}

export function useAdConfig(): RuntimeAdConfig {
  return React.useContext(AdConfigContext);
}
