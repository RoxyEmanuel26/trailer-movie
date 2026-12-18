import type { Metadata } from 'next';
import { generateRuntimeGuideMetadata, renderRuntimeGuidePage } from '@/lib/runtime-guide-page';

interface Props {
  searchParams: Promise<{ page?: string | string[] }>;
}

export const revalidate = 3600;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return generateRuntimeGuideMetadata('over-150-minutes', (await searchParams).page);
}

export default async function MoviesOver150MinutesPage({ searchParams }: Props) {
  return renderRuntimeGuidePage('over-150-minutes', (await searchParams).page);
}
