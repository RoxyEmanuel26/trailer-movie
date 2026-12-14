import { MovieService } from '@/lib/services/MovieService';
import { getPopularCatalogItem } from '@/lib/public-catalog';
import { siteConfig } from '@/lib/site-config';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import { prefetchOgArtworkDataUri, renderSafeOgImage, sanitizeOgText } from '@/lib/og-image';

export const alt = 'Popular & Trending Movies on MovieFlix';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 1800;

export default async function PopularModeOpenGraphImage({
  params,
}: {
  params: Promise<{ mode: string }>;
}) {
  const { mode } = await params;
  const item = getPopularCatalogItem(mode);
  const year = new Date().getUTCFullYear();
  const brandName = sanitizeOgText(siteConfig.name, 'MovieFlix');

  const headingByMode: Record<string, string> = {
    trending: `Trending Movies Today (${year})`,
    'most-popular': 'Most Popular Movies',
    'top-rated': 'Top Rated Movies',
    'latest-releases': `Latest Movie Releases (${year})`,
  };
  const eyebrowByMode: Record<string, string> = {
    trending: 'LIVE TMDB TRENDING CHART',
    'most-popular': 'AUDIENCE POPULARITY RANKING',
    'top-rated': 'BAYESIAN TOP RATED LEADERBOARD',
    'latest-releases': 'NEW THEATRICAL & STREAMING RELEASES',
  };

  const heading = sanitizeOgText(headingByMode[mode] || item?.label || 'Popular Movies', 'Popular Movies', 64);
  const eyebrow = sanitizeOgText(eyebrowByMode[mode] || 'MOVIE RANKINGS', 'MOVIE RANKINGS', 48);
  const defaultSubtitle = sanitizeOgText(
    item?.description || 'Explore official YouTube movie trailers, cast credits, and licensed streaming guides.',
    'Official movie trailers, cast credits, and licensed streaming guides.',
    140,
  );

  let subtitle = defaultSubtitle;
  let posterSrc = '';
  let dbError = false;

  try {
    let topMovies: Array<{ title: string; posterUrl: string | null }> = [];
    if (mode === 'trending') {
      const live = await MovieService.getLiveTrendingCatalog('day', 4);
      topMovies = live.movies;
    } else if (mode === 'top-rated') {
      const top = await MovieService.getPublicTopRatedPage(1, 4);
      topMovies = top.data;
    } else if (item) {
      const page = await MovieService.getPublicCatalogPage({
        page: 1,
        itemsPerPage: 4,
        orderBy: item.orderBy,
        ...(mode === 'latest-releases' ? { latestReleasesOnly: true } : {}),
      });
      topMovies = page.data;
    }

    const titles = topMovies
      .map((m) => sanitizeOgText(m.title, ''))
      .filter(Boolean)
      .slice(0, 3)
      .join(', ');
    if (titles) {
      subtitle = sanitizeOgText(
        `Leading right now: ${titles} - official trailers, cast & licensed streaming guides.`,
        defaultSubtitle,
        140,
      );
    }
    if (topMovies[0]?.posterUrl) {
      posterSrc = await prefetchOgArtworkDataUri(getTmdbImageUrl(topMovies[0].posterUrl, 342));
    }
  } catch {
    dbError = true;
  }

  const buildCard = (includeArtwork: boolean) => {
    const usePoster = includeArtwork && Boolean(posterSrc);
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'stretch',
          justifyContent: 'space-between',
          padding: '54px 64px',
          backgroundColor: '#0d0e0c',
          backgroundImage:
            'radial-gradient(circle at 82% 20%, rgba(226,91,56,0.34) 0%, rgba(13,14,12,0) 50%), linear-gradient(135deg, #0d0e0c 0%, #1d1b18 100%)',
          color: '#f8f4ec',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            paddingRight: usePoster ? '44px' : '0px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: 30, fontWeight: 700 }}>
            <svg width="46" height="46" viewBox="0 0 40 40">
              <path
                fill="#e25b38"
                d="M9.25 2.75h6.1c1.47 0 2.9.43 4.11 1.24l15.02 10.08a7.14 7.14 0 0 1 0 11.86L19.46 36.01a7.38 7.38 0 0 1-4.11 1.24h-6.1A6.5 6.5 0 0 1 2.75 30.75V9.25a6.5 6.5 0 0 1 6.5-6.5Z"
              />
              <path
                fill="#fffaf5"
                d="m17.04 11.78 11.3 7.15a1.27 1.27 0 0 1 0 2.14l-11.3 7.15A1.32 1.32 0 0 1 15 27.1V12.9a1.32 1.32 0 0 1 2.04-1.12Z"
              />
              <rect x="7" y="8" width="4" height="5" rx="1.25" fill="#fffaf5" />
              <rect x="7" y="17.5" width="4" height="5" rx="1.25" fill="#fffaf5" />
              <rect x="7" y="27" width="4" height="5" rx="1.25" fill="#fffaf5" />
            </svg>
            <span>{brandName}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div
              style={{
                display: 'flex',
                fontSize: 20,
                fontWeight: 700,
                letterSpacing: '0.16em',
                color: '#f48a6f',
              }}
            >
              {eyebrow}
            </div>
            <div style={{ display: 'flex', fontSize: 56, fontWeight: 700, lineHeight: 1.06 }}>
              {heading}
            </div>
            <div style={{ display: 'flex', fontSize: 24, lineHeight: 1.4, color: 'rgba(248,244,236,0.78)' }}>
              {subtitle}
            </div>
          </div>

          <div style={{ display: 'flex', fontSize: 20, color: 'rgba(248,244,236,0.58)' }}>
            www.movieflix.site/popular/{sanitizeOgText(mode, 'trending', 32)}
          </div>
        </div>

        {usePoster ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '320px',
              flexShrink: 0,
            }}
          >
            <img
              src={posterSrc}
              alt={heading}
              width={300}
              height={450}
              style={{
                width: '300px',
                height: '450px',
                objectFit: 'cover',
                borderRadius: '22px',
                border: '2px solid rgba(255,255,255,0.16)',
              }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  return renderSafeOgImage(() => buildCard(true), () => buildCard(false), size, {
    cacheKey: `og:popular:${mode}:${heading}:${posterSrc ? 'img' : 'noimg'}`,
    cacheable: !dbError,
  });
}
