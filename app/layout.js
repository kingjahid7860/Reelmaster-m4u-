import './globals.css';
import PwaRegister from '@/components/PwaRegister';

export const metadata = {
  title: 'Reelmaster m4u — Bulk Instagram Reels Publisher',
  description:
    'Connect Instagram in one click, upload and schedule multiple Reels with custom captions, get Reel links, and track views, likes & comments for every uploaded Reel.',
  applicationName: 'Reelmaster m4u',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Reelmaster',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [{ url: '/pwa-icon/192', type: 'image/png', sizes: '192x192' }],
    apple: [{ url: '/pwa-icon/180', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f4f4f6',
};

// The website always uses the light theme.
export default function RootLayout({ children }) {
  return (
    <html lang="en" className="light" suppressHydrationWarning>
      <body className="min-h-screen w-full max-w-full overflow-x-hidden bg-zinc-950 text-zinc-100 antialiased">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
