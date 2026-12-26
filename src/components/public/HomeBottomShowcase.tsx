import Image from 'next/image';
import Link from 'next/link';
import { HubGridMotion } from '@/components/public/HubGridMotion';
import type { HomepageBottomVisuals } from '@/lib/services/HubVisualService';
import type { HubTagTone } from '@/components/public/EditorialHubCard';

interface HomeBottomShowcaseProps {
  visuals: HomepageBottomVisuals | null;
  totalStudios: number;
  totalThemes: number;
}

const TAG_TONE_CLASSES: Record<HubTagTone, string> = {
  neutral:
    'border-black/15 bg-[#F7F6F3] text-[#2F3437] dark:border-white/18 dark:bg-[#1E1F1B] dark:text-[#E6E3DC]',
  warm:
    'border-[#9F2F2D]/25 bg-[#FDEBEC] text-[#9F2F2D] dark:border-[#F4B4B3]/25 dark:bg-[#381B1B] dark:text-[#F5B7B6]',
  blue:
    'border-[#1F6C9F]/25 bg-[#E1F3FE] text-[#1F6C9F] dark:border-[#A9D7F5]/25 dark:bg-[#162C3B] dark:text-[#AED9F5]',
  green:
    'border-[#346538]/25 bg-[#EDF3EC] text-[#346538] dark:border-[#B3D9B6]/25 dark:bg-[#182E1C] dark:text-[#B6DCB9]',
  amber:
    'border-[#956400]/25 bg-[#FBF3DB] text-[#956400] dark:border-[#F0D38C]/25 dark:bg-[#332712] dark:text-[#F0D38C]',
};

const DOT_TONE_CLASSES: Record<HubTagTone, string> = {
  neutral: 'bg-muted-foreground/60',
  warm: 'bg-[#C4554D] dark:bg-[#E28983]',
  blue: 'bg-[#2E7BAE] dark:bg-[#7CBCE6]',
  green: 'bg-[#467A4B] dark:bg-[#8AC28E]',
  amber: 'bg-[#B18224] dark:bg-[#DFBC6F]',
};

function DiagonalArrow({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.5 11.5L11.5 4.5M11.5 4.5H5.75M11.5 4.5V10.25"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

function MinimalFrameFallback({ label }: { label: string }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#EAE5DC] dark:bg-[#1D1E1A]">
      <svg
        viewBox="0 0 320 180"
        fill="none"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full text-foreground/[0.08]"
      >
        <rect x="18" y="18" width="284" height="144" stroke="currentColor" strokeWidth="1" />
        <line x1="18" y1="90" x2="302" y2="90" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="160" y1="18" x2="160" y2="162" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
        <circle cx="160" cy="90" r="30" stroke="currentColor" strokeWidth="1" />
      </svg>
      <span className="relative z-10 rounded-md border border-border/80 bg-card/90 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

/**
 * Bespoke minimalist SVG bar-chart & trend-line illustration for the Cinema Data Report card.
 */
function DataReportIllustration() {
  return (
    <div className="relative flex h-full w-full items-end justify-center overflow-hidden bg-[#EAE5DC] px-5 pb-4 pt-8 dark:bg-[#1A1B17]">
      <svg
        viewBox="0 0 280 120"
        fill="none"
        aria-hidden="true"
        className="h-full w-full text-foreground"
      >
        {/* Subtle horizontal benchmark hairlines */}
        <line x1="12" y1="24" x2="268" y2="24" stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="12" y1="54" x2="268" y2="54" stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="12" y1="84" x2="268" y2="84" stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="12" y1="110" x2="268" y2="110" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />

        {/* Architectural monochrome bars + single muted terracotta highlight bar */}
        <rect x="26" y="76" width="22" height="34" rx="3" fill="currentColor" fillOpacity="0.16" />
        <rect x="60" y="60" width="22" height="50" rx="3" fill="currentColor" fillOpacity="0.22" />
        <rect x="94" y="46" width="22" height="64" rx="3" fill="currentColor" fillOpacity="0.28" />
        <rect x="128" y="34" width="22" height="76" rx="3" fill="var(--primary)" fillOpacity="0.82" />
        <rect x="162" y="52" width="22" height="58" rx="3" fill="currentColor" fillOpacity="0.24" />
        <rect x="196" y="40" width="22" height="70" rx="3" fill="currentColor" fillOpacity="0.32" />
        <rect x="230" y="26" width="22" height="84" rx="3" fill="currentColor" fillOpacity="0.42" />

        {/* Crisp trend polyline */}
        <path
          d="M37 70 L71 54 L105 40 L139 28 L173 45 L207 34 L241 20"
          stroke="var(--primary)"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="139" cy="28" r="3.5" fill="var(--primary)" />
        <circle cx="241" cy="20" r="3.5" fill="var(--primary)" />
      </svg>
    </div>
  );
}

const STREAMING_SPOTLIGHTS = [
  {
    key: 'netflix-us',
    href: '/streaming/netflix/in/us',
    label: 'Netflix US',
    regionCode: 'US',
    platformSlug: 'netflix',
    subtitle: 'United States catalog',
  },
  {
    key: 'netflix-uk',
    href: '/streaming/netflix/in/uk',
    label: 'Netflix UK',
    regionCode: 'UK',
    platformSlug: 'netflix',
    subtitle: 'United Kingdom catalog',
  },
  {
    key: 'prime-video-us',
    href: '/streaming/prime-video/in/us',
    label: 'Prime Video US',
    regionCode: 'US',
    platformSlug: 'prime-video',
    subtitle: 'Stream, rent & buy',
  },
  {
    key: 'disney-plus-us',
    href: '/streaming/disney-plus/in/us',
    label: 'Disney+ US',
    regionCode: 'US',
    platformSlug: 'disney-plus',
    subtitle: 'Disney, Pixar & Marvel',
  },
] as const;

const STREAMING_CHIPS = [
  { href: '/streaming/netflix/in/canada', label: 'Netflix Canada', platformSlug: 'netflix', code: 'CA' },
  { href: '/streaming/netflix/in/australia', label: 'Netflix Australia', platformSlug: 'netflix', code: 'AU' },
  { href: '/streaming/prime-video/in/uk', label: 'Prime Video UK', platformSlug: 'prime-video', code: 'UK' },
  { href: '/streaming/disney-plus/in/uk', label: 'Disney+ UK', platformSlug: 'disney-plus', code: 'UK' },
  { href: '/streaming/max/in/us', label: 'Max US', platformSlug: 'max', code: 'US' },
  { href: '/streaming/netflix/in/germany', label: 'Netflix Germany', platformSlug: 'netflix', code: 'DE' },
  { href: '/streaming/netflix/in/france', label: 'Netflix France', platformSlug: 'netflix', code: 'FR' },
  { href: '/streaming/netflix/in/spain', label: 'Netflix Spain', platformSlug: 'netflix', code: 'ES' },
  { href: '/streaming/netflix/in/japan', label: 'Netflix Japan', platformSlug: 'netflix', code: 'JP' },
  { href: '/streaming/netflix/in/south-korea', label: 'Netflix South Korea', platformSlug: 'netflix', code: 'KR' },
  { href: '/streaming/sky', label: 'Sky & NOW UK', platformSlug: 'sky', code: 'UK' },
  { href: '/streaming/bbc-iplayer', label: 'BBC iPlayer UK', platformSlug: 'bbc-iplayer', code: 'UK' },
  { href: '/streaming/shudder', label: 'Shudder Horror', platformSlug: 'shudder', code: 'US' },
  { href: '/streaming/u-next', label: 'U-NEXT Japan', platformSlug: 'u-next', code: 'JP' },
  { href: '/streaming/watcha', label: 'Watcha Korea', platformSlug: 'watcha', code: 'KR' },
  { href: '/streaming/viaplay', label: 'Viaplay Nordic', platformSlug: 'viaplay', code: 'EU' },
] as const;

const STUDIO_SPOTLIGHTS = [
  { slug: 'a24', label: 'A24', country: 'US' },
  { slug: 'studio-ghibli', label: 'Studio Ghibli', country: 'JP' },
  { slug: 'blumhouse', label: 'Blumhouse', country: 'US' },
  { slug: 'marvel-studios', label: 'Marvel Studios', country: 'US' },
] as const;

const STUDIO_CHIPS = [
  { slug: 'pixar', label: 'Pixar', code: 'US' },
  { slug: 'syncopy', label: 'Syncopy', code: 'UK' },
  { slug: 'warner-bros', label: 'Warner Bros.', code: 'US' },
  { slug: 'universal-pictures', label: 'Universal', code: 'US' },
  { slug: 'bbc-film', label: 'BBC Film', code: 'UK' },
  { slug: 'studiocanal', label: 'StudioCanal', code: 'FR' },
  { slug: 'film4', label: 'Film4', code: 'UK' },
  { slug: 'working-title-films', label: 'Working Title', code: 'UK' },
  { slug: 'toho', label: 'TOHO', code: 'JP' },
  { slug: 'cj-enm', label: 'CJ ENM', code: 'KR' },
  { slug: 'mappa', label: 'MAPPA', code: 'JP' },
  { slug: 'neon', label: 'NEON', code: 'US' },
] as const;

const THEME_SPOTLIGHTS: Array<{ slug: string; label: string; tag: string; tone: HubTagTone }> = [
  { slug: 'halloween', label: 'Halloween Movies', tag: 'Seasonal', tone: 'warm' },
  { slug: 'christmas', label: 'Christmas Movies', tag: 'Holiday', tone: 'amber' },
  { slug: 'plot-twist', label: 'Plot Twist', tag: 'Mind-Bending', tone: 'blue' },
  { slug: 'anime', label: 'Anime Movies', tag: 'Japanese', tone: 'green' },
];

const THEME_CHIPS: Array<{ slug: string; label: string; tone: HubTagTone }> = [
  { slug: 'based-on-true-story', label: 'Based on a True Story', tone: 'green' },
  { slug: 'based-on-a-book', label: 'Based on a Book', tone: 'green' },
  { slug: 'time-travel', label: 'Time Travel', tone: 'blue' },
  { slug: 'cult-classics', label: 'Cult Classics', tone: 'amber' },
  { slug: 'found-footage', label: 'Found Footage', tone: 'warm' },
  { slug: 'psychological-thriller', label: 'Psychological Thriller', tone: 'warm' },
  { slug: 'feel-good', label: 'Feel-Good Movies', tone: 'amber' },
  { slug: 'date-night', label: 'Date Night', tone: 'amber' },
  { slug: 'heist', label: 'Heist Movies', tone: 'neutral' },
  { slug: 'dystopian', label: 'Dystopian', tone: 'blue' },
  { slug: 'disaster', label: 'Disaster Movies', tone: 'warm' },
  { slug: 'cyberpunk', label: 'Cyberpunk', tone: 'blue' },
];

const DIRECTORY_CARDS: Array<{
  key: string;
  href: string;
  title: string;
  text: string;
  tag: string;
  tone: HubTagTone;
}> = [
  {
    key: 'in-theaters',
    href: '/in-theaters',
    title: 'Now in theaters',
    text: 'Current theatrical cinema releases with official YouTube trailers, cast lists, and ratings.',
    tag: 'In Cinemas',
    tone: 'warm',
  },
  {
    key: 'trending',
    href: '/popular/trending',
    title: 'Trending today',
    text: 'Live daily and weekly trending movies with official trailers and licensed streaming guides.',
    tag: 'Live Chart',
    tone: 'warm',
  },
  {
    key: 'upcoming',
    href: '/upcoming',
    title: 'Upcoming calendar',
    text: 'Confirmed theatrical release dates, monthly schedules, countdowns, and official studio trailers.',
    tag: 'Calendar',
    tone: 'amber',
  },
  {
    key: 'tonight',
    href: '/tonight',
    title: '30-sec movie picker',
    text: 'Swipe trailers solo in 30 seconds or match live with your partner or friends.',
    tag: 'Interactive',
    tone: 'blue',
  },
  {
    key: 'collections',
    href: '/collections',
    title: 'Franchises in order',
    text: 'Chronological watch orders and total marathon runtimes for major movie series.',
    tag: 'Watch Order',
    tone: 'green',
  },
  {
    key: 'studios',
    href: '/studios',
    title: 'Film studios',
    text: 'Browse filmographies from A24, Studio Ghibli, Blumhouse, Pixar, BBC Film, TOHO, and CJ ENM.',
    tag: 'Studios',
    tone: 'neutral',
  },
  {
    key: 'themes',
    href: '/themes',
    title: 'Themes & moods',
    text: 'Halloween, Christmas, plot twists, true stories, cult classics, heist, anime, and date night picks.',
    tag: 'Tropes',
    tone: 'amber',
  },
  {
    key: 'under-90-minutes',
    href: '/movies/under-90-minutes',
    title: 'Under 90 minutes',
    text: 'Tight, high-impact feature films you can finish on any weeknight, plus PG-13 & family guides.',
    tag: '<= 90 Min',
    tone: 'blue',
  },
  {
    key: 'streaming',
    href: '/streaming',
    title: 'Streaming catalogs',
    text: 'Compare movies on Netflix, Prime Video, Disney+, Apple TV, BBC iPlayer, Shudder, and Sky.',
    tag: '26 Markets',
    tone: 'green',
  },
  {
    key: 'stats',
    href: '/stats',
    title: 'Cinema data report',
    text: 'Live benchmarks comparing streaming catalog sizes across 26 markets and runtime trends by decade.',
    tag: 'Dataset',
    tone: 'neutral',
  },
];

export function HomeBottomShowcase({
  visuals,
  totalStudios,
  totalThemes,
}: HomeBottomShowcaseProps) {
  const streamingSpotlights = visuals?.streamingSpotlights || {};
  const providerLogos = visuals?.providerLogosBySlug || {};
  const studioSpotlights = visuals?.studioSpotlights || {};
  const studioLogos = visuals?.studioLogosBySlug || {};
  const themeSpotlights = visuals?.themeSpotlights || {};
  const directoryCards = visuals?.directoryCards || {};
  const streamingMiniLogos = visuals?.streamingMiniLogos || [];

  return (
    <div className="space-y-8 pb-10 pt-3 sm:space-y-10 sm:pb-14 sm:pt-5">
      {/* 1. Licensed Streaming Catalogs by Country (4 Visual Spotlights + 16 Logo-Anchored Chips) */}
      <section
        aria-labelledby="home-streaming-country-heading"
        className="mx-auto w-full max-w-[90rem] px-4 sm:px-6 lg:px-8"
      >
        <div className="rounded-xl border border-border/80 bg-card/55 p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-border/70 pb-4">
            <div>
              <p className="eyebrow mb-1.5">Regional streaming</p>
              <h2
                id="home-streaming-country-heading"
                className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl"
              >
                Licensed Streaming Catalogs by Country
              </h2>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                Verified regional catalogs across the US, UK, Canada, Australia, Europe, Japan &amp; South Korea
              </p>
            </div>
            <Link
              href="/streaming"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/80 px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
            >
              <span>All platforms</span>
              <DiagonalArrow className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Top 4 Featured Tier-1 Streaming Spotlight Cards */}
          <HubGridMotion className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STREAMING_SPOTLIGHTS.map((item) => {
              const v = streamingSpotlights[item.key];
              const logoUrl = v?.logoUrl || providerLogos[item.platformSlug] || null;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  data-hub-card="true"
                  className="hub-card group flex flex-col overflow-hidden"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/65 bg-muted/60">
                    {v?.backdropUrl ? (
                      <Image
                        src={v.backdropUrl}
                        alt={v.featuredTitle ? `${item.label} — featuring ${v.featuredTitle}` : item.label}
                        fill
                        sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 25vw"
                        className="object-cover saturate-[0.92] transition-[transform,filter] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035] group-hover:saturate-100 motion-reduce:transform-none"
                      />
                    ) : (
                      <MinimalFrameFallback label={item.regionCode} />
                    )}
                    {v?.backdropUrl ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/72 via-black/15 to-black/10"
                      />
                    ) : null}
                    <span className="absolute right-2.5 top-2.5 z-10 rounded-md border border-white/25 bg-[#141512]/90 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F7F6F3] shadow-xs">
                      {item.regionCode}
                    </span>
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-end gap-2.5">
                      {logoUrl ? (
                        <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-white/25 bg-[#fbfaf7] shadow-xs ring-1 ring-black/20">
                          <Image src={logoUrl} alt={`${item.label} logo`} fill sizes="36px" className="object-cover" />
                        </div>
                      ) : null}
                      {v?.featuredTitle ? (
                        <p className="min-w-0 truncate text-[11px] font-medium text-white/85 drop-shadow-xs">
                          {v.featuredTitle}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-4 py-3.5">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold tracking-[-0.02em] text-foreground transition-colors group-hover:text-primary sm:text-[0.95rem]">
                        {item.label}
                      </h3>
                      <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                    </div>
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/75 bg-background/70 text-muted-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary">
                      <DiagonalArrow className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </HubGridMotion>

          {/* Remaining 16 Regional Territory Chips with Official Platform Icons */}
          <div className="mt-5 flex flex-wrap gap-2 border-t border-border/60 pt-5">
            {STREAMING_CHIPS.map((guide) => {
              const logoUrl = providerLogos[guide.platformSlug] || null;
              return (
                <Link
                  key={guide.href}
                  href={guide.href}
                  prefetch={false}
                  className="hub-card group inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground sm:text-[13px]"
                >
                  {logoUrl ? (
                    <span className="relative h-5 w-5 shrink-0 overflow-hidden rounded border border-border/70 bg-[#fbfaf7]">
                      <Image src={logoUrl} alt="" fill sizes="20px" className="object-cover" />
                    </span>
                  ) : null}
                  <span className="transition-colors group-hover:text-primary">{guide.label}</span>
                  <span className="rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                    {guide.code}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Iconic Film Studios & Curated Movie Themes (Dual Visual Showcase) */}
      <section
        aria-label="Film studios and curated movie themes"
        className="mx-auto w-full max-w-[90rem] px-4 sm:px-6 lg:px-8"
      >
        <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
          {/* Left Panel: Iconic Film Studios */}
          <div className="flex flex-col rounded-xl border border-border/80 bg-card/55 p-5 sm:p-6">
            <div className="mb-5 flex items-end justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <p className="eyebrow mb-1">Production houses</p>
                <h2 className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">
                  Iconic Film Studios
                </h2>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                  US · Europe · Asia
                </p>
              </div>
              <Link
                href="/studios"
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/80 px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary"
              >
                <span>All {totalStudios}</span>
                <DiagonalArrow className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* 2x2 Visual Studio Cards */}
            <HubGridMotion className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {STUDIO_SPOTLIGHTS.map((studio) => {
                const v = studioSpotlights[studio.slug];
                const logoUrl = v?.logoUrl || studioLogos[studio.slug] || null;
                return (
                  <Link
                    key={studio.slug}
                    href={`/studio/${studio.slug}`}
                    prefetch={false}
                    data-hub-card="true"
                    className="hub-card group flex flex-col overflow-hidden"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/65 bg-muted/60">
                      {v?.backdropUrl ? (
                        <Image
                          src={v.backdropUrl}
                          alt={v.featuredTitle ? `${studio.label} — featuring ${v.featuredTitle}` : studio.label}
                          fill
                          sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 24vw"
                          className="object-cover saturate-[0.92] transition-[transform,filter] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035] group-hover:saturate-100 motion-reduce:transform-none"
                        />
                      ) : (
                        <MinimalFrameFallback label={studio.label} />
                      )}
                      {v?.backdropUrl ? (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/72 via-black/15 to-black/10"
                        />
                      ) : null}
                      <span className="absolute right-2.5 top-2.5 z-10 rounded-md border border-white/25 bg-[#141512]/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#F7F6F3] shadow-xs">
                        {studio.country}
                      </span>
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-end justify-between gap-2">
                        {logoUrl ? (
                          <div className="inline-flex h-9 items-center justify-center rounded-md border border-black/10 bg-[#fbfaf7] px-2.5 py-1 shadow-xs">
                            <Image
                              src={logoUrl}
                              alt={`${studio.label} logo`}
                              width={120}
                              height={28}
                              sizes="120px"
                              className="h-6 w-auto max-w-[7.25rem] object-contain"
                            />
                          </div>
                        ) : (
                          <span className="rounded-md border border-white/20 bg-black/70 px-2 py-1 font-mono text-[11px] font-semibold text-white">
                            {studio.label}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold tracking-[-0.02em] text-foreground transition-colors group-hover:text-primary">
                          {studio.label}
                        </h3>
                        {v?.featuredTitle ? (
                          <p className="truncate text-[11px] text-muted-foreground">
                            Featuring {v.featuredTitle}
                          </p>
                        ) : null}
                      </div>
                      <DiagonalArrow className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                  </Link>
                );
              })}
            </HubGridMotion>

            {/* Remaining 12 Enriched Studio Chips */}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-border/60 pt-4">
              {STUDIO_CHIPS.map((studio) => {
                const logoUrl = studioLogos[studio.slug] || null;
                return (
                  <Link
                    key={studio.slug}
                    href={`/studio/${studio.slug}`}
                    prefetch={false}
                    className="hub-card group inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground"
                  >
                    {logoUrl ? (
                      <span className="inline-flex h-5 items-center justify-center rounded border border-black/10 bg-[#fbfaf7] px-1">
                        <Image
                          src={logoUrl}
                          alt=""
                          width={40}
                          height={16}
                          sizes="40px"
                          className="h-3.5 w-auto max-w-[2.25rem] object-contain"
                        />
                      </span>
                    ) : (
                      <span className="rounded bg-muted/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-muted-foreground">
                        {studio.code}
                      </span>
                    )}
                    <span className="transition-colors group-hover:text-primary">{studio.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Curated Movie Themes */}
          <div className="flex flex-col rounded-xl border border-border/80 bg-card/55 p-5 sm:p-6">
            <div className="mb-5 flex items-end justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <p className="eyebrow mb-1">Mood &amp; tropes</p>
                <h2 className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">
                  Curated Movie Themes
                </h2>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                  Story tropes &amp; subgenres
                </p>
              </div>
              <Link
                href="/themes"
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background/80 px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary"
              >
                <span>All {totalThemes}</span>
                <DiagonalArrow className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* 2x2 Visual Theme Cards */}
            <HubGridMotion className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {THEME_SPOTLIGHTS.map((theme) => {
                const v = themeSpotlights[theme.slug];
                return (
                  <Link
                    key={theme.slug}
                    href={`/theme/${theme.slug}`}
                    prefetch={false}
                    data-hub-card="true"
                    className="hub-card group flex flex-col overflow-hidden"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/65 bg-muted/60">
                      {v?.backdropUrl ? (
                        <Image
                          src={v.backdropUrl}
                          alt={v.featuredTitle ? `${theme.label} — featuring ${v.featuredTitle}` : theme.label}
                          fill
                          sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 24vw"
                          className="object-cover saturate-[0.92] transition-[transform,filter] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035] group-hover:saturate-100 motion-reduce:transform-none"
                        />
                      ) : (
                        <MinimalFrameFallback label={theme.tag} />
                      )}
                      {v?.backdropUrl ? (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/72 via-black/15 to-black/10"
                        />
                      ) : null}
                      <span
                        className={`absolute right-2.5 top-2.5 z-10 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] shadow-xs ${TAG_TONE_CLASSES[theme.tone]}`}
                      >
                        {theme.tag}
                      </span>
                      {v?.featuredTitle ? (
                        <p className="absolute bottom-2.5 left-2.5 right-2.5 z-10 truncate text-[11px] font-medium text-white/85 drop-shadow-xs">
                          Featuring {v.featuredTitle}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                      <h3 className="truncate text-sm font-semibold tracking-[-0.02em] text-foreground transition-colors group-hover:text-primary">
                        {theme.label}
                      </h3>
                      <DiagonalArrow className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                  </Link>
                );
              })}
            </HubGridMotion>

            {/* Remaining 12 Pastel-Tagged Theme Chips */}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-border/60 pt-4">
              {THEME_CHIPS.map((theme) => (
                <Link
                  key={theme.slug}
                  href={`/theme/${theme.slug}`}
                  prefetch={false}
                  className="hub-card group inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-foreground"
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_TONE_CLASSES[theme.tone]}`}
                  />
                  <span className="transition-colors group-hover:text-primary">{theme.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Explore MovieFlix — 10-Card Visual Editorial Discovery Grid */}
      <section
        aria-labelledby="home-explore-directory-heading"
        className="mx-auto w-full max-w-[90rem] px-4 sm:px-6 lg:px-8"
      >
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-t border-border/75 pt-8">
          <div>
            <p className="eyebrow mb-1.5">Curated guides &amp; tools</p>
            <h2
              id="home-explore-directory-heading"
              className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl"
            >
              More ways to explore MovieFlix
            </h2>
          </div>
          <Link
            href="/movies"
            prefetch={false}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-card/80 px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary/45 hover:text-primary sm:text-sm"
          >
            <span>All movies catalog</span>
            <DiagonalArrow className="h-3.5 w-3.5" />
          </Link>
        </div>

        <HubGridMotion className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-5">
          {DIRECTORY_CARDS.map((item) => {
            const v = directoryCards[item.key];
            const isStats = item.key === 'stats' && !v?.backdropUrl;
            const isTonightFan = item.key === 'tonight' && (v?.posterStrip?.length || 0) >= 3;
            const isStreamingCard = item.key === 'streaming';

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                data-hub-card="true"
                className="hub-card group flex h-full flex-col overflow-hidden"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/65 bg-muted/60">
                  {isStats ? (
                    <DataReportIllustration />
                  ) : isTonightFan ? (
                    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#EAE5DC] dark:bg-[#1A1B17]">
                      <svg
                        viewBox="0 0 320 180"
                        fill="none"
                        aria-hidden="true"
                        className="absolute inset-0 h-full w-full text-foreground/[0.06]"
                      >
                        <line x1="0" y1="90" x2="320" y2="90" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
                        <line x1="160" y1="0" x2="160" y2="180" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
                      </svg>
                      <div className="relative z-10 flex items-center justify-center pt-3">
                        <div className="relative h-24 w-16 -rotate-8 overflow-hidden rounded-md border border-white/25 bg-muted shadow-xs transition-transform duration-300 group-hover:-translate-x-1 group-hover:-rotate-12">
                          <Image src={v.posterStrip[1]} alt="" fill sizes="64px" className="object-cover" />
                        </div>
                        <div className="relative z-20 -mx-3 h-28 w-[4.75rem] -translate-y-1 overflow-hidden rounded-md border border-white/35 bg-muted shadow-sm transition-transform duration-300 group-hover:-translate-y-2">
                          <Image src={v.posterStrip[0]} alt="" fill sizes="76px" className="object-cover" />
                        </div>
                        <div className="relative h-24 w-16 rotate-8 overflow-hidden rounded-md border border-white/25 bg-muted shadow-xs transition-transform duration-300 group-hover:translate-x-1 group-hover:rotate-12">
                          <Image src={v.posterStrip[2]} alt="" fill sizes="64px" className="object-cover" />
                        </div>
                      </div>
                    </div>
                  ) : v?.backdropUrl ? (
                    <>
                      <Image
                        src={v.backdropUrl}
                        alt={v.featuredTitle ? `${item.title} — featuring ${v.featuredTitle}` : item.title}
                        fill
                        sizes="(max-width: 639px) 100vw, (max-width: 1023px) 33vw, 20vw"
                        className="object-cover saturate-[0.92] transition-[transform,filter] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04] group-hover:saturate-100 motion-reduce:transform-none"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/10"
                      />
                    </>
                  ) : (
                    <MinimalFrameFallback label={item.tag} />
                  )}

                  <span
                    className={`absolute right-2.5 top-2.5 z-10 inline-flex items-center rounded-full border px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] shadow-xs ${TAG_TONE_CLASSES[item.tone]}`}
                  >
                    {item.tag}
                  </span>

                  {isStreamingCard && streamingMiniLogos.length > 0 ? (
                    <div className="absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1.5">
                      {streamingMiniLogos.slice(0, 3).map((logo, idx) => (
                        <span
                          key={`${logo}-${idx}`}
                          className="relative h-6 w-6 overflow-hidden rounded border border-white/30 bg-[#fbfaf7] shadow-xs"
                        >
                          <Image src={logo} alt="" fill sizes="24px" className="object-cover" />
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <h3 className="text-sm font-semibold tracking-[-0.02em] text-foreground transition-colors group-hover:text-primary sm:text-[0.95rem]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-muted-foreground">
                    {item.text}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/55 pt-3 text-[11px] font-mono text-muted-foreground">
                    <span className="transition-colors group-hover:text-primary">Explore</span>
                    <DiagonalArrow className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                </div>
              </Link>
            );
          })}
        </HubGridMotion>
      </section>
    </div>
  );
}
