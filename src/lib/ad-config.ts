export type AdSlotId =
  | 'movie_mid'
  | 'movie_bottom'
  | 'catalog_mid'
  | 'catalog_bottom'
  | 'guide_mid'
  | 'tonight_bottom'
  | 'home_mid';

export type AdSlotFormat = 'native' | 'banner';

export interface NativeBannerUnitConfig {
  scriptUrl: string;
  containerId: string;
}

export interface DisplayBannerUnitConfig {
  key: string;
  scriptUrl: string;
  width: number;
  height: number;
}

export interface RuntimeAdConfig {
  enabled: boolean;
  nativeUnit: NativeBannerUnitConfig | null;
  desktopBanner: DisplayBannerUnitConfig | null;
  mobileBanner: DisplayBannerUnitConfig | null;
  /** Optional per-slot native overrides (also preserves backward compatibility with legacy NEXT_PUBLIC_AD_SLOT_* vars) */
  slotOverrides: Partial<Record<AdSlotId, NativeBannerUnitConfig>>;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{3,96}$/;
const VALID_KEY_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_ORIGIN_RE = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i;

function readEnv(env: Record<string, string | undefined>, ...names: string[]): string {
  for (const name of names) {
    const val = env[name]?.trim();
    if (val) return val;
  }
  return '';
}

/**
 * Normalizes Adsterra script URLs (accepting both `https://...` and protocol-relative `//...`)
 * and rejects any non-HTTPS protocol (`http:`, `javascript:`, `data:`, etc.).
 */
export function normalizeSafeAdScriptUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function parsePositiveDimension(raw: string, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const rounded = Math.round(num);
  if (rounded < min || rounded > max) return fallback;
  return rounded;
}

/**
 * Extracts a safe Adsterra 32-char hex/alphanumeric banner key from either an explicit
 * key string or an invoke.js script URL (`https://domain.com/<KEY>/invoke.js`).
 */
export function resolveBannerKey(explicitKey: string, scriptUrl: string): string | null {
  const cleanExplicit = explicitKey.trim();
  if (cleanExplicit && VALID_KEY_RE.test(cleanExplicit)) {
    return cleanExplicit;
  }
  try {
    const parsed = new URL(scriptUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && segments[segments.length - 1].toLowerCase() === 'invoke.js') {
      const candidate = segments[segments.length - 2];
      if (VALID_KEY_RE.test(candidate)) return candidate;
    }
    const last = segments[segments.length - 1];
    if (last && /^[a-f0-9]{16,64}$/i.test(last)) {
      return last;
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

/**
 * Resolves a safe Native Banner container ID (either explicit `container-xxxx` or inferred from `invoke.js` or anti-adblock URL).
 */
export function resolveNativeContainerId(explicitId: string, scriptUrl: string): string | null {
  const cleanExplicit = explicitId.trim();
  if (cleanExplicit && VALID_ID_RE.test(cleanExplicit)) {
    return cleanExplicit;
  }
  try {
    const parsed = new URL(scriptUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && segments[segments.length - 1].toLowerCase() === 'invoke.js') {
      const hash = segments[segments.length - 2];
      if (VALID_KEY_RE.test(hash)) return `container-${hash}`;
    }
    const last = segments[segments.length - 1];
    if (last && /^[a-f0-9]{16,64}$/i.test(last)) {
      return `container-${last}`;
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export function isAdsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const flag = readEnv(env, 'ADS_ENABLED', 'NEXT_PUBLIC_ADS_ENABLED').toLowerCase();
  return flag === 'true' || flag === '1';
}

/**
 * Server-side runtime ad configuration reader.
 * Changing ENV in `.env.production.local` + restarting the container takes effect immediately
 * without requiring a full Next.js rebuild on PC.
 */
export function getRuntimeAdConfig(
  env: Record<string, string | undefined> = process.env,
): RuntimeAdConfig {
  const enabled = isAdsEnabled(env);

  const nativeScriptUrl = normalizeSafeAdScriptUrl(
    readEnv(env, 'AD_NATIVE_SCRIPT_URL', 'NEXT_PUBLIC_AD_NATIVE_SCRIPT_URL'),
  );
  const nativeContainerRaw = readEnv(
    env,
    'AD_NATIVE_CONTAINER_ID',
    'NEXT_PUBLIC_AD_NATIVE_CONTAINER_ID',
  );
  const nativeContainerId = nativeScriptUrl
    ? resolveNativeContainerId(nativeContainerRaw, nativeScriptUrl)
    : null;
  const nativeUnit: NativeBannerUnitConfig | null =
    nativeScriptUrl && nativeContainerId
      ? { scriptUrl: nativeScriptUrl, containerId: nativeContainerId }
      : null;

  const desktopScriptUrl = normalizeSafeAdScriptUrl(
    readEnv(env, 'AD_BANNER_DESKTOP_SCRIPT_URL', 'NEXT_PUBLIC_AD_BANNER_DESKTOP_SCRIPT_URL'),
  );
  const desktopKey = desktopScriptUrl
    ? resolveBannerKey(
        readEnv(env, 'AD_BANNER_DESKTOP_KEY', 'NEXT_PUBLIC_AD_BANNER_DESKTOP_KEY'),
        desktopScriptUrl,
      )
    : null;
  const desktopBanner: DisplayBannerUnitConfig | null =
    desktopScriptUrl && desktopKey
      ? {
          key: desktopKey,
          scriptUrl: desktopScriptUrl,
          width: parsePositiveDimension(
            readEnv(env, 'AD_BANNER_DESKTOP_WIDTH', 'NEXT_PUBLIC_AD_BANNER_DESKTOP_WIDTH'),
            728,
            300,
            970,
          ),
          height: parsePositiveDimension(
            readEnv(env, 'AD_BANNER_DESKTOP_HEIGHT', 'NEXT_PUBLIC_AD_BANNER_DESKTOP_HEIGHT'),
            90,
            50,
            280,
          ),
        }
      : null;

  const mobileScriptUrl = normalizeSafeAdScriptUrl(
    readEnv(env, 'AD_BANNER_MOBILE_SCRIPT_URL', 'NEXT_PUBLIC_AD_BANNER_MOBILE_SCRIPT_URL'),
  );
  const mobileKey = mobileScriptUrl
    ? resolveBannerKey(
        readEnv(env, 'AD_BANNER_MOBILE_KEY', 'NEXT_PUBLIC_AD_BANNER_MOBILE_KEY'),
        mobileScriptUrl,
      )
    : null;
  const mobileBanner: DisplayBannerUnitConfig | null =
    mobileScriptUrl && mobileKey
      ? {
          key: mobileKey,
          scriptUrl: mobileScriptUrl,
          width: parsePositiveDimension(
            readEnv(env, 'AD_BANNER_MOBILE_WIDTH', 'NEXT_PUBLIC_AD_BANNER_MOBILE_WIDTH'),
            300,
            250,
            360,
          ),
          height: parsePositiveDimension(
            readEnv(env, 'AD_BANNER_MOBILE_HEIGHT', 'NEXT_PUBLIC_AD_BANNER_MOBILE_HEIGHT'),
            250,
            50,
            280,
          ),
        }
      : null;

  // Preserve backward compatibility with legacy per-slot native variables
  const slotOverrides: Partial<Record<AdSlotId, NativeBannerUnitConfig>> = {};
  const legacySlots: Array<{ slot: AdSlotId; urlKeys: string[]; containerKeys: string[] }> = [
    {
      slot: 'movie_mid',
      urlKeys: ['AD_SLOT_MOVIE_MID_URL', 'NEXT_PUBLIC_AD_SLOT_MOVIE_MID_URL'],
      containerKeys: ['AD_SLOT_MOVIE_MID_CONTAINER', 'NEXT_PUBLIC_AD_SLOT_MOVIE_MID_CONTAINER'],
    },
    {
      slot: 'catalog_bottom',
      urlKeys: ['AD_SLOT_CATALOG_BOTTOM_URL', 'NEXT_PUBLIC_AD_SLOT_CATALOG_BOTTOM_URL'],
      containerKeys: [
        'AD_SLOT_CATALOG_BOTTOM_CONTAINER',
        'NEXT_PUBLIC_AD_SLOT_CATALOG_BOTTOM_CONTAINER',
      ],
    },
  ];
  for (const entry of legacySlots) {
    const url = normalizeSafeAdScriptUrl(readEnv(env, ...entry.urlKeys));
    if (!url) continue;
    const cid = resolveNativeContainerId(readEnv(env, ...entry.containerKeys), url);
    if (cid) {
      slotOverrides[entry.slot] = { scriptUrl: url, containerId: cid };
    }
  }

  return {
    enabled,
    nativeUnit,
    desktopBanner,
    mobileBanner,
    slotOverrides,
  };
}

/**
 * Collects unique HTTPS origins from both explicit `AD_CSP_ORIGINS` and all configured
 * Adsterra script URLs so `next.config.ts` never blocks configured ad invoke scripts.
 */
export function getAllowedAdCspOrigins(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const origins = new Set<string>();
  const explicitRaw = readEnv(env, 'AD_CSP_ORIGINS', 'NEXT_PUBLIC_AD_CSP_ORIGINS');
  for (const token of explicitRaw.split(/[\s,]+/)) {
    const cleaned = token.trim();
    if (VALID_ORIGIN_RE.test(cleaned)) {
      origins.add(cleaned);
    }
  }

  const config = getRuntimeAdConfig(env);
  const scriptUrls = [
    config.nativeUnit?.scriptUrl,
    config.desktopBanner?.scriptUrl,
    config.mobileBanner?.scriptUrl,
    ...Object.values(config.slotOverrides).map((u) => u?.scriptUrl),
  ];
  for (const url of scriptUrls) {
    if (!url) continue;
    try {
      const origin = new URL(url).origin;
      if (VALID_ORIGIN_RE.test(origin)) {
        origins.add(origin);
      }
    } catch {
      // ignore invalid URL
    }
  }

  return Array.from(origins);
}

/**
 * Canonical format assignment per page slot so every MovieFlix page displays
 * AT MOST 1 Display Banner + 1 Native Banner (zero duplicate container IDs,
 * zero `atOptions` overlap, zero above-the-fold clutter).
 */
export const AD_SLOT_FORMAT: Record<AdSlotId, AdSlotFormat> = {
  movie_mid: 'banner',
  movie_bottom: 'native',
  catalog_mid: 'banner',
  catalog_bottom: 'native',
  guide_mid: 'native',
  tonight_bottom: 'banner',
  home_mid: 'native',
};
