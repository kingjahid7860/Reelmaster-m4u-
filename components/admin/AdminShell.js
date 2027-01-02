'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldCheck,
  ArrowLeft,
  LayoutDashboard,
  Users,
  Video,
  IndianRupee,
  Settings,
  Activity,
  LogOut,
  Menu,
  X,
  Loader2,
  Crown,
  Ticket,
  Sparkles,
  Wrench,
  QrCode,
  HardDrive,
  RotateCcw,
} from 'lucide-react';
import { getSupabasePublic } from '@/lib/supabase';
import { adminApi } from '@/components/admin/ui';

const NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/reels', label: 'Reels', icon: Video },
  { href: '/admin/storage', label: 'Storage cleanup', icon: HardDrive },
  { href: '/admin/jobs', label: 'Jobs & Tokens', icon: RotateCcw },
  { href: '/admin/payments', label: 'Payments', icon: IndianRupee },
  { href: '/admin/upi', label: 'UPI / QR', icon: QrCode },
  { href: '/admin/plans', label: 'Plans', icon: Crown },
  { href: '/admin/coupons', label: 'Coupons', icon: Ticket },
  { href: '/admin/captions', label: 'Captions', icon: Sparkles },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
  { href: '/admin/tools', label: 'Tools & Export', icon: Wrench },
  { href: '/admin/system', label: 'System & Logs', icon: Activity },
];

let browserSupabase = null;
function getBrowserSupabase() {
  if (!browserSupabase) browserSupabase = getSupabasePublic();
  return browserSupabase;
}

function LoginForm({ onLoggedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // After Google redirects back, exchange the Google session for an admin login
  useEffect(() => {
    let supabase;
    try {
      supabase = getBrowserSupabase();
    } catch {
      return undefined;
    }
    let done = false;
    const tryToken = async (session) => {
      const token = session?.access_token;
      if (!token || done) return;
      done = true;
      setLoading(true);
      const { ok, data } = await adminApi('/api/admin/login', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {}
      setLoading(false);
      if (ok) onLoggedIn(data.email);
      else setError(data.error);
    };
    supabase.auth.getSession().then(({ data }) => tryToken(data?.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => tryToken(session));
    return () => sub?.subscription?.unsubscribe();
  }, [onLoggedIn]);

  async function submit(e) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter both Gmail and password.');
      return;
    }
    setLoading(true);
    setError('');
    const { ok, data } = await adminApi('/api/admin/login', {
      method: 'POST',
      body: { email: email.trim(), password: password.trim() },
    });
    setLoading(false);
    if (ok) onLoggedIn(data.email);
    else setError(data.error);
  }

  async function google() {
    setError('');
    try {
      const { error: err } = await getBrowserSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/admin`, queryParams: { prompt: 'select_account' } },
      });
      if (err) setError(err.message);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-pink-500" />
          <h1 className="text-lg font-bold">Reelmaster Admin</h1>
        </div>
        <p className="text-xs text-zinc-400">Sign in with your authorized admin Gmail and password.</p>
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
        {error && <p className="text-xs text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-pink-500 to-orange-400 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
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
          onClick={google}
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
        <Link href="/" className="flex items-center justify-center gap-1 text-xs text-zinc-400 hover:underline">
          <ArrowLeft className="h-3 w-3" /> Back to App
        </Link>
      </form>
    </div>
  );
}

export default function AdminShell({ children }) {
  const pathname = usePathname();
  const [state, setState] = useState({ loading: true, email: null });
  const [open, setOpen] = useState(false);

  const check = useCallback(async () => {
    const { ok, data } = await adminApi('/api/admin/me');
    setState({ loading: false, email: ok && data.loggedIn ? data.email : null });
  }, []);

  useEffect(() => {
    check();
    const onLogout = () => setState({ loading: false, email: null });
    window.addEventListener('rm-admin-logout', onLogout);
    return () => window.removeEventListener('rm-admin-logout', onLogout);
  }, [check]);

  useEffect(() => setOpen(false), [pathname]);

  const onLoggedIn = useCallback((email) => setState({ loading: false, email }), []);

  async function logout() {
    await adminApi('/api/admin/logout', { method: 'POST' });
    setState({ loading: false, email: null });
  }

  if (state.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }
  if (!state.email) return <LoginForm onLoggedIn={onLoggedIn} />;

  const isActive = (href) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));

  const nav = (
    <nav className="space-y-1">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
            isActive(href)
              ? 'bg-gradient-to-r from-pink-500 to-orange-400 font-semibold text-white'
              : 'text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          <Icon className="h-4 w-4" />
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setOpen(true)} className="rounded-lg p-1.5 hover:bg-zinc-800 lg:hidden" aria-label="Menu">
              <Menu className="h-5 w-5" />
            </button>
            <ShieldCheck className="h-5 w-5 text-pink-500" />
            <h1 className="text-sm font-bold sm:text-base">Reelmaster Admin</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-zinc-400 sm:inline">{state.email}</span>
            <Link href="/" className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs hover:bg-zinc-800">
              App
            </Link>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs hover:bg-zinc-800"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 border-r border-zinc-800 bg-zinc-950 p-4">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-bold">Menu</span>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1 hover:bg-zinc-800" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      )}

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6">
        <aside className="sticky top-20 hidden h-fit w-56 shrink-0 lg:block">{nav}</aside>
        <main className="min-w-0 flex-1 space-y-5 animate-fade-in">{children}</main>
      </div>
    </div>
  );
}
