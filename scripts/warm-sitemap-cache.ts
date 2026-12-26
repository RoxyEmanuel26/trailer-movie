import { siteConfig } from '../src/lib/site-config';
import { SeoService } from '../src/lib/services/SeoService';
import { warmSitemapSnapshots } from '../src/lib/sitemap-cache';
import { pruneStaleSitemapSnapshots } from '../src/lib/sitemap-cache-prune';

async function main() {
  const result = await warmSitemapSnapshots({
    siteUrl: siteConfig.url,
    getMoviePageCount: () => SeoService.getMovieSitemapPageCount(),
    getPersonPageCount: () => SeoService.getPersonSitemapPageCount(),
    getMoviesLikePageCount: () => SeoService.getMoviesLikeSitemapPageCount(),
    getFreshEntries: () => SeoService.generateFreshSitemapData(),
    getCoreEntries: () => SeoService.generateSitemapData(),
    getGuidesEntries: () => SeoService.generateGuidesSitemapData(),
    getMovieEntries: (page) => SeoService.generateMovieSitemapData(page),
    getMoviesLikeEntries: (page) => SeoService.generateMoviesLikeSitemapData(page),
    getPersonEntries: (page) => SeoService.generatePersonSitemapData(page),
  });
  const pruned = await pruneStaleSitemapSnapshots().catch(() => ({ removedFiles: 0, reclaimedBytes: 0 }));
  const likeCount = 'moviesLikePageCount' in result ? result.moviesLikePageCount : 0;
  process.stdout.write(
    `Warmed sitemap index, fresh, core, guides, ${result.moviePageCount} movie shard(s), ${likeCount} movies-like shard(s), and ${result.personPageCount} person shard(s)` +
      (pruned.removedFiles > 0 ? ` (pruned ${pruned.removedFiles} stale snapshot file(s)).\n` : '.\n'),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
