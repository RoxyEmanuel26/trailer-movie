import { absoluteUrl, canonicalUrl, normalizeMetaDescription, organizationSchemaId, siteConfig } from './site-config';
import { getTmdbImageUrl } from './tmdb-image-loader';

export function extractCatalogPageNumber(path: string): number {
  const page = new URL(path, 'https://movieflix.invalid').searchParams.get('page');
  if (page && /^[1-9]\d*$/.test(page)) return Number(page);
  return 1;
}

/** A CMS override for page one must not collapse every paginated URL into it. */
export function catalogMetadataCanonical(candidate: string | null | undefined, path: string) {
  return extractCatalogPageNumber(path) > 1
    ? absoluteUrl(path)
    : canonicalUrl(candidate, path);
}

export function paginatedMetadataTitle(title: string, path: string) {
  const page = extractCatalogPageNumber(path);
  if (page <= 1) return title;
  return new RegExp(`\\bPage\\s+${page}\\b`, 'i').test(title) ? title : `${title} — Page ${page}`;
}

export function paginatedMetadataDescription(description: string, path: string) {
  const page = extractCatalogPageNumber(path);
  if (page <= 1) return description;
  if (new RegExp(`\\bPage\\s+${page}\\b`, 'i').test(description)) return description;
  return normalizeMetaDescription(`Page ${page}: ${description}`, description);
}

/**
 * Builds a crisp SERP-friendly movie page title (`<= 48` chars before ` | MovieFlix`,
 * staying within Google's 60-character display budget) emphasizing official trailer &
 * licensed catalog intent while avoiding piracy phrasing.
 */
export function buildWatchMetaTitle(
  rawTitle: string,
  year?: number | null,
  options: { isUpcoming?: boolean } = {},
): string {
  const title = rawTitle.replace(/\s+/g, ' ').trim();
  const yearPart = year ? ` (${year})` : '';
  const baseLen = title.length + yearPart.length;
  if (options.isUpcoming) {
    if (baseLen <= 23) {
      return `${title}${yearPart} Trailer & Release Date`;
    }
    if (baseLen <= 31) {
      return `${title}${yearPart} Official Trailer`;
    }
    return `${title}${yearPart} Trailer`;
  }
  if (baseLen <= 21) {
    return `${title}${yearPart} Trailer, Cast & Streaming`;
  }
  if (baseLen <= 32) {
    return `${title}${yearPart} Trailer & Cast`;
  }
  if (baseLen <= 39) {
    return `${title}${yearPart} Trailer`;
  }
  return `${title}${yearPart}`;
}

/**
 * Shared E-E-A-T Organization JSON-LD node used consistently on homepage and info pages.
 */
export function buildOrganizationJsonLd() {
  const handle = siteConfig.twitterHandle?.replace(/^@/, '').trim();
  const sameAs = handle ? [`https://x.com/${handle}`] : [];
  return {
    '@type': 'Organization',
    '@id': organizationSchemaId(),
    name: siteConfig.name,
    url: siteConfig.url,
    description: siteConfig.description,
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl('/brand/movieflix-icon-512.png'),
      width: 512,
      height: 512,
    },
    publishingPrinciples: absoluteUrl('/methodology'),
    correctionsPolicy: absoluteUrl('/contact'),
    actionableFeedbackPolicy: absoluteUrl('/dmca'),
    knowsAbout: [
      'Movies',
      'Official Film Trailers',
      'Cinema',
      'Licensed Streaming Availability',
      'Movie Franchises & Watch Orders',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      url: absoluteUrl('/contact'),
      ...(siteConfig.contactEmail ? { email: siteConfig.contactEmail } : {}),
    },
    ...(siteConfig.contactEmail ? { email: siteConfig.contactEmail } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

/**
 * Shared SpeakableSpecification node for Google Assistant / AI Overviews passage extraction.
 */
export function buildSpeakableJsonLd(
  selectors: string[] = ['h1', '[data-speakable="summary"]'],
) {
  return {
    '@type': 'SpeakableSpecification',
    cssSelector: selectors,
  };
}

/**
 * Removes standalone `@context` when embedding a schema node inside a JSON-LD `@graph`.
 */
export function stripJsonLdContext<T extends Record<string, unknown>>(
  node: T | null | undefined,
): Omit<T, '@context'> | null {
  if (!node) return null;
  const copy = { ...node };
  delete copy['@context'];
  return copy;
}

export function socialImage(image: string | null | undefined, alt: string) {
  if (!image) return { url: absoluteUrl('/opengraph-image'), width: 1200, height: 630, alt };
  if (image.endsWith('/opengraph-image')) {
    return { url: canonicalUrl(image, '/opengraph-image'), width: 1200, height: 630, alt };
  }
  // Artwork is not necessarily a 1200x630 crop. Do not advertise invented
  // dimensions to social crawlers, or download unbounded TMDB originals.
  return { url: getTmdbImageUrl(image, 1280), alt };
}
