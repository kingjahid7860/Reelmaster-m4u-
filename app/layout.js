import './globals.css';

export const metadata = {
  title: 'Reelmaster m4u — Bulk Instagram Reels Publisher',
  description:
    'Connect Instagram in one click, upload multiple Reels with custom captions, get Reel links, and track views, likes & comments for every uploaded Reel.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
