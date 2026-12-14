import { matchStreamingCatalogSlug } from './streaming-catalog';
import { getTier1CountryByCode } from './tier1-geo';

export interface MovieFaqItem {
  question: string;
  answer: string;
}

export interface RegionalStreamingSummaryRow {
  countryCode: string;
  countryName: string;
  shortName: string;
  stream: string[];
  rentBuy: string[];
}

export interface MovieAeoInput {
  title: string;
  year: number | null;
  releaseDate: Date | null;
  runtimeMinutes: number | null;
  ageRating: string | null;
  mpaaRating: string | null;
  voteAverage: number | null;
  voteCount: number | null;
  genres: string[];
  directors: string[];
  cast: Array<{ name: string; characterName?: string | null }>;
  countries: string[];
  languages: string[];
  hasActiveTrailer: boolean;
  providerNames: string[];
  keywords?: string[];
  franchises?: Array<{ name: string; slug: string }>;
  relatedTitles?: string[];
  budget?: number | null;
  revenue?: number | null;
  regionalSummary?: RegionalStreamingSummaryRow[];
}

export interface MatchedStreamingPlatformLink {
  name: string;
  slug: string;
}

function normalizeProviderLabel(rawName: string): string {
  const norm = rawName.trim();
  if (/^netflix/i.test(norm)) return 'Netflix';
  if (/mx player/i.test(norm)) return 'Amazon MX Player';
  if (/amazon|prime video/i.test(norm)) return 'Prime Video';
  if (/apple/i.test(norm)) return 'Apple TV';
  if (/disney/i.test(norm)) return 'Disney+';
  if (/google/i.test(norm)) return 'Google Play';
  if (/youtube/i.test(norm)) return 'YouTube';
  if (/hbo|^max$/i.test(norm) && !/maxdome/i.test(norm)) return 'Max';
  if (/hulu/i.test(norm)) return 'Hulu';
  if (/paramount/i.test(norm)) return 'Paramount+';
  if (/peacock/i.test(norm)) return 'Peacock';
  if (/fandango|vudu/i.test(norm)) return 'Fandango at Home';
  if (/rakuten/i.test(norm)) return 'Rakuten TV';
  if (/^sky/i.test(norm)) return 'Sky';
  if (/canal/i.test(norm)) return 'CANAL+';
  if (/hoopla/i.test(norm)) return 'Hoopla';
  if (/vidio/i.test(norm)) return 'Vidio';
  if (/catchplay/i.test(norm)) return 'Catchplay+';
  if (/viu/i.test(norm)) return 'Viu';
  if (/tubi/i.test(norm)) return 'Tubi';
  if (/plex/i.test(norm)) return 'Plex';
  if (/mubi/i.test(norm)) return 'MUBI';
  if (/crunchyroll/i.test(norm)) return 'Crunchyroll';
  return norm;
}

export function extractUniqueProviders(
  links?: Array<{ provider?: { name?: string | null } | null }> | null,
  legacyProviders?: any
): { names: string[]; hubLinks: MatchedStreamingPlatformLink[] } {
  const seen = new Set<string>();
  const names: string[] = [];

  if (Array.isArray(links)) {
    for (const link of links) {
      const raw = link?.provider?.name;
      if (!raw) continue;
      const clean = normalizeProviderLabel(raw);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        names.push(clean);
      }
    }
  }

  if (names.length === 0 && legacyProviders && typeof legacyProviders === 'object') {
    const asArray = (bucket: unknown) => (Array.isArray(bucket) ? bucket : []);
    const buckets = [
      ...asArray(legacyProviders.flatrate),
      ...asArray(legacyProviders.free),
      ...asArray(legacyProviders.ads),
      ...asArray(legacyProviders.rent),
      ...asArray(legacyProviders.buy),
    ];
    for (const item of buckets) {
      if (!item || typeof item !== 'object') continue;
      const raw = (item as { provider_name?: unknown }).provider_name;
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const clean = normalizeProviderLabel(raw);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        names.push(clean);
      }
    }
  }

  const hubLinks: MatchedStreamingPlatformLink[] = [];
  const seenSlugs = new Set<string>();
  for (const name of names) {
    const slug = matchStreamingCatalogSlug(name);
    if (slug && !seenSlugs.has(slug)) {
      seenSlugs.add(slug);
      hubLinks.push({ name, slug });
    }
  }

  return { names, hubLinks };
}

/**
 * Builds deterministic SSR regional streaming rows (Stream vs Digital Rent/Buy)
 * for key Tier-1 markets so AI engines and users see country-split availability
 * without needing client-side dropdown interaction.
 */
export function buildRegionalStreamingSummary(
  links?: Array<{
    countryCode?: string | null;
    accessType?: string | null;
    provider?: { name?: string | null } | null;
  }> | null,
  priorityCountries: readonly string[] = ['US', 'GB', 'CA', 'AU'],
): RegionalStreamingSummaryRow[] {
  if (!Array.isArray(links) || links.length === 0) return [];

  const buckets = new Map<string, { stream: Set<string>; rentBuy: Set<string> }>();
  for (const link of links) {
    const code = link?.countryCode?.trim().toUpperCase();
    const rawName = link?.provider?.name;
    if (!code || !rawName) continue;
    const clean = normalizeProviderLabel(rawName);
    if (!clean) continue;

    let entry = buckets.get(code);
    if (!entry) {
      entry = { stream: new Set(), rentBuy: new Set() };
      buckets.set(code, entry);
    }
    const access = (link.accessType || '').toUpperCase();
    if (access === 'FLATRATE' || access === 'FREE' || access === 'ADS') {
      entry.stream.add(clean);
    } else if (access === 'RENT' || access === 'BUY') {
      entry.rentBuy.add(clean);
    }
  }

  const rows: RegionalStreamingSummaryRow[] = [];
  for (const code of priorityCountries) {
    const entry = buckets.get(code);
    if (!entry || (entry.stream.size === 0 && entry.rentBuy.size === 0)) continue;
    const meta = getTier1CountryByCode(code);
    rows.push({
      countryCode: code,
      countryName: meta?.name || code,
      shortName: meta?.shortName || code,
      stream: Array.from(entry.stream).slice(0, 4),
      rentBuy: Array.from(entry.rentBuy).slice(0, 4),
    });
  }

  return rows;
}

export function detectPostCreditsSignals(keywords?: string[] | null): {
  hasAfterCredits: boolean;
  hasDuringCredits: boolean;
} {
  if (!Array.isArray(keywords) || keywords.length === 0) {
    return { hasAfterCredits: false, hasDuringCredits: false };
  }
  const normalized = new Set(keywords.map((k) => k.trim().toLowerCase()));
  return {
    hasAfterCredits: normalized.has('aftercreditsstinger'),
    hasDuringCredits: normalized.has('duringcreditsstinger'),
  };
}

function formatUsdCompact(amount: number): string {
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${Math.round(amount / 1_000_000)}M`;
  return `$${amount.toLocaleString('en-US')}`;
}

export function formatRuntimeHuman(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m (${minutes} minutes)`;
  if (hours > 0) return `${hours}h (${minutes} minutes)`;
  return `${minutes} minutes`;
}

export function buildMovieQuickFactsAndFaq(input: MovieAeoInput): {
  quickSummary: string;
  faqs: MovieFaqItem[];
  postCreditsLabel: string | null;
} {
  const titleWithYear = input.year ? `${input.title} (${input.year})` : input.title;
  const genrePhrase = input.genres.length > 0 ? input.genres.slice(0, 3).join(', ').toLowerCase() : 'feature';
  const directorPhrase =
    input.directors.length > 0 ? ` directed by ${input.directors.slice(0, 2).join(' and ')}` : '';
  const castNames = input.cast.slice(0, 3).map((c) => c.name);
  const castPhrase = castNames.length > 0 ? `, starring ${castNames.join(', ')}` : '';

  const detailsParts: string[] = [];
  if (input.runtimeMinutes) detailsParts.push(`runs ${input.runtimeMinutes} minutes`);
  const cert = input.ageRating || input.mpaaRating;
  if (cert) detailsParts.push(`carries a ${cert} classification`);
  if (input.voteAverage && input.voteCount) {
    detailsParts.push(
      `holds a ${input.voteAverage.toFixed(1)}/10 audience score across ${input.voteCount.toLocaleString('en-US')} votes`
    );
  }
  if (typeof input.revenue === 'number' && input.revenue >= 1_000_000) {
    detailsParts.push(`grossed ${formatUsdCompact(input.revenue)} worldwide`);
  }

  const regionalRows = input.regionalSummary || [];
  const usRow = regionalRows.find((row) => row.countryCode === 'US');
  const providerSentence =
    usRow && usRow.stream.length > 0
      ? ` MovieFlix is an informational movie guide—in the US, licensed subscription streaming includes ${usRow.stream.slice(0, 3).join(', ')}${usRow.rentBuy.length > 0 ? ` (digital rental/purchase via ${usRow.rentBuy.slice(0, 3).join(', ')})` : ''}, alongside its official YouTube trailer.`
      : input.providerNames.length > 0
        ? ` MovieFlix is an informational movie guide—compare licensed regional streaming, rental, and purchase availability across ${input.providerNames.slice(0, 4).join(', ')}${input.providerNames.length > 4 ? ', and more' : ''}, alongside its official YouTube trailer.`
        : input.hasActiveTrailer
          ? ' Preview the official YouTube trailer and explore complete cast, crew, and release details on MovieFlix.'
          : ' Explore complete cast, crew, and release details on MovieFlix.';

  const secondSentence =
    detailsParts.length > 0 ? ` The film ${detailsParts.join(', ')}.` : '';

  const quickSummary = `${titleWithYear} is a ${genrePhrase} film${directorPhrase}${castPhrase}.${secondSentence}${providerSentence}`;

  const faqs: MovieFaqItem[] = [];

  const isUpcoming = Boolean(input.releaseDate && input.releaseDate.getTime() > Date.now());
  const formattedRelease = input.releaseDate
    ? new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(input.releaseDate)
    : null;

  if (isUpcoming && formattedRelease) {
    faqs.push({
      question: `When does ${input.title} come out in theaters?`,
      answer: `${input.title} is scheduled to release on ${formattedRelease} (regional release dates across the US, Europe, and Asia may vary slightly). You can preview the official trailer above and track cast and streaming updates on MovieFlix.`,
    });
  }

  if (regionalRows.length > 0) {
    const regionalNotes = regionalRows
      .slice(0, 3)
      .map((row) => {
        const parts: string[] = [];
        if (row.stream.length > 0) parts.push(`subscription streaming on ${row.stream.slice(0, 3).join(', ')}`);
        if (row.rentBuy.length > 0) parts.push(`digital rental/purchase on ${row.rentBuy.slice(0, 3).join(', ')}`);
        return `${row.shortName}: ${parts.join('; ')}`;
      })
      .join('. ');
    faqs.push({
      question: `Which official streaming services carry ${titleWithYear}?`,
      answer: `Verified regional listings include ${regionalNotes}. MovieFlix does not host or stream full-length movies—use the country selector on this page to compare licensed subscription, rental, and purchase platforms, or preview the official YouTube trailer above.`,
    });
  } else if (input.providerNames.length > 0) {
    const listed = input.providerNames.slice(0, 6).join(', ');
    faqs.push({
      question: `Which official streaming services carry ${titleWithYear}?`,
      answer: `${input.title} is listed across licensed platforms including ${listed}${input.providerNames.length > 6 ? `, and ${input.providerNames.length - 6} additional services` : ''} depending on your country. MovieFlix does not host or stream full-length movies—use the regional availability selector on this page to compare official subscription, rental, and purchase options, or preview the official YouTube trailer above.`,
    });
  } else if (input.hasActiveTrailer) {
    faqs.push({
      question: `Is there an official trailer for ${titleWithYear}?`,
      answer: isUpcoming && formattedRelease
        ? `Yes. The official YouTube trailer preview for ${input.title} is embedded above ahead of its scheduled ${formattedRelease} release. Licensed streaming and digital rental listings will appear here once announced.`
        : `Yes. You can preview the official YouTube trailer for ${input.title} above. MovieFlix does not host full movies—check back as licensed regional streaming, rental, and purchase listings are updated.`,
    });
  }

  if (input.runtimeMinutes || cert) {
    const runtimeText = input.runtimeMinutes
      ? `${input.title} has a runtime of ${formatRuntimeHuman(input.runtimeMinutes)}`
      : `${input.title}'s exact runtime has not been listed yet`;
    const ratingText = cert
      ? ` and is rated ${cert}`
      : '';
    faqs.push({
      question: `How long is ${input.title} and what is its age rating?`,
      answer: `${runtimeText}${ratingText}. Classification standards can vary by country and release format.`,
    });
  }

  if (input.directors.length > 0 || input.cast.length > 0) {
    const dirPart =
      input.directors.length > 0
        ? `${input.title} was directed by ${input.directors.join(', ')}.`
        : '';
    const actorList = input.cast
      .slice(0, 5)
      .map((c) => (c.characterName ? `${c.name} (${c.characterName})` : c.name))
      .join(', ');
    const castPart = actorList ? ` Key cast members include ${actorList}.` : '';
    faqs.push({
      question: `Who directed and starred in ${input.title}?`,
      answer: `${dirPart}${castPart}`.trim(),
    });
  }

  // Query Fan-Out #1: Factual post-credits / mid-credits scene (only when positively tagged in TMDB keywords)
  const { hasAfterCredits, hasDuringCredits } = detectPostCreditsSignals(input.keywords);
  const postCreditsLabel =
    hasAfterCredits && hasDuringCredits
      ? 'Mid-credits & post-credits scenes'
      : hasAfterCredits
        ? 'Post-credits scene'
        : hasDuringCredits
          ? 'Mid-credits scene'
          : null;

  if (postCreditsLabel) {
    const sceneDescription =
      hasAfterCredits && hasDuringCredits
        ? 'both a mid-credits scene and an after-credits stinger'
        : hasAfterCredits
          ? 'an after-credits scene'
          : 'a mid-credits scene';
    faqs.push({
      question: `Does ${input.title} have a post-credits scene?`,
      answer: `Yes. According to verified TMDB catalog metadata, ${titleWithYear} includes ${sceneDescription}, so stay seated while the credits roll.`,
    });
  }

  // Query Fan-Out #2: Franchise / Watch Order
  if (Array.isArray(input.franchises) && input.franchises.length > 0) {
    const primaryFranchise = input.franchises[0];
    faqs.push({
      question: `Is ${input.title} part of a movie franchise?`,
      answer: `Yes. ${titleWithYear} belongs to the ${primaryFranchise.name} film series. Open the ${primaryFranchise.name} Watch Order guide on MovieFlix to inspect the complete chronological release order and total marathon runtime.`,
    });
  }

  // Query Fan-Out #3: Similar movie recommendations
  if (Array.isArray(input.relatedTitles) && input.relatedTitles.length >= 3) {
    const topSimilar = input.relatedTitles.slice(0, 3).join(', ');
    faqs.push({
      question: `What movies are similar to ${input.title}?`,
      answer: `Viewers who enjoyed ${titleWithYear} often explore ${topSimilar}. Browse the related recommendations section on this page to compare runtimes, ratings, and official trailers.`,
    });
  }

  if (isUpcoming) {
    if (input.countries.length > 0) {
      const originPart = `Production countries for ${input.title} include ${input.countries.join(', ')}${input.languages.length > 0 ? `, with spoken dialogue in ${input.languages.join(', ')}` : ''}.`;
      faqs.push({
        question: `Where was ${input.title} produced?`,
        answer: originPart,
      });
    }
  } else if (input.releaseDate || input.countries.length > 0) {
    const datePart = formattedRelease ? `${input.title} was released on ${formattedRelease}.` : '';
    const originPart =
      input.countries.length > 0
        ? ` Production countries include ${input.countries.join(', ')}${input.languages.length > 0 ? `, with spoken dialogue in ${input.languages.join(', ')}` : ''}.`
        : '';
    const boxOfficePart =
      typeof input.budget === 'number' && input.budget > 0 && typeof input.revenue === 'number' && input.revenue > 0
        ? ` Reported budget: ${formatUsdCompact(input.budget)}; worldwide box office: ${formatUsdCompact(input.revenue)}.`
        : '';
    faqs.push({
      question: `When was ${input.title} released and where was it produced?`,
      answer: `${datePart}${originPart}${boxOfficePart}`.trim(),
    });
  }

  return { quickSummary, faqs, postCreditsLabel };
}

export function buildFaqJsonLd(pageUrl: string, faqs: MovieFaqItem[]) {
  if (!faqs.length) return null;
  return {
    '@type': 'FAQPage',
    '@id': `${pageUrl}#faq`,
    inLanguage: 'en',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}
