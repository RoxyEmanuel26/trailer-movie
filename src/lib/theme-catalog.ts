import type { MovieFaqItem } from './movie-aeo';

export type ThemeCategory = 'mind-bending' | 'horror-thriller' | 'true-stories' | 'action-world' | 'seasonal-favorites';

export interface ThemeCatalogItem {
  slug: string;
  label: string;
  title: string;
  category: ThemeCategory;
  keywordTmdbIds: number[];
  keywordNames: string[];
  tagline: string;
  description: string;
}

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
  'mind-bending': 'Mind-Bending Sci-Fi & Mystery',
  'horror-thriller': 'Horror & Dark Thrillers',
  'true-stories': 'True Stories, Books & Prestige',
  'action-world': 'Action, Crime & World Cinema',
  'seasonal-favorites': 'Seasonal & Crowd Favorites',
};

export const THEME_CATALOG: ThemeCatalogItem[] = [
  // Seasonal & Crowd Favorites
  {
    slug: 'christmas',
    label: 'Christmas Movies',
    title: 'Best Christmas & Holiday Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [207317],
    keywordNames: ['christmas'],
    tagline: 'Cozy holiday classics, festive comedies, and winter family favorites.',
    description:
      'Browse the best Christmas and holiday movies with official trailers, runtimes, ratings, and licensed streaming guides this festive season.',
  },
  {
    slug: 'coming-of-age',
    label: 'Coming-of-Age Movies',
    title: 'Best Coming-of-Age Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [10683],
    keywordNames: ['coming of age'],
    tagline: 'Heartfelt stories about growing up, first love, and self-discovery.',
    description:
      'Explore standout coming-of-age movies from Hollywood, Europe, and Asia complete with official trailers, casts, and streaming guides.',
  },
  {
    slug: 'dark-comedy',
    label: 'Dark Comedy Movies',
    title: 'Best Dark Comedy Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [10123],
    keywordNames: ['dark comedy'],
    tagline: 'Razor-sharp satire, wicked twists, and pitch-black laughs.',
    description:
      'Discover top dark comedy movies with trailers, cast credits, audience scores, and licensed streaming availability.',
  },
  {
    slug: 'sports',
    label: 'Sports Movies',
    title: 'Best Sports Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [6075],
    keywordNames: ['sports'],
    tagline: 'Underdog triumphs, championship rivalries, and inspiring athletic dramas.',
    description:
      'Watch trailers and browse the best sports movies ranked by popularity with runtimes, ratings, and streaming platforms.',
  },
  {
    slug: 'musical',
    label: 'Musical Movies',
    title: 'Best Musical Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [4344],
    keywordNames: ['musical'],
    tagline: 'Showstopping song-and-dance spectacles and modern movie musicals.',
    description:
      'Explore musical movies with official trailers, soundtracks, casts, runtimes, and streaming availability.',
  },
  {
    slug: 'superhero',
    label: 'Superhero Movies',
    title: 'Best Superhero Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [9715],
    keywordNames: ['superhero'],
    tagline: 'Comic-book blockbusters, origin stories, and multiversal crossovers.',
    description:
      'Browse top superhero movies with official trailers, release years, runtimes, cast lists, and streaming platforms.',
  },

  // Mind-Bending Sci-Fi & Mystery
  {
    slug: 'time-travel',
    label: 'Time Travel Movies',
    title: 'Best Time Travel Movies',
    category: 'mind-bending',
    keywordTmdbIds: [4379],
    keywordNames: ['time travel'],
    tagline: 'Paradoxes, time loops, and mind-bending journeys across eras.',
    description:
      'Discover the best time travel movies with verified official trailers, synopses, ratings, and licensed streaming guides.',
  },
  {
    slug: 'plot-twist',
    label: 'Plot Twist Movies',
    title: 'Best Plot Twist Movies',
    category: 'mind-bending',
    keywordTmdbIds: [275311],
    keywordNames: ['plot twist'],
    tagline: 'Shocking reveals and unpredictable endings you will not see coming.',
    description:
      'Explore mind-bending plot twist movies with official trailers, cast lists, audience scores, and streaming options.',
  },
  {
    slug: 'dystopian',
    label: 'Dystopian Movies',
    title: 'Best Dystopian & Future-World Movies',
    category: 'mind-bending',
    keywordTmdbIds: [4565],
    keywordNames: ['dystopia'],
    tagline: 'Authoritarian futures, rebel uprisings, and high-stakes survival worlds.',
    description:
      'Browse top dystopian sci-fi movies complete with official trailers, runtimes, ratings, and licensed streaming availability.',
  },
  {
    slug: 'cyberpunk',
    label: 'Cyberpunk Movies',
    title: 'Best Cyberpunk Movies',
    category: 'mind-bending',
    keywordTmdbIds: [12190],
    keywordNames: ['cyberpunk'],
    tagline: 'Neon-lit megacities, rogue AI, and high-tech noir cinema.',
    description:
      'Discover cyberpunk sci-fi and anime movies with official trailers, directors, casts, and streaming platforms.',
  },
  {
    slug: 'space',
    label: 'Space Movies',
    title: 'Best Space & Interstellar Movies',
    category: 'mind-bending',
    keywordTmdbIds: [9882],
    keywordNames: ['space'],
    tagline: 'Deep-space expeditions, astronaut survival, and cosmic mysteries.',
    description:
      'Explore the best space movies complete with trailers, cast credits, runtimes, and streaming availability.',
  },
  {
    slug: 'alien',
    label: 'Alien Movies',
    title: 'Best Alien & First Contact Movies',
    category: 'mind-bending',
    keywordTmdbIds: [9951],
    keywordNames: ['alien'],
    tagline: 'Extraterrestrial invasions, sci-fi horror, and mysterious first encounters.',
    description:
      'Browse alien and extraterrestrial sci-fi movies with official trailers, audience ratings, and streaming guides.',
  },
  {
    slug: 'post-apocalyptic',
    label: 'Post-Apocalyptic Movies',
    title: 'Best Post-Apocalyptic Movies',
    category: 'mind-bending',
    keywordTmdbIds: [359337],
    keywordNames: ['post-apocalyptic'],
    tagline: 'Wasteland survival epics set after the fall of civilization.',
    description:
      'Watch trailers and discover post-apocalyptic survival films with ratings, runtimes, and streaming platforms.',
  },
  {
    slug: 'murder-mystery',
    label: 'Murder Mystery Movies',
    title: 'Best Murder Mystery & Whodunit Movies',
    category: 'mind-bending',
    keywordTmdbIds: [207046, 703],
    keywordNames: ['murder mystery', 'detective'],
    tagline: 'Clever detectives, locked-room puzzles, and gripping whodunit thrillers.',
    description:
      'Explore murder mystery and detective movies complete with official trailers, casts, ratings, and licensed streaming guides.',
  },
  {
    slug: 'conspiracy',
    label: 'Conspiracy Movies',
    title: 'Best Conspiracy Thriller Movies',
    category: 'mind-bending',
    keywordTmdbIds: [10410],
    keywordNames: ['conspiracy'],
    tagline: 'Cover-ups, whistleblowers, and paranoid political & corporate thrillers.',
    description:
      'Discover conspiracy thriller movies with verified trailers, synopses, casts, and streaming availability.',
  },

  // Horror & Dark Thrillers
  {
    slug: 'found-footage',
    label: 'Found Footage Movies',
    title: 'Best Found Footage Horror Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [163053],
    keywordNames: ['found footage'],
    tagline: 'Raw handheld terror, mockumentary nightmares, and screenlife thrillers.',
    description:
      'Browse verified found footage horror movies with official trailers, ratings, runtimes, and licensed streaming guides.',
  },
  {
    slug: 'psychological-thriller',
    label: 'Psychological Thriller Movies',
    title: 'Best Psychological Thriller Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [12565],
    keywordNames: ['psychological thriller'],
    tagline: 'Unreliable narrators, slow-burn dread, and razor-edge mind games.',
    description:
      'Explore top psychological thriller movies with trailers, cast credits, audience scores, and licensed streaming availability.',
  },
  {
    slug: 'serial-killer',
    label: 'Serial Killer Movies',
    title: 'Best Serial Killer & Crime Thriller Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [10714],
    keywordNames: ['serial killer'],
    tagline: 'Chilling manhunts, criminal profilers, and dark investigative thrillers.',
    description:
      'Discover serial killer thrillers and crime dramas with official trailers, casts, ratings, and streaming platforms.',
  },
  {
    slug: 'slasher',
    label: 'Slasher Movies',
    title: 'Best Slasher Horror Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [12339],
    keywordNames: ['slasher'],
    tagline: 'Masked killers, final girls, and relentless late-night horror thrills.',
    description:
      'Browse classic and modern slasher horror movies with official trailers, runtimes, ratings, and licensed streaming options.',
  },
  {
    slug: 'ghost',
    label: 'Ghost Movies',
    title: 'Best Ghost & Haunted House Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [162846],
    keywordNames: ['ghost'],
    tagline: 'Haunted estates, restless spirits, and spine-tingling supernatural horror.',
    description:
      'Watch trailers and discover ghost movies from Hollywood, Europe, and Asia complete with ratings and streaming guides.',
  },
  {
    slug: 'supernatural',
    label: 'Supernatural Movies',
    title: 'Best Supernatural Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [6152],
    keywordNames: ['supernatural'],
    tagline: 'Paranormal mysteries, dark curses, and otherworldly forces.',
    description:
      'Explore supernatural horror and fantasy movies with official trailers, cast lists, and streaming availability.',
  },
  {
    slug: 'zombie',
    label: 'Zombie Movies',
    title: 'Best Zombie & Outbreak Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [12377],
    keywordNames: ['zombie'],
    tagline: 'Viral apocalypses, relentless hordes, and intense survival horror.',
    description:
      'Browse the best zombie movies across the US, South Korea, Japan, and Europe with trailers and streaming options.',
  },
  {
    slug: 'vampire',
    label: 'Vampire Movies',
    title: 'Best Vampire Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [3133],
    keywordNames: ['vampire'],
    tagline: 'Gothic horror, midnight action, and modern blood-soaked thrillers.',
    description:
      'Discover vampire movies complete with official trailers, audience scores, casts, and licensed streaming guides.',
  },
  {
    slug: 'folk-horror',
    label: 'Folk Horror Movies',
    title: 'Best Folk Horror Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [209568],
    keywordNames: ['folk horror'],
    tagline: 'Isolated villages, ancient rituals, and eerie rural nightmares.',
    description:
      'Explore folk horror movies from the UK, Nordics, US, and Asia with official trailers, ratings, and streaming guides.',
  },
  {
    slug: 'monster',
    label: 'Monster Movies',
    title: 'Best Monster & Creature Feature Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [1299],
    keywordNames: ['monster'],
    tagline: 'Terrifying creatures, survival showdowns, and larger-than-life beasts.',
    description:
      'Browse monster movies with verified trailers, runtimes, ratings, and global streaming options.',
  },

  // True Stories, Books & Prestige
  {
    slug: 'based-on-true-story',
    label: 'Based on a True Story',
    title: 'Best Movies Based on a True Story',
    category: 'true-stories',
    keywordTmdbIds: [9672],
    keywordNames: ['based on true story'],
    tagline: 'Unbelievable real-life dramas, historic triumphs, and gripping true events.',
    description:
      'Discover verified movies based on true stories with official trailers, casts, audience scores, and licensed streaming guides.',
  },
  {
    slug: 'based-on-a-book',
    label: 'Based on a Book',
    title: 'Best Movies Based on Books & Novels',
    category: 'true-stories',
    keywordTmdbIds: [818],
    keywordNames: ['based on novel or book'],
    tagline: 'Acclaimed literary adaptations, bestselling thrillers, and epic sagas.',
    description:
      'Explore the best movie adaptations based on novels and books complete with trailers, cast lists, and licensed streaming availability.',
  },
  {
    slug: 'true-crime',
    label: 'True Crime Movies',
    title: 'Best True Crime Movies',
    category: 'true-stories',
    keywordTmdbIds: [33722],
    keywordNames: ['true crime'],
    tagline: 'Real-world investigations, notorious scandals, and courtroom dramas.',
    description:
      'Browse gripping true crime movies with official trailers, ratings, runtimes, and streaming availability.',
  },
  {
    slug: 'world-war-ii',
    label: 'World War II Movies',
    title: 'Best World War II Movies',
    category: 'true-stories',
    keywordTmdbIds: [1956],
    keywordNames: ['world war ii'],
    tagline: 'Epic war dramas, resistance thrillers, and gripping historical stories.',
    description:
      'Discover World War II movies complete with official trailers, directors, casts, and streaming platforms.',
  },

  // Action, Crime & World Cinema
  {
    slug: 'heist',
    label: 'Heist Movies',
    title: 'Best Heist & Bank Robbery Movies',
    category: 'action-world',
    keywordTmdbIds: [10051, 15363],
    keywordNames: ['heist', 'bank robbery'],
    tagline: 'Mastermind crews, impossible vaults, and high-stakes double crosses.',
    description:
      'Explore top heist and bank robbery movies with official trailers, cast lists, ratings, and licensed streaming availability.',
  },
  {
    slug: 'revenge',
    label: 'Revenge Movies',
    title: 'Best Revenge Action & Thriller Movies',
    category: 'action-world',
    keywordTmdbIds: [9748],
    keywordNames: ['revenge'],
    tagline: 'Relentless vengeance thrillers from Hollywood, South Korea, and beyond.',
    description:
      'Browse the best revenge movies complete with trailers, audience ratings, casts, and streaming options.',
  },
  {
    slug: 'survival',
    label: 'Survival Movies',
    title: 'Best Survival Movies',
    category: 'action-world',
    keywordTmdbIds: [10349],
    keywordNames: ['survival'],
    tagline: 'Extreme nature, disaster escapes, and edge-of-your-seat endurance.',
    description:
      'Discover gripping survival movies with official trailers, runtimes, ratings, and licensed streaming guides.',
  },
  {
    slug: 'martial-arts',
    label: 'Martial Arts Movies',
    title: 'Best Martial Arts & Kung Fu Movies',
    category: 'action-world',
    keywordTmdbIds: [779],
    keywordNames: ['martial arts'],
    tagline: 'Hard-hitting choreography from Hong Kong, Japan, Indonesia, and Hollywood.',
    description:
      'Watch trailers and browse the best martial arts movies ranked by popularity with casts and streaming platforms.',
  },
  {
    slug: 'anime',
    label: 'Anime Movies',
    title: 'Best Anime Movies & Japanese Animation',
    category: 'action-world',
    keywordTmdbIds: [210024],
    keywordNames: ['anime'],
    tagline: 'Acclaimed Japanese anime features across fantasy, sci-fi, romance, and action.',
    description:
      'Explore the best anime feature films with official trailers, studios, ratings, and streaming availability.',
  },
  {
    slug: 'spy',
    label: 'Spy & Espionage Movies',
    title: 'Best Spy & Espionage Movies',
    category: 'action-world',
    keywordTmdbIds: [470],
    keywordNames: ['spy'],
    tagline: 'Secret agents, globe-trotting missions, and Cold War & modern intrigue.',
    description:
      'Discover spy and espionage movies complete with official trailers, cast lists, ratings, and streaming guides.',
  },
  {
    slug: 'prison',
    label: 'Prison Movies',
    title: 'Best Prison & Escape Movies',
    category: 'action-world',
    keywordTmdbIds: [378],
    keywordNames: ['prison'],
    tagline: 'Daring breakouts, gritty dramas, and tense survival behind bars.',
    description:
      'Browse prison and escape movies with verified trailers, audience scores, and licensed streaming availability.',
  },
  {
    slug: 'kaiju',
    label: 'Kaiju Movies',
    title: 'Best Kaiju & Giant Monster Movies',
    category: 'action-world',
    keywordTmdbIds: [161791],
    keywordNames: ['kaiju'],
    tagline: 'City-shattering giant monsters from Godzilla classics to modern spectacles.',
    description:
      'Explore kaiju and giant monster movies with official trailers, release dates, ratings, and streaming platforms.',
  },
  {
    slug: 'halloween',
    label: 'Halloween Movies',
    title: 'Best Halloween Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [3335, 10292, 9826],
    keywordNames: ['halloween', 'trick or treat', 'haunted house', 'pumpkin'],
    tagline: 'Spooky October classics, haunted houses, witches, and crowd-pleasing Halloween scares.',
    description:
      'Browse the best Halloween movies for spooky season with official trailers, age ratings, runtimes, and licensed streaming guides.',
  },
  {
    slug: 'cult-classics',
    label: 'Cult Classic Movies',
    title: 'Best Cult Classic Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [12999, 10183],
    keywordNames: ['cult film', 'cult classic', 'midnight movie'],
    tagline: 'Unforgettable midnight movies, genre-bending favorites, and fiercely devoted cinema classics.',
    description:
      'Browse iconic cult classic movies with official trailers, cast credits, audience scores, and licensed regional streaming options.',
  },
  {
    slug: 'feel-good',
    label: 'Feel-Good Movies',
    title: 'Best Feel-Good Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [6054, 18035],
    keywordNames: ['friendship', 'heartwarming', 'uplifting', 'family relationships'],
    tagline: 'Heartwarming comedies, uplifting dramas, and crowd-pleasing comfort films for any evening.',
    description:
      'Browse uplifting feel-good movies with official YouTube trailers, runtimes, cast guides, and licensed streaming options.',
  },
  {
    slug: 'date-night',
    label: 'Date Night Movies',
    title: 'Best Date Night Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [9799, 9840, 128],
    keywordNames: ['romantic comedy', 'romance', 'love triangle', 'blind date'],
    tagline: 'Charming romantic comedies, sharp banter, and crowd-pleasing stories built for two.',
    description:
      'Browse top date night movies and romantic comedies with official trailers, audience ratings, runtimes, and streaming guides.',
  },
  {
    slug: 'disaster',
    label: 'Disaster Movies',
    title: 'Best Disaster Movies',
    category: 'action-world',
    keywordTmdbIds: [10617, 10950],
    keywordNames: ['disaster', 'earthquake', 'asteroid', 'tsunami', 'volcano'],
    tagline: 'High-stakes natural catastrophes, apocalyptic spectacles, and edge-of-your-seat survival epics.',
    description:
      'Browse intense disaster movies with official trailers, cast lists, runtimes, audience scores, and licensed streaming options.',
  },
  {
    slug: 'courtroom-drama',
    label: 'Courtroom & Legal Dramas',
    title: 'Best Courtroom & Legal Movies',
    category: 'true-stories',
    keywordTmdbIds: [10909, 156091, 156174],
    keywordNames: ['lawyer', 'courtroom', 'trial', 'jury', 'legal drama'],
    tagline: 'Razor-sharp cross-examinations, landmark trials, and high-stakes legal thrillers.',
    description:
      'Browse gripping courtroom dramas and legal thrillers with official trailers, casts, ratings, and licensed streaming guides.',
  },
  {
    slug: 'samurai-and-yakuza',
    label: 'Samurai & Yakuza Movies',
    title: 'Best Samurai & Yakuza Movies',
    category: 'action-world',
    keywordTmdbIds: [1462, 1794],
    keywordNames: ['samurai', 'yakuza'],
    tagline: 'Legendary sword epics and gripping Japanese underworld crime cinema.',
    description:
      'Discover samurai and yakuza movies complete with official trailers, directors, casts, and streaming availability.',
  },
  {
    slug: 'post-credits-scenes',
    label: 'Post-Credits Scene Movies',
    title: 'Movies With Post-Credits Scenes',
    category: 'action-world',
    keywordTmdbIds: [179430, 179431],
    keywordNames: ['aftercreditsstinger', 'duringcreditsstinger'],
    tagline: 'Blockbusters, superhero sagas, and thrillers with mid-credits or after-credits stinger scenes.',
    description:
      'Explore movies with confirmed mid-credits and post-credits stinger scenes, official YouTube trailers, runtimes, and licensed streaming guides.',
  },
  {
    slug: 'based-on-video-game',
    label: 'Video Game Movies',
    title: 'Best Video Game Adaptations',
    category: 'action-world',
    keywordTmdbIds: [41645],
    keywordNames: ['based on video game'],
    tagline: 'Big-screen video game adaptations spanning action epics, sci-fi adventures, and animated hits.',
    description:
      'Browse the best movies based on video games with official YouTube trailers, cast credits, audience scores, and streaming platforms.',
  },
  {
    slug: 'thanksgiving',
    label: 'Thanksgiving Movies',
    title: 'Best Thanksgiving Movies',
    category: 'seasonal-favorites',
    keywordTmdbIds: [4543],
    keywordNames: ['thanksgiving'],
    tagline: 'Autumn family comedies, holiday reunions, and seasonal Thanksgiving classics.',
    description:
      'Discover Thanksgiving movies to stream this fall with official trailers, age ratings, runtimes, and licensed regional streaming options.',
  },
  {
    slug: 'valentines-day',
    label: "Valentine's Day Movies",
    title: "Best Valentine's Day Movies",
    category: 'seasonal-favorites',
    keywordTmdbIds: [160404],
    keywordNames: ["valentine's day", 'valentines day'],
    tagline: 'Romantic comedies, classic love stories, and February favorites for Valentine night.',
    description:
      "Explore Valentine's Day movies with official trailers, audience ratings, cast lists, and licensed streaming platforms.",
  },
  {
    slug: 'artificial-intelligence',
    label: 'AI & Robot Movies',
    title: 'Best Artificial Intelligence Movies',
    category: 'mind-bending',
    keywordTmdbIds: [310],
    keywordNames: ['artificial intelligence'],
    tagline: 'Thought-provoking sci-fi thrillers and futuristic dramas exploring sentient machines and AI.',
    description:
      'Browse top artificial intelligence movies with official YouTube trailers, cast profiles, audience scores, and licensed streaming guides.',
  },
  {
    slug: 'shark-movies',
    label: 'Shark & Ocean Survival Movies',
    title: 'Best Shark Movies',
    category: 'horror-thriller',
    keywordTmdbIds: [2988],
    keywordNames: ['shark', 'great white shark', 'shark attack'],
    tagline: 'Deep-water thrillers, summer monster classics, and intense open-ocean survival films.',
    description:
      'Discover the best shark movies and ocean survival thrillers with official trailers, runtimes, ratings, and licensed streaming guides.',
  },
  {
    slug: 'biopic',
    label: 'Biopic Movies',
    title: 'Best Biopic & Biographical Movies',
    category: 'true-stories',
    keywordTmdbIds: [5565],
    keywordNames: ['biography'],
    tagline: 'Oscar-winning life stories, music legends, historical pioneers, and gripping real-world portraits.',
    description:
      'Browse acclaimed biopic and biographical movies with official trailers, cast credits, audience ratings, and regional streaming options.',
  },
];

const THEME_BY_SLUG = new Map(THEME_CATALOG.map((item) => [item.slug, item]));
const THEME_BY_TMDB_ID = new Map<number, ThemeCatalogItem>();
const THEME_BY_KEYWORD_NAME = new Map<string, ThemeCatalogItem>();

for (const theme of THEME_CATALOG) {
  for (const id of theme.keywordTmdbIds) {
    if (!THEME_BY_TMDB_ID.has(id)) {
      THEME_BY_TMDB_ID.set(id, theme);
    }
  }
  for (const name of theme.keywordNames) {
    const norm = name.trim().toLowerCase();
    if (!THEME_BY_KEYWORD_NAME.has(norm)) {
      THEME_BY_KEYWORD_NAME.set(norm, theme);
    }
  }
}

export function getThemeBySlug(slug: string): ThemeCatalogItem | null {
  return THEME_BY_SLUG.get(slug.toLowerCase()) || null;
}

/**
 * Returns the timely Tier-1 seasonal theme spotlight for a given UTC month (1..12)
 * so the homepage surfaces high-intent seasonal searches automatically year-round.
 */
export function getSeasonalSpotlightTheme(monthUtc: number = new Date().getUTCMonth() + 1): {
  slug: string;
  label: string;
} {
  if (monthUtc === 12) return { slug: 'christmas', label: 'Christmas Movies' };
  if (monthUtc === 11) return { slug: 'thanksgiving', label: 'Thanksgiving Movies' };
  if (monthUtc === 10) return { slug: 'halloween', label: 'Halloween Movies' };
  if (monthUtc === 2) return { slug: 'valentines-day', label: "Valentine's Movies" };
  if (monthUtc === 6 || monthUtc === 7 || monthUtc === 8) return { slug: 'shark-movies', label: 'Summer Shark Thrillers' };
  if (monthUtc === 3) return { slug: 'biopic', label: 'Award Biopics' };
  return { slug: 'plot-twist', label: 'Plot Twist Movies' };
}

/**
 * Zero-DB static cross-links from each theme category to high-RPM streaming & genre hubs.
 */
export function getThemeCrossLinks(theme: ThemeCatalogItem): Array<{ href: string; label: string }> {
  const byCategory: Record<ThemeCategory, Array<{ href: string; label: string }>> = {
    'horror-thriller': [
      { href: '/genre/horror', label: 'All Horror movies' },
      { href: '/genre/thriller', label: 'All Thriller movies' },
      { href: '/streaming/shudder', label: 'Shudder horror catalog' },
      { href: '/streaming/netflix/horror', label: 'Horror on Netflix' },
    ],
    'mind-bending': [
      { href: '/genre/science-fiction', label: 'Science Fiction movies' },
      { href: '/genre/mystery', label: 'Mystery movies' },
      { href: '/streaming/apple-tv', label: 'Apple TV sci-fi & originals' },
      { href: '/streaming/max', label: 'Movies on Max' },
    ],
    'true-stories': [
      { href: '/genre/drama', label: 'All Drama movies' },
      { href: '/genre/history', label: 'History movies' },
      { href: '/streaming/netflix/in/us', label: 'Netflix US catalog' },
      { href: '/streaming/prime-video/in/uk', label: 'Prime Video UK catalog' },
    ],
    'seasonal-favorites': [
      { href: '/genre/comedy', label: 'All Comedy movies' },
      { href: '/genre/family', label: 'Family movies' },
      { href: '/streaming/disney-plus/in/us', label: 'Disney+ US movies' },
      { href: '/streaming/netflix/in/us', label: 'Netflix US movies' },
    ],
    'action-world': [
      { href: '/genre/action', label: 'All Action movies' },
      { href: '/genre/adventure', label: 'Adventure movies' },
      { href: '/streaming/prime-video/in/us', label: 'Prime Video US catalog' },
      { href: '/streaming/max/in/us', label: 'Max US catalog' },
    ],
  };
  return byCategory[theme.category] || [];
}

export function matchMovieThemes(
  keywords: Array<{ keyword?: { tmdbId?: number | null; name?: string | null } | null }> | null | undefined,
  limit = 3,
): ThemeCatalogItem[] {
  if (!Array.isArray(keywords) || keywords.length === 0) return [];
  const seen = new Set<string>();
  const matched: ThemeCatalogItem[] = [];
  for (const entry of keywords) {
    const kw = entry?.keyword;
    if (!kw) continue;
    const hit =
      (typeof kw.tmdbId === 'number' ? THEME_BY_TMDB_ID.get(kw.tmdbId) : undefined) ||
      (kw.name ? THEME_BY_KEYWORD_NAME.get(kw.name.trim().toLowerCase()) : undefined);
    if (hit && !seen.has(hit.slug)) {
      seen.add(hit.slug);
      matched.push(hit);
      if (matched.length >= limit) break;
    }
  }
  return matched;
}

export function buildThemeFaqs(input: {
  theme: ThemeCatalogItem;
  total: number;
  highlights: string[];
}): MovieFaqItem[] {
  const topList = input.highlights.slice(0, 4).join(', ');
  return [
    {
      question: `How many ${input.theme.label.toLowerCase()} are available on MovieFlix?`,
      answer: `MovieFlix currently features ${input.total.toLocaleString('en-US')} verified ${input.theme.label.toLowerCase()} complete with official YouTube trailers, synopses, runtimes, ratings, and regional streaming options.`,
    },
    ...(topList
      ? [
          {
            question: `What are the top ${input.theme.label.toLowerCase()} to watch right now?`,
            answer: `Popular ${input.theme.label.toLowerCase()} trending on MovieFlix include ${topList}. Click any movie to watch its official trailer and compare licensed streaming availability in the US, Europe, or Asia.`,
          },
        ]
      : []),
    {
      question: `How can I pick a ${input.theme.label.replace(/\s+movies$/i, '').toLowerCase()} movie to watch tonight?`,
      answer: `Browse this curated list ordered by global audience popularity, save favorites to your zero-login Watchlist, or try the MovieFlix What to Watch Tonight swipe picker to narrow down a movie solo or with a partner in 30 seconds.`,
    },
  ];
}
