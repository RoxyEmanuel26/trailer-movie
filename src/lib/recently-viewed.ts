export interface RecentlyViewedMovie {
  id: string;
  slug: string;
  title: string;
  posterUrl: string | null;
  releaseYear: number | null;
  runtimeMinutes?: number | null;
  voteAverage?: number | null;
  viewedAt: number;
}

export const RECENTLY_VIEWED_STORAGE_KEY = 'movieflix:recently-viewed:v1';
export const RECENTLY_VIEWED_EVENT_NAME = 'movieflix:recently-viewed-updated';
const MAX_RECENTLY_VIEWED = 12;

export function readRecentlyViewed(): RecentlyViewedMovie[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENTLY_VIEWED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentlyViewedMovie =>
          Boolean(item && typeof item.id === 'string' && typeof item.slug === 'string' && typeof item.title === 'string'),
      )
      .slice(0, MAX_RECENTLY_VIEWED);
  } catch {
    return [];
  }
}

export function recordRecentlyViewedMovie(movie: Omit<RecentlyViewedMovie, 'viewedAt'>): void {
  if (typeof window === 'undefined' || !movie.id || !movie.slug) return;
  try {
    const existing = readRecentlyViewed().filter((item) => item.id !== movie.id && item.slug !== movie.slug);
    const next: RecentlyViewedMovie[] = [
      { ...movie, viewedAt: Date.now() },
      ...existing,
    ].slice(0, MAX_RECENTLY_VIEWED);
    window.localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENTLY_VIEWED_EVENT_NAME));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearRecentlyViewed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENTLY_VIEWED_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(RECENTLY_VIEWED_EVENT_NAME));
  } catch {}
}
