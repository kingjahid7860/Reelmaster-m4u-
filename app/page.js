'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Heart,
  Instagram,
  Loader2,
  MessageCircle,
  X,
  CalendarClock,
  BarChart3,
  Layers,
  Crown,
  LogOut,
} from 'lucide-react';
import Uploader from '@/components/Uploader';
import PostsList from '@/components/PostsList';
import Analytics from '@/components/Analytics';
import PremiumCard from '@/components/PremiumCard';
import ExtrasPanel, { AnnouncementBar, useReferralClaim } from '@/components/ExtrasPanel';
import AccountSwitcher from '@/components/AccountSwitcher';
import AuthScreen, { NewPasswordModal } from '@/components/AuthScreen';
import InstallButton from '@/components/InstallButton';
import { api, formatNum } from '@/lib/client';
import { getBrowserSupabase } from '@/lib/supabaseBrowser';

function hasActiveWork(posts) {
  const soon = Date.now() + 60 * 1000;
  return posts.some(
    (p) =>
      p.status === 'processing' ||
      p.status === 'publishing' ||
      (p.status === 'queued' && new Date(p.scheduled_at || 0).getTime() <= soon)
  );
}

function hasScheduled(posts) {
  return posts.some((p) => p.status === 'queued');
}

/** Reads an error that Supabase puts in the link after email confirm / Google login. */
function readAuthErrorFromUrl() {
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const code = hash.get('error_code') || query.get('error_code') || '';
    const desc = hash.get('error_description') || query.get('error_description') || '';
    if (!code && !desc) return null;
    window.history.replaceState({}, '', window.location.pathname);
    if (/otp_expired/i.test(code) || /expired|invalid/i.test(desc)) {
      return 'This email link has expired or was already used. Please sign in, or sign up again to get a new link.';
    }
    return desc.replace(/\+/g, ' ') || 'Login failed. Please try again.';
  } catch {
    return null;
  }
}

export default function HomePage() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [authMessage, setAuthMessage] = useState(null);
  const [recovery, setRecovery] = useState(false);

  const [loadingMe, setLoadingMe] = useState(true);
  const [me, setMe] = useState(null);
  const [banner, setBanner] = useState(null);

  const [posts, setPosts] = useState([]);
  const [storage, setStorage] = useState({ usedMB: 0, limitMB: 900, isFull: false, usedBytes: 0 });
  const [plan, setPlan] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const tickingRef = useRef(false);
  useReferralClaim(Boolean(me?.connected), setBanner);

  const account = me?.account || null;

  const loadPosts = useCallback(async () => {
    const { ok, data } = await api('/api/reels');
    if (!ok) return;
    if (Array.isArray(data.posts)) setPosts(data.posts);
    if (data.storage) setStorage(data.storage);
    if (data.plan) setPlan(data.plan);
  }, []);

  const loadMe = useCallback(async () => {
    setLoadingMe(true);
    const { ok, status, data } = await api('/api/me');
    if (status === 401 && data?.loginRequired) {
      // Login expired – go back to the login page
      try {
        await getBrowserSupabase().auth.signOut();
      } catch {}
      setAuthUser(null);
      setMe(null);
      setPosts([]);
      setLoadingMe(false);
      return;
    }
    if (ok && data.connected && data.account) {
      setMe(data);
      setPlan(data.plan || null);
      await loadPosts();
    } else {
      setMe(null);
      setPosts([]);
      if (data?.error && !ok) setBanner({ type: 'error', text: data.error });
    }
    setLoadingMe(false);
  }, [loadPosts]);

  // Moves the server queue forward while the page is open
  const kickWorker = useCallback(async () => {
    if (tickingRef.current) return;
    tickingRef.current = true;
    try {
      await api('/api/worker/tick', { method: 'POST' });
      await loadPosts();
    } finally {
      tickingRef.current = false;
    }
  }, [loadPosts]);

  // Website login (email/password or Google)
  useEffect(() => {
    const urlError = readAuthErrorFromUrl();
    if (urlError) setAuthMessage({ type: 'error', text: urlError });

    let supabase;
    try {
      supabase = getBrowserSupabase();
    } catch (err) {
      setAuthMessage({ type: 'error', text: err.message });
      setAuthReady(true);
      return undefined;
    }

    supabase.auth.getSession().then(({ data }) => {
      setAuthUser(data?.session?.user || null);
      setAuthReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') {
        setAuthUser(null);
        return;
      }
      if (session?.user) {
        setAuthUser((prev) => (prev?.id === session.user.id ? prev : session.user));
      }
    });
    return () => sub?.subscription?.unsubscribe();
  }, []);

  const authUserId = authUser?.id || null;

  useEffect(() => {
    if (!authUserId) return;
    const params = new URLSearchParams(window.location.search);
    const err = params.get('error');
    const connected = params.get('connected');
    if (err) {
      setBanner({ type: 'error', text: err });
      window.history.replaceState({}, '', '/');
    } else if (connected) {
      setBanner({ type: 'success', text: 'Instagram account connected successfully!' });
      window.history.replaceState({}, '', '/');
    }
    if (window.location.hash.includes('access_token')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    loadMe();
  }, [authUserId, loadMe]);

  // Auto-poll: fast while publishing, slow while only scheduled reels wait
  useEffect(() => {
    if (!account) return undefined;
    const active = hasActiveWork(posts);
    const scheduled = hasScheduled(posts);
    if (!active && !scheduled) return undefined;
    const id = setInterval(kickWorker, active ? 6000 : 30000);
    return () => clearInterval(id);
  }, [account, posts, kickWorker]);

  // Auto-hide success banners
  useEffect(() => {
    if (banner && !banner.text) {
      setBanner(null);
      return undefined;
    }
    if (banner?.type !== 'success') return undefined;
    const t = setTimeout(() => setBanner(null), 5000);
    return () => clearTimeout(t);
  }, [banner]);

  async function refreshStats() {
    setSyncing(true);
    const { ok, data } = await api('/api/reels/sync', { method: 'POST' });
    if (!ok) setBanner({ type: 'error', text: data.error });
    await loadPosts();
    setSyncing(false);
  }

  async function switchAccount(igUserId) {
    const { ok, data } = await api('/api/accounts/switch', {
      method: 'POST',
      body: JSON.stringify({ igUserId }),
    });
    if (!ok) {
      setBanner({ type: 'error', text: data.error });
      return;
    }
    setPosts([]);
    await loadMe();
  }

  async function signOut() {
    await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({ signout: true }) });
    try {
      await getBrowserSupabase().auth.signOut();
    } catch {}
    setMe(null);
    setPosts([]);
    setPlan(null);
    setBanner(null);
    setAuthUser(null);
    setAuthMessage({ type: 'success', text: 'You have been logged out.' });
  }

  async function disconnect(all) {
    await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({ all: Boolean(all) }) });
    setBanner({ type: 'success', text: 'Instagram account disconnected.' });
    await loadMe();
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-pink-400" />
      </div>
    );
  }

  if (!authUser) {
    return <AuthScreen initialMessage={authMessage} />;
  }

  const published = posts.filter((p) => p.status === 'published');
  const totalViews = published.reduce((s, p) => s + Number(p.views_count || 0), 0);
  const totalLikes = published.reduce((s, p) => s + Number(p.likes_count || 0), 0);
  const totalComments = published.reduce((s, p) => s + Number(p.comments_count || 0), 0);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 via-rose-500 to-orange-400 shadow-lg shadow-pink-500/20">
              <Instagram className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="flex min-w-0 items-center gap-1.5 text-base font-bold tracking-tight">
                <span className="truncate">Reelmaster m4u</span>
                {plan?.premium && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                    <Crown className="h-3 w-3" /> PRO
                  </span>
                )}
              </h1>
              <p className="hidden text-xs text-zinc-400 sm:block">Bulk Instagram Reels Publisher</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <InstallButton />
            {account ? (
              <AccountSwitcher
                account={account}
                accounts={me.accounts || []}
                onSwitch={switchAccount}
                onDisconnect={disconnect}
              />
            ) : (
              <a
                href="/api/auth/instagram"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-orange-400 px-3 text-xs font-semibold text-white hover:opacity-95"
              >
                <Instagram className="h-3.5 w-3.5" />
                Connect
              </a>
            )}
            <button
              type="button"
              onClick={signOut}
              title={`Logout ${authUser.email || ''}`}
              aria-label="Logout"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <NewPasswordModal
        open={recovery}
        onDone={(saved) => {
          setRecovery(false);
          if (saved) setBanner({ type: 'success', text: 'New password saved.' });
        }}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:py-8">
        <p className="truncate text-xs text-zinc-500">
          Logged in as <span className="font-semibold text-zinc-300">{authUser.email}</span>
        </p>
        {banner && (
          <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
            <div
              role={banner.type === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full max-w-md animate-fade-in items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-2xl ${
                banner.type === 'error' ? 'bg-red-600 shadow-red-600/30' : 'bg-emerald-600 shadow-emerald-600/30'
              }`}
            >
              {banner.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                {banner.type === 'error' && <strong className="mr-1">Error:</strong>}
                {banner.text}
              </span>
              <button
                onClick={() => setBanner(null)}
                className="-mr-1 shrink-0 rounded-md p-0.5 text-white/80 hover:bg-white/15 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {loadingMe ? (
          <div className="flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-16">
            <Loader2 className="h-6 w-6 animate-spin text-pink-400" />
          </div>
        ) : !account ? (
          <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 px-6 py-12 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-orange-400 shadow-xl shadow-pink-500/20">
              <Instagram className="h-7 w-7 text-white" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight">Connect Instagram in One Click</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
              Upload and schedule multiple Reels from your gallery with custom captions, get every
              Reel link automatically, and track views, likes & comments for Reels uploaded through
              Reelmaster m4u.
            </p>
            <a
              href="/api/auth/instagram"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95"
            >
              <Instagram className="h-4 w-4" />
              Connect Instagram Account
            </a>
            <div className="mx-auto mt-8 grid max-w-lg gap-3 text-left sm:grid-cols-3">
              {[
                [Layers, 'Bulk upload', 'Up to 50 reels at once'],
                [CalendarClock, 'Schedule', 'Pick date & time'],
                [BarChart3, 'Analytics', 'Views, likes, best time'],
              ].map(([Icon, title, text]) => (
                <div key={title} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                  <Icon className="h-4 w-4 text-pink-400" />
                  <p className="mt-1.5 text-xs font-semibold">{title}</p>
                  <p className="text-[11px] text-zinc-500">{text}</p>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <>
            {me.tokenExpiringSoon && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                <span>Instagram login जल्द expire होगा। Reels चलती रहें, इसके लिए दोबारा connect करें।</span>
                <a
                  href="/api/auth/instagram"
                  className="rounded-lg bg-amber-500/20 px-3 py-1 text-xs font-semibold hover:bg-amber-500/30"
                >
                  Reconnect
                </a>
              </div>
            )}

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="col-span-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:col-span-1">
                <p className="text-xs text-zinc-400">Connected Account</p>
                <p className="mt-1 truncate text-base font-semibold text-pink-400">@{account.ig_username}</p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1 text-xs text-zinc-400">
                  <Eye className="h-3.5 w-3.5" /> App Views
                </p>
                <p className="mt-1 text-xl font-bold">{formatNum(totalViews)}</p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="flex items-center gap-1 text-xs text-zinc-400">
                  <Heart className="h-3.5 w-3.5 text-pink-400" /> App Likes
                </p>
                <p className="mt-1 text-xl font-bold">{formatNum(totalLikes)}</p>
              </div>
              <div className="col-span-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:col-span-1">
                <p className="flex items-center gap-1 text-xs text-zinc-400">
                  <MessageCircle className="h-3.5 w-3.5 text-sky-400" /> App Comments
                </p>
                <p className="mt-1 text-xl font-bold">{formatNum(totalComments)}</p>
              </div>
            </section>

            <AnnouncementBar announcement={me.announcement} />

            <PremiumCard plan={plan} onUpgraded={loadMe} onMessage={setBanner} />

            <Uploader
              key={account.ig_user_id}
              plan={plan}
              storage={storage}
              maxUploadMB={me.maxUploadMB || 50}
              posts={posts}
              onQueued={kickWorker}
              onWorkerKick={kickWorker}
              onMessage={setBanner}
            />

            <PostsList
              posts={posts}
              syncing={syncing}
              onRefresh={refreshStats}
              onChanged={kickWorker}
              onMessage={setBanner}
            />

            <Analytics posts={posts} />

            <ExtrasPanel accountId={account.ig_user_id} onMessage={setBanner} />
          </>
        )}
      </main>

      <footer className="border-t border-zinc-900 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center text-xs text-zinc-500">
        <div className="flex items-center justify-center gap-4">
          <Link href="/privacy" className="hover:text-zinc-300">
            Privacy Policy
          </Link>
          <Link href="/data-deletion" className="hover:text-zinc-300">
            Data Deletion
          </Link>
        </div>
      </footer>
    </div>
  );
}
