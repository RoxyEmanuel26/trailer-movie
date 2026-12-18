import type { MovieFaqItem } from './movie-aeo';
import type { RelatedGuideLink } from './programmatic-guides';

export type RuntimeGuideSlug =
  | 'under-90-minutes'
  | 'under-2-hours'
  | 'over-150-minutes'
  | 'pg-13'
  | 'r-rated'
  | 'family-friendly';

export interface RuntimeGuideConfig {
  slug: RuntimeGuideSlug;
  path: string;
  eyebrow: string;
  title: string;
  metaTitle: string;
  description: string;
  metaDescription: string;
  minRuntimeMinutes?: number;
  maxRuntimeMinutes?: number;
  mpaaRatings?: string[];
  genreSlug?: string;
  runtimeLabel: string;
  filterLabel: string;
  relatedLinks: RelatedGuideLink[];
  buildFaqs: (total: number, highlights: string[]) => MovieFaqItem[];
}

export const RUNTIME_GUIDES: Record<RuntimeGuideSlug, RuntimeGuideConfig> = {
  'under-90-minutes': {
    slug: 'under-90-minutes',
    path: '/movies/under-90-minutes',
    eyebrow: 'Quick watch guide',
    title: 'Best movies under 90 minutes',
    metaTitle: 'Best Movies Under 90 Minutes & Trailers',
    description:
      'Tightly paced feature films between 60 and 90 minutes long for a weeknight watch without the three-hour commitment. Ranked by audience popularity with official trailers and regional streaming guides.',
    metaDescription:
      'Best feature movies under 90 minutes (60–90 min) with official trailers, audience ratings, cast credits, and licensed streaming guides.',
    minRuntimeMinutes: 60,
    maxRuntimeMinutes: 90,
    runtimeLabel: '60–90 minutes',
    filterLabel: 'Short films (<60m) excluded',
    relatedLinks: [
      { href: '/movies/under-2-hours', label: 'Movies under 2 hours' },
      { href: '/movies/over-150-minutes', label: 'Epic movies over 2.5 hours' },
      { href: '/movies/pg-13', label: 'Best PG-13 movies' },
      { href: '/movies/family-friendly', label: 'Family-friendly movies' },
      { href: '/in-theaters', label: 'Now playing in theaters' },
      { href: '/tonight', label: '30-sec movie night picker' },
    ],
    buildFaqs: (total, highlights) => [
      {
        question: 'How many feature movies under 90 minutes are tracked?',
        answer: `MovieFlix currently catalogs ${total.toLocaleString('en-US')} feature-length movies running between 60 and 90 minutes, filtering out short films under an hour so every pick is a complete feature.`,
      },
      ...(highlights.length > 0
        ? [
            {
              question: 'What are the most popular movies under 90 minutes right now?',
              answer: `Popular quick-watch feature films in this guide include ${highlights.slice(0, 3).join(', ')}. Open any card above to preview its official trailer and compare licensed streaming availability.`,
            },
          ]
        : []),
      {
        question: 'Why does this guide start at 60 minutes instead of listing short films?',
        answer:
          'Viewers searching for movies under 90 minutes usually want a compact full-length film for movie night rather than 10-minute shorts. Setting a 60-minute floor keeps the lineup focused on genuine feature films.',
      },
    ],
  },
  'under-2-hours': {
    slug: 'under-2-hours',
    path: '/movies/under-2-hours',
    eyebrow: 'Runtime guide',
    title: 'Best movies under 2 hours',
    metaTitle: 'Best Movies Under 2 Hours & Trailers',
    description:
      'Complete feature films running between 60 and 120 minutes, from crisp thrillers and sci-fi standouts to comedies and dramas. Browse official trailers, ratings, cast profiles, and streaming availability.',
    metaDescription:
      'Best feature movies under 2 hours (60–120 min) ranked by popularity with official trailers, audience ratings, and licensed streaming guides.',
    minRuntimeMinutes: 60,
    maxRuntimeMinutes: 120,
    runtimeLabel: '60–120 minutes',
    filterLabel: 'Short films (<60m) excluded',
    relatedLinks: [
      { href: '/movies/under-90-minutes', label: 'Movies under 90 minutes' },
      { href: '/movies/over-150-minutes', label: 'Epic movies over 2.5 hours' },
      { href: '/movies/r-rated', label: 'Best R-rated movies' },
      { href: '/popular/top-rated', label: 'Top rated movies' },
      { href: '/streaming', label: 'Browse by streaming service' },
      { href: '/collections', label: 'Franchise watch orders' },
    ],
    buildFaqs: (total, highlights) => [
      {
        question: 'How many feature films under 2 hours are listed here?',
        answer: `MovieFlix currently indexes ${total.toLocaleString('en-US')} feature films running between 60 and 120 minutes, sorted by audience popularity.`,
      },
      ...(highlights.length > 0
        ? [
            {
              question: 'Which movies under 2 hours are most popular?',
              answer: `Standout films under two hours include ${highlights.slice(0, 3).join(', ')}. Click any title to preview its official trailer and compare licensed streaming, rental, and purchase platforms.`,
            },
          ]
        : []),
    ],
  },
  'over-150-minutes': {
    slug: 'over-150-minutes',
    path: '/movies/over-150-minutes',
    eyebrow: 'Epic cinema guide',
    title: 'Best epic movies over 2.5 hours',
    metaTitle: 'Best Epic Movies Over 2.5 Hours & Trailers',
    description:
      'Sweeping theatrical epics, sci-fi sagas, historical dramas, and director cuts running 150 minutes or longer. Compare official trailers, runtimes, audience ratings, and licensed regional streaming.',
    metaDescription:
      'Best long & epic movies over 2.5 hours (150+ min) ranked by popularity with official YouTube trailers, ratings, and licensed streaming guides.',
    minRuntimeMinutes: 150,
    runtimeLabel: '150+ minutes (2h 30m+)',
    filterLabel: 'Full-length theatrical epics',
    relatedLinks: [
      { href: '/movies/under-90-minutes', label: 'Movies under 90 minutes' },
      { href: '/movies/under-2-hours', label: 'Movies under 2 hours' },
      { href: '/popular/highest-grossing', label: 'Highest-grossing movies' },
      { href: '/popular/top-rated', label: 'Top rated movies' },
      { href: '/collections', label: 'Franchise watch orders' },
      { href: '/stats', label: 'Movie runtime stats by decade' },
    ],
    buildFaqs: (total, highlights) => [
      {
        question: 'How many movies over 2.5 hours are in the catalog?',
        answer: `MovieFlix tracks ${total.toLocaleString('en-US')} feature films running 150 minutes (2 hours 30 minutes) or longer, ranked by audience interest.`,
      },
      ...(highlights.length > 0
        ? [
            {
              question: 'What are the most popular epic movies over 150 minutes?',
              answer: `Top long-runtime standouts include ${highlights.slice(0, 3).join(', ')}. Open any movie page to preview the official trailer, full cast, and streaming options.`,
            },
          ]
        : []),
    ],
  },
  'pg-13': {
    slug: 'pg-13',
    path: '/movies/pg-13',
    eyebrow: 'Age rating guide · PG-13',
    title: 'Best PG-13 movies',
    metaTitle: 'Best PG-13 Movies: Trailers & Streaming',
    description:
      'Crowd-pleasing PG-13 blockbusters, sci-fi adventures, superhero hits, and teen-friendly thrillers. Browse official YouTube trailers, audience ratings, runtimes, and licensed streaming catalogs.',
    metaDescription:
      'Top PG-13 rated movies ranked by popularity: action, sci-fi, fantasy & family blockbusters with official trailers, ratings & streaming guides.',
    mpaaRatings: ['PG-13'],
    runtimeLabel: 'MPAA PG-13',
    filterLabel: 'Verified PG-13 certification',
    relatedLinks: [
      { href: '/movies/family-friendly', label: 'Family-friendly movies (G & PG)' },
      { href: '/movies/r-rated', label: 'Best R-rated movies' },
      { href: '/in-theaters', label: 'Now playing in theaters' },
      { href: '/popular/highest-grossing', label: 'Highest-grossing box office' },
      { href: '/streaming/disney-plus/in/us', label: 'Disney+ US catalog' },
      { href: '/streaming/netflix/in/us', label: 'Netflix US catalog' },
    ],
    buildFaqs: (total, highlights) => [
      {
        question: 'How many PG-13 movies are verified in this guide?',
        answer: `This guide tracks ${total.toLocaleString('en-US')} movies carrying an official US MPAA PG-13 certification, ranked by global audience popularity.`,
      },
      ...(highlights.length > 0
        ? [
            {
              question: 'What are the most popular PG-13 movies right now?',
              answer: `Leading PG-13 picks currently include ${highlights.slice(0, 3).join(', ')}. Open any title to preview its official trailer and verify streaming availability in your country.`,
            },
          ]
        : []),
      {
        question: 'Are PG-13 ratings equivalent to UK 12A or European age ratings?',
        answer:
          'Generally yes. A US PG-13 certification roughly corresponds to 12A or 12 in the UK and Ireland, FSK 12 in Germany, and M or PG in Australia, though local classification boards evaluate each release independently.',
      },
    ],
  },
  'r-rated': {
    slug: 'r-rated',
    path: '/movies/r-rated',
    eyebrow: 'Age rating guide · Rated R',
    title: 'Best R-rated movies',
    metaTitle: 'Best R-Rated Movies: Trailers & Streaming',
    description:
      'Unfiltered R-rated action thrillers, prestige dramas, horror standouts, and dark comedies for mature audiences. Preview official trailers, ratings, runtimes, and licensed regional streaming options.',
    metaDescription:
      'Best R-rated movies for mature audiences: horror, crime, action & acclaimed dramas with official trailers, audience scores & streaming guides.',
    mpaaRatings: ['R'],
    runtimeLabel: 'MPAA Rated R',
    filterLabel: 'Verified R certification',
    relatedLinks: [
      { href: '/movies/pg-13', label: 'Best PG-13 movies' },
      { href: '/genre/horror', label: 'Horror movies' },
      { href: '/genre/thriller', label: 'Thriller movies' },
      { href: '/studio/a24', label: 'A24 movies' },
      { href: '/streaming/max/in/us', label: 'Max US catalog' },
      { href: '/streaming/netflix/in/uk', label: 'Netflix UK catalog' },
    ],
    buildFaqs: (total, highlights) => [
      {
        question: 'How many R-rated movies are listed here?',
        answer: `MovieFlix tracks ${total.toLocaleString('en-US')} verified R-rated films across action, horror, crime, thriller, and prestige drama.`,
      },
      ...(highlights.length > 0
        ? [
            {
              question: 'Which R-rated movies are most popular right now?',
              answer: `Top R-rated movies currently include ${highlights.slice(0, 3).join(', ')}. Click any card to preview the official trailer and compare licensed streaming options.`,
            },
          ]
        : []),
    ],
  },
  'family-friendly': {
    slug: 'family-friendly',
    path: '/movies/family-friendly',
    eyebrow: 'All-ages guide · G & PG',
    title: 'Best family-friendly movies',
    metaTitle: 'Best Family-Friendly Movies (G & PG)',
    description:
      'All-ages animated adventures, heartwarming comedies, and classic G and PG rated films the whole household can enjoy together. Complete with official trailers, runtimes, and licensed streaming guides.',
    metaDescription:
      'Best G & PG family-friendly movies for movie night: Pixar, Disney, Studio Ghibli & all-ages hits with official trailers & streaming guides.',
    mpaaRatings: ['G', 'PG'],
    runtimeLabel: 'MPAA G & PG',
    filterLabel: 'All-ages G & PG certifications',
    relatedLinks: [
      { href: '/movies/pg-13', label: 'Best PG-13 movies' },
      { href: '/studio/pixar', label: 'Pixar movies' },
      { href: '/studio/studio-ghibli', label: 'Studio Ghibli movies' },
      { href: '/studio/illumination', label: 'Illumination movies' },
      { href: '/streaming/disney-plus', label: 'Disney+ movies' },
      { href: '/movies/under-90-minutes', label: 'Quick movies under 90 min' },
    ],
    buildFaqs: (total, highlights) => [
      {
        question: 'What qualifies as a family-friendly movie in this guide?',
        answer: `Every title in this guide (${total.toLocaleString('en-US')} films total) carries an official US G or PG certification, making it straightforward to pick an all-ages film for family movie night.`,
      },
      ...(highlights.length > 0
        ? [
            {
              question: 'What are the most popular family-friendly movies right now?',
              answer: `Favorite G and PG picks include ${highlights.slice(0, 3).join(', ')}. Open any movie to preview its official YouTube trailer, runtime, and streaming platforms.`,
            },
          ]
        : []),
    ],
  },
};
