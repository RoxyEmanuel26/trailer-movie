import { organizationSchemaId } from './site-config';

export function formatTrailerTitle(
  movieTitle: string,
  rawTrailerTitle?: string | null,
  year?: number | null,
): string {
  const cleanMovie = movieTitle.replace(/\s+/g, ' ').trim();
  const cleanTrailer = (rawTrailerTitle || '').replace(/\s+/g, ' ').trim();
  const yearPart = year ? ` (${year})` : '';

  if (!cleanTrailer) {
    return `${cleanMovie}${yearPart} Official Trailer`;
  }
  if (cleanMovie && cleanTrailer.toLowerCase().includes(cleanMovie.toLowerCase())) {
    return cleanTrailer;
  }
  return `${cleanMovie}${yearPart} — ${cleanTrailer}`;
}

export function formatIsoDurationSeconds(seconds: number | null | undefined): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  let out = 'PT';
  if (hours > 0) out += `${hours}H`;
  if (mins > 0) out += `${mins}M`;
  if (secs > 0 || (hours === 0 && mins === 0)) out += `${secs}S`;
  return out;
}

export function trailerSchema(input: {
  videoId: string | null | undefined;
  title: string;
  description: string;
  movieTitle?: string;
  year?: number | null;
  thumbnailUrl?: string | null;
  publishedDate?: Date | string | null;
  fallbackCreatedAt?: Date | string | null;
  durationSeconds?: number | null;
  isFamilyFriendly?: boolean;
  inLanguage?: string | null;
}) {
  if (!input.videoId || !/^[A-Za-z0-9_-]{11}$/.test(input.videoId)) return undefined;
  // A film's theatrical release date is not its trailer upload date; fall back only
  // to the trailer record's own createdAt timestamp when publishedDate is missing.
  const rawDate = input.publishedDate ?? input.fallbackCreatedAt ?? null;
  const published = rawDate ? new Date(rawDate) : null;
  const isoDuration = formatIsoDurationSeconds(input.durationSeconds);
  const name = input.movieTitle
    ? formatTrailerTitle(input.movieTitle, input.title, input.year)
    : input.title;
  const thumbnailUrl = input.thumbnailUrl?.trim()
    ? input.thumbnailUrl.trim()
    : [
        `https://i.ytimg.com/vi/${input.videoId}/maxresdefault.jpg`,
        `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`,
      ];
  return {
    '@type': 'VideoObject',
    name,
    description: input.description,
    thumbnailUrl,
    contentUrl: `https://www.youtube.com/watch?v=${input.videoId}`,
    embedUrl: `https://www.youtube.com/embed/${input.videoId}`,
    publisher: { '@id': organizationSchemaId() },
    ...(isoDuration ? { duration: isoDuration } : {}),
    ...(typeof input.isFamilyFriendly === 'boolean' ? { isFamilyFriendly: input.isFamilyFriendly } : {}),
    ...(input.inLanguage?.trim() ? { inLanguage: input.inLanguage.trim() } : {}),
    ...(published && Number.isFinite(published.getTime()) ? { uploadDate: published.toISOString() } : {}),
  };
}
