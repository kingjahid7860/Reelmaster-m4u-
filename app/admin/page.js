'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  Users,
  Video,
  Eye,
  Heart,
  MessageCircle,
  ExternalLink,
  Loader2,
} from 'lucide-react';

export default function AdminPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function fetchOverview(adminEmail, adminPwd) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/overview', {
        headers: {
          'x-admin-email': adminEmail,
          'x-admin-password': adminPwd,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Invalid admin email or password.');
        setData(null);
      } else {
        setData(json);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter both Gmail and password.');
      return;
    }
    fetchOverview(email.trim(), password.trim());
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 bg-zinc-950/90">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-pink-400" />
            <h1 className="text-base font-bold">Reelmaster m4u — Admin Panel</h1>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to App
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {!data ? (
          <form
            onSubmit={handleSubmit}
            className="mx-auto max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6"
          >
            <div>
              <h2 className="text-lg font-semibold">Admin Login</h2>
              <p className="text-xs text-zinc-400">
                Sign in with your authorized admin Gmail and password.
              </p>
            </div>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Admin Gmail"
              autoComplete="email"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Admin password"
              autoComplete="current-password"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-pink-500 to-orange-400 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Unlock Admin Panel
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Platform Overview</h2>
              <button
                onClick={() => fetchOverview(email.trim(), password.trim())}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">Premium users</p>
                <p className="mt-1 text-xl font-bold text-amber-300">{data.stats.premiumAccounts}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">In queue</p>
                <p className="mt-1 text-xl font-bold">{data.stats.queuedPosts}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">Failed</p>
                <p className="mt-1 text-xl font-bold text-red-400">{data.stats.failedPosts}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">Revenue</p>
                <p className="mt-1 text-xl font-bold text-emerald-400">
                  ₹{Number(data.stats.revenueInr || 0).toLocaleString()}
                </p>
              </div>
            </section>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Users className="h-3.5 w-3.5" /> Accounts
                </p>
                <p className="mt-1 text-xl font-bold">{data.stats.totalAccounts}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Video className="h-3.5 w-3.5" /> Published
                </p>
                <p className="mt-1 text-xl font-bold text-emerald-400">
                  {data.stats.publishedPosts}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Eye className="h-3.5 w-3.5" /> Views
                </p>
                <p className="mt-1 text-xl font-bold">
                  {data.stats.totalViews.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Heart className="h-3.5 w-3.5 text-pink-400" /> Likes
                </p>
                <p className="mt-1 text-xl font-bold">
                  {data.stats.totalLikes.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <MessageCircle className="h-3.5 w-3.5 text-sky-400" /> Comments
                </p>
                <p className="mt-1 text-xl font-bold">
                  {data.stats.totalComments.toLocaleString()}
                </p>
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <h3 className="mb-3 text-sm font-semibold">Connected Instagram Accounts</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="py-2 pr-4">Username</th>
                      <th className="py-2 pr-4">IG User ID</th>
                      <th className="py-2 pr-4">Token Expiry</th>
                      <th className="py-2 pr-4">Plan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {data.accounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="py-2.5 pr-4 font-medium text-pink-400">
                          @{acc.ig_username}
                        </td>
                        <td className="py-2.5 pr-4 text-zinc-300">{acc.ig_user_id}</td>
                        <td className="py-2.5 pr-4 text-zinc-400">
                          {acc.token_expires_at
                            ? new Date(acc.token_expires_at).toLocaleDateString()
                            : '—'}
                        </td>
                        <td className="py-2.5 pr-4">
                          {acc.premium_until && new Date(acc.premium_until) > new Date() ? (
                            <span className="text-amber-300">
                              Premium till {new Date(acc.premium_until).toLocaleDateString()}
                            </span>
                          ) : (
                            <span className="text-zinc-500">Free</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {data.accounts.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-zinc-500">
                          No accounts connected yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <h3 className="mb-3 text-sm font-semibold">Recent Reels (All Users)</h3>
              <div className="space-y-2">
                {data.posts.map((post) => (
                  <div
                    key={post.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-200">
                        {post.caption || '(No caption)'}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                        {post.ig_username && <span className="text-pink-400">@{post.ig_username}</span>}
                        <span>Status: {post.status}</span>
                        <span>Views: {Number(post.views_count || 0).toLocaleString()}</span>
                        <span>Likes: {Number(post.likes_count || 0).toLocaleString()}</span>
                        <span>
                          Comments: {Number(post.comments_count || 0).toLocaleString()}
                        </span>
                      </div>
                      {post.status === 'failed' && post.error_message && (
                        <p className="mt-1 text-[11px] text-red-400">{post.error_message}</p>
                      )}
                    </div>
                    {post.permalink && (
                      <a
                        href={post.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-xs text-pink-400 hover:underline"
                      >
                        Open Reel
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
                {data.posts.length === 0 && (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    No Reels uploaded yet.
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
