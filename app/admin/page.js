'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getSupabasePublic } from '@/lib/supabase';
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
  LogOut,
} from 'lucide-react';

let browserSupabase = null;
function getBrowserSupabase() {
  if (!browserSupabase) browserSupabase = getSupabasePublic();
  return browserSupabase;
}

export default function AdminPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Google login token (null when using Gmail + password)
  const googleTokenRef = useRef(null);

  async function fetchOverview(adminEmail, adminPwd, googleToken) {
    setLoading(true);
    setError('');
    try {
      const headers = googleToken
        ? { Authorization: `Bearer ${googleToken}` }
        : { 'x-admin-email': adminEmail, 'x-admin-password': adminPwd };
      const res = await fetch('/api/admin/overview', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Invalid admin email or password.');
        setData(null);
        if (googleToken && (res.status === 401 || res.status === 403)) {
          googleTokenRef.current = null;
          try {
            await getBrowserSupabase().auth.signOut();
          } catch {}
        }
      } else {
        setData(json);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // After Google redirects back to /admin, pick up the session and open the panel.
  useEffect(() => {
    let supabase;
    try {
      supabase = getBrowserSupabase();
    } catch {
      return undefined;
    }
    let lastToken = null;
    const applySession = (session) => {
      const token = session?.access_token || null;
      if (!token || token === lastToken) return;
      lastToken = token;
      googleTokenRef.current = token;
      fetchOverview('', '', token);
    };
    supabase.auth.getSession().then(({ data: s }) => applySession(s?.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        googleTokenRef.current = null;
        lastToken = null;
        return;
      }
      applySession(session);
    });
    return () => sub?.subscription?.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGoogleLogin() {
    setError('');
    try {
      const { error: oauthError } = await getBrowserSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/admin`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (oauthError) setError(oauthError.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleLogout() {
    googleTokenRef.current = null;
    try {
      await getBrowserSupabase().auth.signOut();
    } catch {}
    setData(null);
    setPassword('');
  }

  function handleRefresh() {
    if (googleTokenRef.current) fetchOverview('', '', googleTokenRef.current);
    else fetchOverview(email.trim(), password.trim());
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter both Gmail and password.');
      return;
    }
    googleTokenRef.current = null;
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
            <div className="flex items-center gap-3 text-[11px] text-zinc-500">
              <span className="h-px flex-1 bg-zinc-800" />
              OR
              <span className="h-px flex-1 bg-zinc-800" />
            </div>
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
            >
              <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              Continue with Google
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Platform Overview</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleRefresh}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </div>
            </div>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="col-span-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:col-span-4">
                <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Users className="h-3.5 w-3.5" /> Website users (signed up)
                </p>
                <p className="mt-1 text-xl font-bold">{Number(data.stats.totalUsers || 0)}</p>
              </div>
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
              <h3 className="mb-3 text-sm font-semibold">Website Users</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="py-2 pr-4">Email</th>
                      <th className="py-2 pr-4">Login</th>
                      <th className="py-2 pr-4">Instagram</th>
                      <th className="py-2 pr-4">Recent reels</th>
                      <th className="py-2 pr-4">Plan</th>
                      <th className="py-2 pr-4">Joined</th>
                      <th className="py-2 pr-4">Last login</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {(data.users || []).map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-4 font-medium text-zinc-200">
                          {u.email || '—'}
                          {!u.confirmed && <span className="ml-1.5 text-[10px] text-amber-300">(not confirmed)</span>}
                        </td>
                        <td className="py-2.5 pr-4 capitalize text-zinc-400">{u.providers.join(', ')}</td>
                        <td className="py-2.5 pr-4 text-pink-400">
                          {u.instagram.length ? u.instagram.map((n) => `@${n}`).join(', ') : <span className="text-zinc-500">—</span>}
                        </td>
                        <td className="py-2.5 pr-4 text-zinc-300">{u.recentReels}</td>
                        <td className="py-2.5 pr-4">
                          {u.premium ? <span className="text-amber-300">Premium</span> : <span className="text-zinc-500">Free</span>}
                        </td>
                        <td className="py-2.5 pr-4 text-zinc-400">
                          {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-2.5 pr-4 text-zinc-400">
                          {u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))}
                    {(data.users || []).length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-zinc-500">
                          No website users yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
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
