import dotenv from 'dotenv';
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.production.local' });

import { prisma } from '../src/lib/prisma';
import { SeoRepository } from '../src/lib/repositories/SeoRepository';
import { MovieRepository } from '../src/lib/repositories/MovieRepository';
import { MovieService } from '../src/lib/services/MovieService';
import { coreIndexNowPaths, submitIndexNowUrls } from '../src/lib/indexnow';
import { absoluteUrl } from '../src/lib/site-config';
import { moviePath, moviesLikePath } from '../src/lib/public-routes';
import { STUDIO_CATALOG } from '../src/lib/studio-catalog';
import { THEME_CATALOG } from '../src/lib/theme-catalog';
import { STREAMING_CATALOG } from '../src/lib/streaming-catalog';
import { ORIGIN_CATALOG } from '../src/lib/public-catalog';
import {
  getTier1StreamingTerritoryByCode,
  streamingTerritoryPath,
} from '../src/lib/tier1-geo';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const limitArg = process.argv.find((arg) => arg.startsWith('--movies='));
  const movieLimit = Math.min(2000, Math.max(50, Number(limitArg?.split('=')[1] || 500)));

  console.log(`[IndexNow Tier-1] Gathering priority Tier-1 URLs (movies=${movieLimit}, dryRun=${dryRun})...`);

  const urls = new Set<string>(coreIndexNowPaths());

  // 1. All verified Tier-1 territory streaming guides
  const territoryGuides = await MovieService.getIndexableStreamingTerritoryGuides().catch(() => []);
  for (const entry of territoryGuides) {
    const territory = getTier1StreamingTerritoryByCode(entry.countryCode);
    if (territory) {
      urls.add(absoluteUrl(streamingTerritoryPath(entry.streamingSlug, territory.slug)));
    }
  }

  // 2. Top Tier-1 streaming, origin, studio & theme hubs
  for (const item of STREAMING_CATALOG.filter((s) => s.regionFocus !== 'regional')) {
    urls.add(absoluteUrl(`/streaming/${item.slug}`));
  }
  for (const origin of ORIGIN_CATALOG.filter((o) => o.tier === 1)) {
    urls.add(absoluteUrl(`/origin/${origin.slug}`));
  }
  for (const studio of STUDIO_CATALOG.slice(0, 25)) {
    urls.add(absoluteUrl(`/studio/${studio.slug}`));
  }
  for (const theme of THEME_CATALOG.slice(0, 25)) {
    urls.add(absoluteUrl(`/theme/${theme.slug}`));
  }

  // 3. Top demand-sorted movies (from Tier-A popularity DESC sitemap query)
  const topMovies = await SeoRepository.listIndexableMoviesForSitemap({
    skip: 0,
    take: movieLimit,
  });
  for (const movie of topMovies) {
    urls.add(absoluteUrl(moviePath(movie.slug)));
  }

  // 4. Top high-demand "Movies Like" guides
  const topSimilar = await MovieRepository.listIndexableMoviesLikeForSitemap({
    skip: 0,
    take: 150,
  });
  for (const item of topSimilar) {
    urls.add(absoluteUrl(moviesLikePath(item.slug)));
  }

  const urlList = Array.from(urls);
  console.log(`[IndexNow Tier-1] Prepared ${urlList.length} priority URLs.`);

  if (dryRun) {
    console.log('[IndexNow Tier-1] Sample URLs:', urlList.slice(0, 25));
    return;
  }

  const result = await submitIndexNowUrls(urlList);
  console.log('[IndexNow Tier-1] Submission result:', result);
  if (!result.ok) {
    console.warn(
      '[IndexNow Tier-1] Submission did not succeed (check SEO_INDEXING_ENABLED=true and INDEXNOW_KEY in .env).',
    );
  }
}

main()
  .catch((err) => {
    console.error('[IndexNow Tier-1] Error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
