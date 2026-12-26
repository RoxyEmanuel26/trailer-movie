import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TagService } from '@/lib/services/TagService';
import { SeoService } from '@/lib/services/SeoService';
import { MovieService } from '@/lib/services/MovieService';
import { MovieCard } from '@/components/public/MovieCard';
import { Pagination } from '@/components/public/Pagination';
import { Hash } from 'lucide-react';
import { isPageOutOfRange, pagePath, parseStrictPage } from '@/lib/pagination';
import { NotFoundError } from '@/lib/errors';

const TAG_ORDER_BY = [
  { releaseDate: { sort: 'desc' as const, nulls: 'last' as const } },
  { popularity: 'desc' as const },
  { createdAt: 'desc' as const },
  { id: 'asc' as const },
];

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  try {
    const tag = await TagService.getBySlug(slug);
    const page = parseStrictPage(query.page);
    if (!page) notFound();
    const { total } = await MovieService.getPublicCatalogPage({
      page,
      itemsPerPage: 24,
      tagSlug: tag.slug,
      orderBy: TAG_ORDER_BY,
    });
    if (total === 0 || isPageOutOfRange(page, total, 24)) notFound();
    return SeoService.generateMetadata('Tag', tag.id, {
      title: `Movies tagged with ${tag.name}${page > 1 ? ` — Page ${page}` : ''}`,
      description: `Browse movies tagged with ${tag.name}.`,
      path: pagePath(`/tag/${tag.slug}`, page),
      indexable: false,
    });
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export const revalidate = 3600;

export default async function TagPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { page } = await searchParams;

  let tag;
  try {
    tag = await TagService.getBySlug(slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const currentPage = parseStrictPage(page);
  if (!currentPage) notFound();
  const itemsPerPage = 24;

  const { data: movies, total: totalMovies } = await MovieService.getPublicCatalogPage({
    page: currentPage,
    itemsPerPage,
    tagSlug: tag.slug,
    orderBy: TAG_ORDER_BY,
  });
  if (totalMovies === 0 || isPageOutOfRange(currentPage, totalMovies, itemsPerPage)) notFound();

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
      <nav aria-label="Breadcrumb" className="mb-7 flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
        <Link href="/" prefetch={false} className="transition-colors hover:text-primary">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href="/movies" prefetch={false} className="transition-colors hover:text-primary">Movies</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-foreground">{tag.name}</span>
      </nav>
      <header className="mb-10 flex items-center gap-5">
        <div className="rounded-2xl bg-primary/10 p-4 text-primary">
          <Hash className="w-8 h-8" aria-hidden="true" />
        </div>
        <div>
          <p className="eyebrow mb-2">Catalog tag</p>
          <h1 className="break-words text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl lg:text-6xl">
            {tag.name}
          </h1>
          <p className="text-sm font-medium mt-2 text-muted-foreground">
            {totalMovies.toLocaleString('en-US')} {totalMovies === 1 ? 'movie' : 'movies'}
          </p>
        </div>
      </header>

      {movies.length > 0 ? (
        <section aria-label={`Movies tagged ${tag.name}`}>
          <div className="mb-10 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:mb-12 lg:grid-cols-6 lg:gap-y-8">
            {movies.map((movie, index) => (
              <MovieCard key={movie.id} movie={movie} priority={index === 0} headingLevel="h2" />
            ))}
          </div>

          <Pagination
            basePath={`/tag/${tag.slug}`}
            nofollowDeepPages
            currentPage={currentPage}
            itemsPerPage={itemsPerPage}
            totalItems={totalMovies}
          />
        </section>
      ) : (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <p className="text-lg text-muted-foreground">No movies found with this tag.</p>
        </div>
      )}
    </div>
  );
}
