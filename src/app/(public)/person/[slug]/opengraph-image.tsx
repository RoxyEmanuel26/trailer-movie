import { PersonService } from '@/lib/services/PersonService';
import { siteConfig } from '@/lib/site-config';
import { getTmdbImageUrl } from '@/lib/tmdb-image-loader';
import {
  humanizeSlugFallback,
  prefetchOgArtworkDataUri,
  renderSafeOgImage,
  sanitizeOgText,
} from '@/lib/og-image';

export const alt = 'Cast & Crew Filmography, Biography & Movie Trailers on MovieFlix';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 3600;

export default async function PersonOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const defaultName = 'Cast & Crew Profile';
  const defaultBio = 'Explore complete movie credits, official trailers, and licensed streaming guides on MovieFlix.';
  let name = defaultName;
  let roleLabel = 'Filmography & Official Trailers';
  let bioSnippet = defaultBio;
  let headshotSrc = '';
  let found = false;
  let dbError = false;
  let canonicalSlugKey = slug;

  try {
    let result = await PersonService.getPublicProfile(slug);
    if (result?.shouldRedirect) {
      const targetSlug = result.canonicalPath.replace(/^\/person\//, '');
      canonicalSlugKey = targetSlug;
      result = await PersonService.getPublicProfile(targetSlug);
    }
    if (result && !result.shouldRedirect && result.person) {
      found = true;
      const { person } = result;
      canonicalSlugKey = person.slug;
      name = sanitizeOgText(person.name, humanizeSlugFallback(person.slug, defaultName), 42);
      const movieIds = new Set((person.movies || []).map((m) => m.movie.id));
      const count = movieIds.size;
      const dept = sanitizeOgText(person.knownForDepartment, 'Cinema', 24);
      roleLabel =
        count > 0
          ? `${dept} / ${count} ${count === 1 ? 'Movie' : 'Movies'} on MovieFlix`
          : `${dept} / Filmography & Biography`;

      if (person.biography?.trim()) {
        bioSnippet = sanitizeOgText(person.biography, defaultBio, 135);
      }
      if (person.headshotUrl) {
        headshotSrc = await prefetchOgArtworkDataUri(getTmdbImageUrl(person.headshotUrl, 342));
      }
    }
  } catch {
    dbError = true;
  }

  const brandName = sanitizeOgText(siteConfig.name, 'MovieFlix');

  const buildCard = (includeArtwork: boolean) => {
    const useHeadshot = includeArtwork && Boolean(headshotSrc);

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
            'radial-gradient(circle at 84% 22%, rgba(226,91,56,0.3) 0%, rgba(13,14,12,0) 48%), linear-gradient(135deg, #0d0e0c 0%, #221f1b 100%)',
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
            paddingRight: useHeadshot ? '44px' : '0px',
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
            <div style={{ display: 'flex' }}>
              <span
                style={{
                  padding: '8px 18px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  border: '1px solid rgba(255,255,255,0.18)',
                  color: '#e5e0d5',
                  fontSize: 21,
                  fontWeight: 600,
                }}
              >
                {roleLabel}
              </span>
            </div>

            <div
              style={{
                fontSize: name.length > 26 ? 56 : 68,
                lineHeight: 1.03,
                letterSpacing: '-2.5px',
                fontWeight: 700,
              }}
            >
              {name}
            </div>

            <div style={{ fontSize: 24, lineHeight: 1.38, color: '#bdb9b0', maxWidth: '720px' }}>
              {bioSnippet}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                backgroundColor: '#e25b38',
                color: '#fffaf5',
                padding: '14px 26px',
                borderRadius: '14px',
                fontSize: 22,
                fontWeight: 700,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24">
                <path fill="#fffaf5" d="M8 5v14l11-7z" />
              </svg>
              <span>Explore Movies, Trailers &amp; Biography</span>
            </div>
          </div>
        </div>

        {useHeadshot ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img
              src={headshotSrc}
              alt={name}
              width={320}
              height={480}
              style={{
                width: '320px',
                height: '480px',
                objectFit: 'cover',
                borderRadius: '22px',
                border: '2px solid rgba(255,255,255,0.18)',
                boxShadow: '0 24px 50px rgba(0,0,0,0.65)',
              }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  return renderSafeOgImage(() => buildCard(true), () => buildCard(false), size, {
    cacheKey: found ? `og:person:${canonicalSlugKey}` : 'og:person:__fallback__',
    cacheable: !dbError,
  });
}
