import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Rénovation hôtel',
    short_name: 'Chantier',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f5f6',
    theme_color: '#1f2328',
    lang: 'fr',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
