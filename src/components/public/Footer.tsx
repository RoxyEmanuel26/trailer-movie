import Link from 'next/link';
import { MovieFlixLogo } from '@/components/brand/MovieFlixLogo';
import { AnalyticsPreferencesButton } from './AnalyticsPreferencesButton';
import { MovieService } from '@/lib/services/MovieService';

export async function Footer() {
  const currentYear = new Date().getUTCFullYear();
  const facetGuides = await MovieService.getCachedIndexableFacetGuides().catch(() => null);
  const latestActionYear = facetGuides?.genreYear
    .filter((entry) => entry.genreSlug === 'action')
    .sort((a, b) => b.year - a.year)[0]?.year;
  const latestHorrorYear = facetGuides?.genreYear
    .filter((entry) => entry.genreSlug === 'horror')
    .sort((a, b) => b.year - a.year)[0]?.year;

  return (
    <footer className="mt-10 border-t border-border/75 bg-muted/30 pb-24 pt-10 sm:mt-16 sm:pt-12 md:pb-12">
      <div className="mx-auto grid max-w-[90rem] grid-cols-2 gap-x-6 gap-y-9 px-4 sm:px-6 md:grid-cols-[1.35fr_1fr_1fr_1fr] md:gap-10 lg:px-8">
        <div className="col-span-2 flex max-w-md flex-col gap-4 md:col-span-1">
          <Link href="/" className="flex items-center space-x-2">
            <MovieFlixLogo markClassName="h-8 w-8" wordmarkClassName="text-lg" />
          </Link>
          <p className="text-sm text-muted-foreground">
            MovieFlix is an independent movie database and official trailer guide. We do not host,
            upload, or stream full-length movies; official trailers play via YouTube and viewing links
            point exclusively to licensed services.
          </p>
          <p className="text-xs leading-5 text-muted-foreground/80">
            Movie metadata &amp; artwork provided via the TMDB API (not endorsed or certified by TMDB).
            Licensed streaming availability data by JustWatch.
          </p>
        </div>

        <div>
          <h2 className="mb-3 text-sm font-semibold">Discover</h2>
          <ul className="flex flex-col gap-0.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/popular/trending"
                prefetch={false}
                className="flex min-h-9 items-center font-medium text-foreground hover:text-primary md:min-h-10"
              >
                Trending Today
              </Link>
            </li>
            <li>
              <Link
                href="/trailers"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Official Movie Trailers
              </Link>
            </li>
            <li>
              <Link
                href="/in-theaters"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Now Playing in Theaters
              </Link>
            </li>
            <li>
              <Link
                href="/movies"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                All Movies
              </Link>
            </li>
            <li>
              <Link
                href="/upcoming"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Upcoming Releases
              </Link>
            </li>
            <li>
              <Link
                href="/tonight"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movie Night Picker
              </Link>
            </li>
            <li>
              <Link
                href="/stats"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Cinema &amp; Streaming Stats
              </Link>
            </li>
            <li>
              <Link
                href="/watchlist"
                prefetch={false}
                rel="nofollow"
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                My Watchlist
              </Link>
            </li>
            <li>
              <Link
                href="/popular"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Popular &amp; Top Rated
              </Link>
            </li>
            <li>
              <Link
                href="/collections"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Franchises in Order
              </Link>
            </li>
            <li>
              <Link
                href="/studios"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Film Studios
              </Link>
            </li>
            <li>
              <Link
                href="/themes"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Themes &amp; Tropes
              </Link>
            </li>
            <li>
              <Link
                href="/movies/under-90-minutes"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies Under 90 Min
              </Link>
            </li>
            <li>
              <Link
                href="/movies/under-2-hours"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies Under 2 Hours
              </Link>
            </li>
            <li>
              <Link
                href="/movies/over-150-minutes"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Epic Movies (2.5h+)
              </Link>
            </li>
            <li>
              <Link
                href="/movies/pg-13"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                PG-13 Movies
              </Link>
            </li>
            <li>
              <Link
                href="/movies/r-rated"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                R-Rated Movies
              </Link>
            </li>
            <li>
              <Link
                href="/movies/family-friendly"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Family Movies (G &amp; PG)
              </Link>
            </li>
            <li>
              <Link
                href="/directors"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Top Film Directors
              </Link>
            </li>
            <li>
              <Link
                href="/streaming"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Streaming services
              </Link>
            </li>
            <li>
              <Link
                href="/genres"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movie genres
              </Link>
            </li>
            <li>
              <Link
                href="/countries"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Countries &amp; languages
              </Link>
            </li>
            <li>
              <Link
                href="/years"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Release years
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="mb-3 text-sm font-semibold">Popular guides</h2>
          <ul className="flex flex-col gap-0.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/streaming/netflix/in/us"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies on Netflix US
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/netflix/in/uk"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies on Netflix UK
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/prime-video/in/uk"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Prime Video UK movies
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/disney-plus/in/us"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies on Disney+ US
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/netflix/in/japan"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies on Netflix Japan
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/netflix/in/south-korea"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies on Netflix Korea
              </Link>
            </li>
            <li>
              <Link
                href={latestActionYear ? `/genre/action/${latestActionYear}` : '/genre/action'}
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                {latestActionYear ? `${latestActionYear} Action movies` : 'Action movies'}
              </Link>
            </li>
            <li>
              <Link
                href={latestHorrorYear ? `/genre/horror/${latestHorrorYear}` : '/genre/horror'}
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                {latestHorrorYear ? `${latestHorrorYear} Horror movies` : 'Horror movies'}
              </Link>
            </li>
            <li>
              <Link
                href="/origin/south-korea-korean/thriller"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Korean thriller movies
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/ad-supported"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Ad-Supported Legal Streaming
              </Link>
            </li>
            <li>
              <Link
                href={`/box-office/${currentYear}`}
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                {currentYear} Worldwide Box Office
              </Link>
            </li>
            <li>
              <Link
                href={`/best-movies/${currentYear}`}
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Best Movies of {currentYear}
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/bbc-iplayer"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                BBC iPlayer UK movies
              </Link>
            </li>
            <li>
              <Link
                href="/streaming/sky"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Movies on Sky &amp; NOW
              </Link>
            </li>
            <li>
              <Link
                href="/studio/studio-ghibli"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Studio Ghibli movies
              </Link>
            </li>
            <li>
              <Link
                href="/studio/a24"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                A24 movies
              </Link>
            </li>
            <li>
              <Link
                href="/theme/halloween"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Halloween movies
              </Link>
            </li>
            <li>
              <Link
                href="/theme/time-travel"
                prefetch={false}
                className="flex min-h-9 items-center hover:text-foreground md:min-h-10"
              >
                Time travel movies
              </Link>
            </li>
          </ul>
        </div>

        <div className="col-span-2 border-t border-border/60 pt-5 md:col-span-1 md:border-t-0 md:pt-0">
          <h2 className="mb-3 text-sm font-semibold">MovieFlix</h2>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground md:flex-col md:gap-0.5">
            <li><Link href="/about" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">About</Link></li>
            <li><Link href="/methodology" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">Methodology</Link></li>
            <li><Link href="/stats" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">Data report</Link></li>
            <li><Link href="/about#data-attribution" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">Data credits</Link></li>
            <li><Link href="/contact" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">Contact</Link></li>
            <li>
              <Link href="/privacy" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">
                Privacy policy
              </Link>
            </li>
            <li>
              <Link href="/terms" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">
                Terms of service
              </Link>
            </li>
            <li>
              <Link href="/dmca" className="flex min-h-9 items-center hover:text-foreground md:min-h-10">
                DMCA
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="mx-auto mt-9 flex max-w-[90rem] flex-col items-start justify-between gap-3 border-t px-4 pt-7 text-xs text-muted-foreground sm:px-6 md:mt-12 md:flex-row md:items-center md:pt-8 lg:px-8">
        <p>© {currentYear} MovieFlix. All rights reserved.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/dmca" className="flex min-h-8 items-center hover:text-foreground">
            DMCA &amp; Rights Notice
          </Link>
          <a href="/feed.xml" className="flex min-h-8 items-center hover:text-foreground">
            RSS
          </a>
          <a href="/sitemap.xml" className="flex min-h-8 items-center hover:text-foreground">
            Sitemap
          </a>
          <a href="/llms.txt" className="flex min-h-8 items-center hover:text-foreground">
            LLMs.txt
          </a>
          <a href="/llms-full.txt" className="flex min-h-8 items-center hover:text-foreground">
            LLMs Full
          </a>
          <AnalyticsPreferencesButton />
        </div>
      </div>
    </footer>
  );
}
