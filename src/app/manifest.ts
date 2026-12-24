import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'TagMap', short_name: 'TagMap', description: 'מחבואים אמיתיים, על מפה חיה.', lang: 'he', dir: 'rtl',
    start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait', background_color: '#0b0d10', theme_color: '#0b0d10',
    categories: ['games', 'sports'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
