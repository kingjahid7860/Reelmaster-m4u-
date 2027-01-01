export default function manifest() {
  return {
    name: 'Reelmaster m4u — Bulk Reels Publisher',
    short_name: 'Reelmaster',
    description: 'Upload, schedule and track Instagram Reels in bulk.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f4f4f6',
    theme_color: '#f4f4f6',
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
