import { absoluteUrl, canonicalUrl, normalizeMetaDescription, organizationSchemaId, siteConfig, websiteSchemaId } from './site-config';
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
  if (new RegExp(`\\bPage\\s+${page}\\b`, 'i').test(title)) return title;
  const suffix = ` - Page ${page}`;
  if (title.length + suffix.length <= 48) return `${title}${suffix}`;
  const maxBase = Math.max(20, 48 - suffix.length - 1);
  const cut = title.slice(0, maxBase);
  const lastSpace = cut.lastIndexOf(' ');
  const clean = (lastSpace >= 16 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:\-—|]+$/, '');
  return `${clean}…${suffix}`;
}

export function paginatedMetadataDescription(description: string, path: string) {
  const page = extractCatalogPageNumber(path);
  if (page <= 1) return description;
  if (new RegExp(`\\bPage\\s+${page}\\b`, 'i').test(description)) return description;
  return normalizeMetaDescription(`Page ${page}: ${description}`, description);
}

export function stripBrandSuffix(value: string): string {
  return value
    .replace(/\s*(?:\||—|-)\s*MovieFlix\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateTitleWordBoundary(title: string, maxChars: number): string {
  if (title.length <= maxChars) return title;
  const cut = title.slice(0, Math.max(8, maxChars));
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace >= Math.floor(maxChars * 0.55) ? cut.slice(0, lastSpace) : cut)
    .replace(/[\s,;:\-—|]+$/, '')
    .trimEnd();
  return `${trimmed}…`;
}

/**
 * Builds a crisp SERP-friendly movie page title (`<= 48` chars before ` | MovieFlix`,
 * staying strictly within Google's 60-character display budget) emphasizing official
 * trailer & licensed streaming intent while staying 100% Anti-DMCA clean.
 */
export function buildWatchMetaTitle(
  rawTitle: string,
  year?: number | null,
  options: { isUpcoming?: boolean; hasStreaming?: boolean } = {},
): string {
  const title = rawTitle.replace(/\s+/g, ' ').trim();
  const yearPart = year ? ` (${year})` : '';
  const baseLen = title.length + yearPart.length;

  if (options.isUpcoming) {
    if (baseLen <= 24) {
      return `${title}${yearPart}: Trailer & Release Date`;
    }
    if (baseLen <= 32) {
      return `${title}${yearPart}: Trailer & Date`;
    }
    if (baseLen <= 40) {
      return `${title}${yearPart} Trailer`;
    }
    const maxTitleChars = Math.max(12, 48 - yearPart.length - '… Trailer'.length);
    return `${truncateTitleWordBoundary(title, maxTitleChars)}${yearPart} Trailer`;
  }

  const hasStreaming = options.hasStreaming !== false;
  if (baseLen <= 21) {
    return hasStreaming
      ? `${title}${yearPart}: Trailer, Cast & Streaming`
      : `${title}${yearPart}: Trailer, Cast & Reviews`;
  }
  if (baseLen <= 27) {
    return hasStreaming
      ? `${title}${yearPart}: Trailer & Streaming`
      : `${title}${yearPart}: Trailer & Cast`;
  }
  if (baseLen <= 30) {
    return `${title}${yearPart}: Official Trailer`;
  }
  if (baseLen <= 40) {
    return `${title}${yearPart} Trailer`;
  }
  const maxTitleChars = Math.max(12, 48 - yearPart.length - '… Trailer'.length);
  return `${truncateTitleWordBoundary(title, maxTitleChars)}${yearPart} Trailer`;
}

/**
 * Shared E-E-A-T Organization JSON-LD node emitted globally in the public layout
 * so every page's `@id` references (`publisher`, `creator`, `author`) resolve cleanly.
 */
export function buildOrganizationJsonLd() {
  const sameAs = siteConfig.orgSameAs;
  return {
    '@type': 'Organization',
    '@id': organizationSchemaId(),
    name: siteConfig.name,
    alternateName: 'MovieFlix Official Trailer Database',
    url: siteConfig.url,
    description: siteConfig.description,
    foundingDate: '2025',
    knowsLanguage: 'en',
    areaServed: ['US', 'GB', 'CA', 'AU', 'DE', 'FR', 'JP', 'KR'],
    logo: {
      '@type': 'ImageObject',
      '@id': `${siteConfig.url}#logo`,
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
 * Shared global WebSite JSON-LD node with EntryPoint SearchAction.
 */
export function buildWebSiteJsonLd() {
  return {
    '@type': 'WebSite',
    '@id': websiteSchemaId(),
    name: siteConfig.name,
    url: siteConfig.url,
    inLanguage: 'en',
    publisher: { '@id': organizationSchemaId() },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: absoluteUrl('/search?q={search_term_string}'),
      },
      'query-input': 'required name=search_term_string',
    },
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
