import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy — Reelmaster m4u',
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-12 text-zinc-200">
      <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-white">Privacy Policy</h1>
          <Link href="/" className="text-xs text-pink-400 hover:underline">
            Back to Home
          </Link>
        </div>

        <p className="text-sm text-zinc-400">
          Reelmaster m4u respects your privacy. This policy explains what data we collect
          when you connect your Instagram Professional account.
        </p>

        <section className="space-y-2 text-sm text-zinc-300">
          <h2 className="text-base font-semibold text-white">1. Data We Collect</h2>
          <p>
            When you sign in via Facebook Login for Business, we store your Instagram
            Professional Account ID, username, and OAuth access token solely to publish
            Reels on your behalf and fetch links and analytics (views, likes, comments)
            for Reels uploaded through Reelmaster m4u.
          </p>
        </section>

        <section className="space-y-2 text-sm text-zinc-300">
          <h2 className="text-base font-semibold text-white">2. How We Use Data</h2>
          <p>
            We never sell, rent, or share your Instagram credentials or data with third
            parties. Data is used strictly for publishing content you submit and showing
            your analytics inside your dashboard.
          </p>
        </section>

        <section className="space-y-2 text-sm text-zinc-300">
          <h2 className="text-base font-semibold text-white">3. Data Deletion</h2>
          <p>
            You can revoke access anytime from your Facebook/Instagram settings or request
            full deletion by following our{' '}
            <Link href="/data-deletion" className="text-pink-400 underline">
              Data Deletion Instructions
            </Link>
            .
          </p>
        </section>

        <section className="space-y-2 text-sm text-zinc-300">
          <h2 className="text-base font-semibold text-white">4. Contact</h2>
          <p>For privacy questions, contact us at: raja07860ki@gmail.com</p>
        </section>
      </div>
    </div>
  );
}
