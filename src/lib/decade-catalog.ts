import type { MovieFaqItem } from './movie-aeo';

export interface DecadeCatalogItem {
  slug: string;
  label: string;
  shortLabel: string;
  startYear: number;
  endYear: number;
  description: string;
  editorialIntro: string;
}

export const DECADE_CATALOG: DecadeCatalogItem[] = [
  {
    slug: '2020s',
    label: '2020s Movies',
    shortLabel: '2020s',
    startYear: 2020,
    endYear: 2029,
    description:
      'Explore the best movies of the 2020s with official YouTube trailers, cast guides, ratings, and licensed streaming options across global cinema.',
    editorialIntro:
      'From theatrical blockbusters and prestige horror to international streaming breakouts, explore standout films released between 2020 and 2029.',
  },
  {
    slug: '2010s',
    label: '2010s Movies',
    shortLabel: '2010s',
    startYear: 2010,
    endYear: 2019,
    description:
      'Discover top movies of the 2010s (2010–2019) ranked by popularity and audience score, complete with official trailers, cast credits, and streaming guides.',
    editorialIntro:
      'Revisit defining 2010s cinema—modern sci-fi landmarks, acclaimed indie thrillers, animated classics, and franchise peaks from 2010 through 2019.',
  },
  {
    slug: '2000s',
    label: '2000s Movies',
    shortLabel: '2000s',
    startYear: 2000,
    endYear: 2009,
    description:
      'Browse the best 2000s movies (2000–2009) with official trailers, synopses, full cast lists, and licensed streaming or rental options.',
    editorialIntro:
      'Explore early-21st-century essentials from 2000 to 2009—fantasy epics, gritty crime dramas, cult comedies, and global festival favorites.',
  },
  {
    slug: '1990s',
    label: '1990s Movies',
    shortLabel: '1990s',
    startYear: 1990,
    endYear: 1999,
    description:
      'Explore iconic 90s movies (1990–1999) with official trailers, director and cast guides, and licensed streaming availability.',
    editorialIntro:
      'Celebrate 1990s cinema from 1990 to 1999—defining crime classics, golden-age sci-fi action, independent breakthroughs, and unforgettable thrillers.',
  },
  {
    slug: '1980s',
    label: '1980s Movies',
    shortLabel: '1980s',
    startYear: 1980,
    endYear: 1989,
    description:
      'Discover classic 80s movies (1980–1989) featuring official trailers, synopses, cast filmographies, and licensed streaming guides.',
    editorialIntro:
      'Step back into 1980s cinema—iconic adventure franchises, synth-scored sci-fi, practical-effects horror, and timeless coming-of-age stories.',
  },
  {
    slug: '1970s',
    label: '1970s Movies',
    shortLabel: '1970s',
    startYear: 1970,
    endYear: 1979,
    description:
      'Browse essential 1970s movies (1970–1979) with trailers, cast credits, and official streaming or rental availability.',
    editorialIntro:
      'Explore New Hollywood masterpieces, classic paranoid thrillers, international auteur cinema, and foundational horror from 1970 to 1979.',
  },
  {
    slug: '1960s',
    label: '1960s Movies',
    shortLabel: '1960s',
    startYear: 1960,
    endYear: 1969,
    description:
      'Explore classic 1960s films (1960–1969) including European New Wave, Japanese classics, suspense thrillers, and studio epics.',
    editorialIntro:
      'Discover landmark 1960s cinema spanning French New Wave, Italian neorealism, classic spy adventures, and groundbreaking psychological thrillers.',
  },
  {
    slug: '1950s',
    label: '1950s Movies',
    shortLabel: '1950s',
    startYear: 1950,
    endYear: 1959,
    description:
      'Browse golden-age 1950s movies (1950–1959) with cast guides, synopses, trailers, and licensed streaming or rental options.',
    editorialIntro:
      'Experience 1950s cinema from 1950 to 1959—classic film noir, widescreen epics, Hitchcock suspense, and timeless Japanese samurai dramas.',
  },
];

export function getDecadeCatalogItem(slug: string): DecadeCatalogItem | undefined {
  return DECADE_CATALOG.find((item) => item.slug === slug);
}

export function getDecadeYears(item: DecadeCatalogItem, maxYear = new Date().getUTCFullYear()): number[] {
  const upper = Math.min(item.endYear, maxYear);
  const years: number[] = [];
  for (let y = upper; y >= item.startYear; y -= 1) {
    years.push(y);
  }
  return years;
}

export function buildDecadeFaqs(
  item: DecadeCatalogItem,
  total: number,
  highlights: string[],
): MovieFaqItem[] {
  const sample = highlights.slice(0, 3).join(', ');
  return [
    {
      question: `What are the most popular ${item.shortLabel} movies on MovieFlix?`,
      answer: sample
        ? `Standout ${item.shortLabel} titles include ${sample}, drawn from ${total.toLocaleString('en-US')} published films released between ${item.startYear} and ${item.endYear}.`
        : `MovieFlix catalogs ${total.toLocaleString('en-US')} quality-verified films from ${item.startYear} to ${item.endYear} with official trailers and streaming guides.`,
    },
    {
      question: `How can I sort ${item.shortLabel} movies by highest audience rating?`,
      answer: `Use the Popular vs. Top Rated toggle at the top of this ${item.shortLabel} guide to switch between widely discovered favorites and highly rated classics with 50+ audience votes.`,
    },
    {
      question: `Can I browse individual release years inside the ${item.shortLabel}?`,
      answer: `Yes—use the year quick links below to open dedicated annual archives from ${item.startYear} through ${Math.min(item.endYear, new Date().getUTCFullYear())}.`,
    },
  ];
}
