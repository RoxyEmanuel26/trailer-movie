import type { MovieFaqItem } from './movie-aeo';

export type UpcomingRegionFilter = 'all' | 'us' | 'europe' | 'asia';

export interface UpcomingRegionConfig {
  slug: UpcomingRegionFilter;
  label: string;
  countryCodes: string[];
}

export const UPCOMING_REGIONS: Record<UpcomingRegionFilter, UpcomingRegionConfig> = {
  all: {
    slug: 'all',
    label: 'Global',
    countryCodes: [],
  },
  us: {
    slug: 'us',
    label: 'US & Hollywood',
    countryCodes: ['US', 'CA'],
  },
  europe: {
    slug: 'europe',
    label: 'Europe',
    countryCodes: ['GB', 'FR', 'DE', 'ES', 'IT', 'SE', 'NO', 'DK', 'BE', 'NL', 'IE', 'PL'],
  },
  asia: {
    slug: 'asia',
    label: 'Asia',
    countryCodes: ['JP', 'KR', 'IN', 'ID', 'HK', 'TW', 'TH', 'PH', 'CN', 'SG', 'MY'],
  },
};

export function parseUpcomingRegion(raw: string | string[] | undefined): UpcomingRegionFilter {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  if (value === 'us' || value === 'europe' || value === 'asia') return value;
  return 'all';
}

export function isUpcomingReleaseDate(
  releaseDate: Date | string | null | undefined,
  now = new Date(),
): boolean {
  if (!releaseDate) return false;
  const parsed = releaseDate instanceof Date ? releaseDate : new Date(releaseDate);
  if (!Number.isFinite(parsed.getTime())) return false;
  return parsed.getTime() > now.getTime();
}

export function formatReleaseCountdown(
  releaseDate: Date | string | null | undefined,
  now = new Date(),
): string | null {
  if (!releaseDate) return null;
  const parsed = releaseDate instanceof Date ? releaseDate : new Date(releaseDate);
  if (!Number.isFinite(parsed.getTime())) return null;
  const diffMs = parsed.getTime() - now.getTime();
  if (diffMs <= 0) return null;

  const days = Math.ceil(diffMs / 86_400_000);
  if (days <= 1) return 'Releases tomorrow';
  if (days <= 13) return `In ${days} days`;
  if (days <= 59) {
    const weeks = Math.round(days / 7);
    return `In ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
  }
  const months = Math.max(2, Math.round(days / 30));
  return `In ${months} months`;
}

export function formatUpcomingDateShort(releaseDate: Date | string | null | undefined): string | null {
  if (!releaseDate) return null;
  const parsed = releaseDate instanceof Date ? releaseDate : new Date(releaseDate);
  if (!Number.isFinite(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export const UPCOMING_MONTH_SLUGS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;

export type UpcomingMonthSlug = (typeof UPCOMING_MONTH_SLUGS)[number];

export function getUpcomingMonthSlug(monthNumber: number): UpcomingMonthSlug | null {
  if (!Number.isSafeInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) return null;
  return UPCOMING_MONTH_SLUGS[monthNumber - 1] ?? null;
}

export function parseUpcomingMonthSlug(raw: string): number | null {
  const idx = UPCOMING_MONTH_SLUGS.indexOf(raw.trim().toLowerCase() as UpcomingMonthSlug);
  return idx >= 0 ? idx + 1 : null;
}

export function formatUpcomingMonthName(monthNumber: number): string {
  const slug = getUpcomingMonthSlug(monthNumber);
  if (!slug) return '';
  return slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function upcomingMonthPath(year: number, monthNumber: number): string {
  const slug = getUpcomingMonthSlug(monthNumber);
  return slug ? `/upcoming/${year}/${slug}` : `/upcoming/${year}`;
}

export function buildUpcomingHubFaqs(input: {
  total: number;
  year?: number | null;
  monthLabel?: string | null;
  highlights: string[];
}): MovieFaqItem[] {
  const scopeLabel = input.monthLabel && input.year
    ? `upcoming ${input.monthLabel} ${input.year} movies`
    : input.year
      ? `upcoming ${input.year} movies`
      : 'upcoming movies';
  const topList = input.highlights.slice(0, 4).join(', ');
  return [
    {
      question:
        input.monthLabel && input.year
          ? `How many confirmed movies release in ${input.monthLabel} ${input.year}?`
          : input.year
            ? `How many confirmed ${input.year} movies already have official trailers?`
            : 'When are upcoming movies added to this release calendar?',
      answer:
        input.monthLabel && input.year
          ? `MovieFlix currently tracks ${input.total.toLocaleString('en-US')} confirmed theatrical and streaming releases scheduled for ${input.monthLabel} ${input.year}, each paired with an official YouTube trailer and cast list.`
          : input.year
            ? `MovieFlix currently tracks ${input.total.toLocaleString('en-US')} confirmed ${input.year} releases with official YouTube trailers, artwork, synopses, and cast lists.`
            : `MovieFlix tracks ${input.total.toLocaleString('en-US')} confirmed releases within the next 18 months. Titles appear here once studios publish an official YouTube trailer and theatrical schedule, filtering out rumors and placeholder dates.`,
    },
    ...(topList
      ? [
          {
            question:
              input.monthLabel && input.year
                ? `What are the biggest ${input.monthLabel} ${input.year} movie releases?`
                : input.year
                  ? `What are the most anticipated ${input.year} movie trailers right now?`
                  : 'What are the most anticipated upcoming movie trailers right now?',
            answer: `Top anticipated ${scopeLabel} across the US, UK, Europe, and Asia include ${topList}. Open any title to preview its official trailer and track its release countdown.`,
          },
        ]
      : []),
    {
      question: 'Do theatrical release dates differ between the US, Europe, and Asia?',
      answer:
        'Yes. Studios frequently stagger international cinema debuts by a few days or weeks across North America, Europe, and Asia. Dates shown reflect primary global theatrical schedules and update automatically as distributors confirm releases.',
    },
  ];
}
