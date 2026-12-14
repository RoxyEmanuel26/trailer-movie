import type { MetadataRoute } from 'next';
import { siteConfig } from '@/lib/site-config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: '/',
    display: 'standalone',
    background_color: '#10110f',
    theme_color: '#10110f',
    icons: [
      { src: '/brand/movieflix-mark.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/brand/movieflix-icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/movieflix-icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
