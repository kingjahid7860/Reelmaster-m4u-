import Link from 'next/link';

export const metadata = {
  title: 'Data Deletion Instructions — Reelmaster m4u',
};

export default function DataDeletionPage() {
  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-12 text-zinc-200">
      <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-white">Data Deletion Instructions</h1>
          <Link href="/" className="text-xs text-pink-400 hover:underline">
            Back to Home
          </Link>
        </div>

        <p className="text-sm text-zinc-400">
          If you want to remove your connected Instagram account and all Reelmaster m4u
          records, follow either option below:
        </p>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-300">
          <li>
            Click <strong>Disconnect</strong> inside Reelmaster m4u to end your active
            session.
          </li>
          <li>
            Go to your Facebook Settings &gt; <strong>Apps and Websites</strong>, find{' '}
            <strong>Reelmaster m4u</strong>, and click <strong>Remove</strong>.
          </li>
          <li>
            To permanently delete stored tokens and Reel analytics records from our
            database, email <strong>raja07860ki@gmail.com</strong> with your Instagram
            username and the subject <em>&ldquo;Data Deletion Request&rdquo;</em>.
          </li>
        </ol>

        <p className="text-xs text-zinc-500">
          Deletion requests are processed within 7 business days.
        </p>
      </div>
    </div>
  );
}
