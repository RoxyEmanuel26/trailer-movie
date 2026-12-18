import type { Metadata } from 'next';
import { generateRuntimeGuideMetadata, renderRuntimeGuidePage } from '@/lib/runtime-guide-page';

interface Props {
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return generateRuntimeGuideMetadata('r-rated', (await searchParams).page);
}

export default async function MoviesRRatedPage({ searchParams }: Props) {
  return renderRuntimeGuidePage('r-rated', (await searchParams).page);
}
