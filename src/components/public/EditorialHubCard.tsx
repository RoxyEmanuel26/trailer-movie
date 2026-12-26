import Image from 'next/image';
import Link from 'next/link';

export type HubTagTone = 'neutral' | 'warm' | 'blue' | 'green' | 'amber';

export interface EditorialHubCardProps {
  href: string;
  title: string;
  subtitle?: string;
  description?: string;
  count?: number;
  countSingular?: string;
  countPlural?: string;
  backdropUrl?: string | null;
  posterStrip?: string[];
  logoUrl?: string | null;
  logoVariant?: 'square' | 'plate';
  monogramText?: string;
  indexBadge?: string;
  watermarkText?: string;
  tag?: {
    label: string;
    tone?: HubTagTone;
  };
  featuredTitle?: string | null;
  headingLevel?: 'h2' | 'h3';
  priority?: boolean;
  featuredSpan?: boolean;
  className?: string;
}

const TAG_TONE_CLASSES: Record<HubTagTone, string> = {
  neutral:
    'border-black/10 bg-[#F7F6F3]/92 text-[#2F3437] dark:border-white/15 dark:bg-[#1E1F1B]/90 dark:text-[#E6E3DC]',
  warm:
    'border-[#9F2F2D]/20 bg-[#FDEBEC]/95 text-[#9F2F2D] dark:border-[#F4B4B3]/25 dark:bg-[#381B1B]/92 dark:text-[#F5B7B6]',
  blue:
    'border-[#1F6C9F]/20 bg-[#E1F3FE]/95 text-[#1F6C9F] dark:border-[#A9D7F5]/25 dark:bg-[#162C3B]/92 dark:text-[#AED9F5]',
  green:
    'border-[#346538]/20 bg-[#EDF3EC]/95 text-[#346538] dark:border-[#B3D9B6]/25 dark:bg-[#182E1C]/92 dark:text-[#B6DCB9]',
  amber:
    'border-[#956400]/20 bg-[#FBF3DB]/95 text-[#956400] dark:border-[#F0D38C]/25 dark:bg-[#332712]/92 dark:text-[#F0D38C]',
};

/**
 * Custom geometric diagonal arrow SVG (1.75px crisp stroke) for utilitarian editorial cards.
 */
function DiagonalArrowIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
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

/**
 * Architectural warm-monochrome SVG placeholder rendered whenever a card does not yet have
 * a TMDB backdrop or custom artwork in `public/hubs/...`.
 */
function ArchitecturalFramePlaceholder({
  label,
}: {
  label: string;
}) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#EAE5DC] dark:bg-[#1D1E1A]">
      <svg
        viewBox="0 0 320 180"
        fill="none"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full text-foreground/[0.07]"
      >
        <rect x="20" y="20" width="280" height="140" stroke="currentColor" strokeWidth="1" />
        <line x1="20" y1="90" x2="300" y2="90" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="160" y1="20" x2="160" y2="160" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
        <circle cx="160" cy="90" r="34" stroke="currentColor" strokeWidth="1" />
      </svg>
      <span className="relative z-10 rounded-md border border-border/80 bg-card/90 px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

function buildMonogram(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'MF';
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export function EditorialHubCard({
  href,
  title,
  subtitle,
  description,
  count,
  countSingular = 'movie',
  countPlural = 'movies',
  backdropUrl,
  posterStrip = [],
  logoUrl,
  logoVariant = 'square',
  monogramText,
  indexBadge,
  watermarkText,
  tag,
  featuredTitle,
  headingLevel = 'h2',
  priority = false,
  featuredSpan = false,
  className = '',
}: EditorialHubCardProps) {
  const Heading = headingLevel;
  const fallbackMonogram = monogramText || indexBadge || watermarkText || buildMonogram(title);
  const tagClass = tag ? TAG_TONE_CLASSES[tag.tone || 'neutral'] : '';
  const hasPosterStrip = posterStrip.length > 0;
  const aspectClass = featuredSpan ? 'aspect-[16/8.6]' : 'aspect-[16/9]';

  return (
    <Link
      href={href}
      prefetch={false}
      data-hub-card="true"
      className={`hub-card group flex h-full flex-col overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${className}`}
    >
      {/* Visual 16:9 Cinema Frame */}
      <div className={`relative w-full overflow-hidden border-b border-border/70 bg-muted/60 ${aspectClass}`}>
        {backdropUrl ? (
          <Image
            src={backdropUrl}
            alt={featuredTitle ? `${title} — featuring ${featuredTitle}` : `${title} movies`}
            fill
            preload={priority}
            fetchPriority={priority ? 'high' : undefined}
            sizes={
              featuredSpan
                ? '(max-width: 639px) 100vw, (max-width: 1023px) 100vw, 50vw'
                : '(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw'
            }
            className="object-cover saturate-[0.92] transition-[transform,filter] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035] group-hover:saturate-100 motion-reduce:transform-none"
          />
        ) : (
          <ArchitecturalFramePlaceholder label={fallbackMonogram} />
        )}

        {/* Subtle editorial scrim along the lower edge for crisp contrast over photography */}
        {backdropUrl ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/72 via-black/15 to-black/10"
          />
        ) : null}

        {/* Top-left editorial index / ISO code badge */}
        {indexBadge ? (
          <span className="absolute left-3 top-3 z-10 inline-flex items-center rounded-md border border-white/15 bg-black/65 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur-xs">
            {indexBadge}
          </span>
        ) : null}

        {/* Top-right muted pastel semantic tag */}
        {tag ? (
          <span
            className={`absolute right-3 top-3 z-10 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] backdrop-blur-xs ${tagClass}`}
          >
            {tag.label}
          </span>
        ) : null}

        {/* Bottom-left visual anchor: Streaming square logo, Studio wordmark plate, or Editorial year numeral */}
        <div className="absolute bottom-3 left-3 right-3 z-10 flex items-end justify-between gap-3">
          <div className="min-w-0">
            {logoUrl && logoVariant === 'square' ? (
              <div className="relative h-11 w-11 overflow-hidden rounded-lg border border-white/25 bg-[#fbfaf7] shadow-xs ring-1 ring-black/20">
                <Image
                  src={logoUrl}
                  alt={`${title} official logo`}
                  fill
                  sizes="44px"
                  className="object-cover"
                />
              </div>
            ) : logoUrl && logoVariant === 'plate' ? (
              <div className="inline-flex h-9 items-center justify-center rounded-lg border border-black/10 bg-[#fbfaf7]/95 px-2.5 py-1.5 shadow-xs">
                <Image
                  src={logoUrl}
                  alt={`${title} studio logo`}
                  width={120}
                  height={32}
                  sizes="120px"
                  className="h-6 w-auto max-w-[7.5rem] object-contain"
                />
              </div>
            ) : watermarkText ? (
              <span className="block font-mono text-3xl font-semibold leading-none tracking-[-0.05em] text-white drop-shadow-xs sm:text-4xl">
                {watermarkText}
              </span>
            ) : monogramText && !backdropUrl ? null : monogramText ? (
              <span className="inline-flex h-9 items-center rounded-lg border border-white/20 bg-black/65 px-2.5 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-white backdrop-blur-xs">
                {monogramText}
              </span>
            ) : null}

            {featuredTitle && !watermarkText && !hasPosterStrip ? (
              <p className="mt-2 truncate text-[11px] font-medium text-white/85 drop-shadow-xs">
                Featuring {featuredTitle}
              </p>
            ) : null}
          </div>

          {/* Mini 3-poster overlap strip for Hero Bento charts */}
          {hasPosterStrip ? (
            <div className="flex shrink-0 items-end -space-x-2.5" aria-hidden="true">
              {posterStrip.slice(0, 3).map((poster, pIdx) => (
                <div
                  key={`${poster}-${pIdx}`}
                  className="relative h-14 w-9 overflow-hidden rounded-md border border-white/30 bg-muted shadow-xs transition-transform duration-300 group-hover:-translate-y-0.5 sm:h-16 sm:w-11"
                  style={{ zIndex: 3 - pIdx }}
                >
                  <Image
                    src={poster}
                    alt=""
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Generous Editorial Body */}
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="min-w-0">
          <Heading className="text-lg font-semibold leading-snug tracking-[-0.025em] text-foreground transition-colors group-hover:text-primary sm:text-[1.2rem]">
            {title}
          </Heading>
          {subtitle ? (
            <p className="mt-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
          {description ? (
            <p className="mt-2.5 line-clamp-2 text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>

        {/* Crisp Footer Bar */}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/60 pt-4 text-xs">
          {typeof count === 'number' ? (
            <span className="font-mono font-medium tabular-nums text-foreground/90">
              {count.toLocaleString('en-US')} {count === 1 ? countSingular : countPlural}
            </span>
          ) : (
            <span className="font-mono text-muted-foreground">Explore guide</span>
          )}
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/75 bg-background/70 text-muted-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary">
            <DiagonalArrowIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
