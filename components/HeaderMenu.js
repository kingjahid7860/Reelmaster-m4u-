'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  MoreVertical,
  Download,
  Crown,
  LogOut,
  RefreshCw,
  Plus,
  Shield,
  Trash2,
  CheckCircle2,
  X,
  Sparkles,
  Bot,
  Stamp,
} from 'lucide-react';

/** Three-dot menu in the top-right corner: Install app, Premium, links and Logout. */
export default function HeaderMenu({ email, plan, hasAccount, onLogout, onRefresh }) {
  const [open, setOpen] = useState(false);
  const [deferred, setDeferred] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [tip, setTip] = useState(null); // 'ios' | 'browser'
  const [loggingOut, setLoggingOut] = useState(false);
  const ref = useRef(null);

  // Install (PWA) support
  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    setInstalled(standalone);
    setIsIos(/iphone|ipad|ipod/i.test(window.navigator.userAgent));

    function onPrompt(e) {
      e.preventDefault();
      setDeferred(e);
    }
    function onInstalled() {
      setInstalled(true);
      setDeferred(null);
    }
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Close on outside tap / Escape
  useEffect(() => {
    if (!open) return undefined;
    function close(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function install() {
    setOpen(false);
    if (deferred) {
      deferred.prompt();
      await deferred.userChoice.catch(() => null);
      setDeferred(null);
      return;
    }
    setTip(isIos ? 'ios' : 'browser');
  }

  async function logout() {
    setLoggingOut(true);
    setOpen(false);
    try {
      await onLogout?.();
    } finally {
      setLoggingOut(false);
    }
  }

  const premium = Boolean(plan?.premium);
  const itemCls =
    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-zinc-200 hover:bg-zinc-800';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="More options"
        aria-expanded={open}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] animate-fade-in overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl">
          {/* Who is logged in + plan */}
          <div className="border-b border-zinc-800 px-3 py-3">
            <p className="text-[11px] uppercase tracking-wide text-zinc-500">Logged in as</p>
            <p className="truncate text-sm font-semibold text-zinc-100">{email || '—'}</p>
            {plan && (
              <div className="mt-2">
                {premium ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1 text-[11px] font-bold text-white">
                    <Crown className="h-3.5 w-3.5" /> {plan.planName || 'Premium'} · till{' '}
                    {plan.premiumUntil ? new Date(plan.premiumUntil).toLocaleDateString('en-IN') : '—'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-300">
                    <Sparkles className="h-3.5 w-3.5" /> Free plan
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="p-1">
            {hasAccount && (
              <Link href="/comment-automation" onClick={() => setOpen(false)} className={itemCls}>
                <Bot className="h-4 w-4 text-pink-400" />
                <span className="flex-1">Comment-to-DM Automation</span>
              </Link>
            )}
            {hasAccount && (
              <Link href="/brand-studio" onClick={() => setOpen(false)} className={itemCls}>
                <Stamp className="h-4 w-4 text-orange-300" />
                <span className="flex-1">Logo Branding Studio</span>
              </Link>
            )}
            {hasAccount && (
              <Link href="/premium" onClick={() => setOpen(false)} className={itemCls}>
                <Crown className="h-4 w-4 text-amber-400" />
                <span className="flex-1">{premium ? 'Premium plan / Extend' : 'Go Premium (QR / UPI)'}</span>
              </Link>
            )}

            <button type="button" onClick={install} disabled={installed} className={`${itemCls} disabled:opacity-60`}>
              {installed ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Download className="h-4 w-4" />}
              <span className="flex-1">{installed ? 'App installed' : 'Download / Install App'}</span>
            </button>

            {hasAccount && onRefresh && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onRefresh();
                }}
                className={itemCls}
              >
                <RefreshCw className="h-4 w-4" />
                <span className="flex-1">Refresh views &amp; likes</span>
              </button>
            )}

            <a href="/api/auth/instagram" className={itemCls}>
              <Plus className="h-4 w-4" />
              <span className="flex-1">{hasAccount ? 'Add Instagram account' : 'Connect Instagram'}</span>
            </a>
          </div>

          <div className="border-t border-zinc-800 p-1">
            <Link href="/privacy" onClick={() => setOpen(false)} className={itemCls}>
              <Shield className="h-4 w-4" />
              <span className="flex-1">Privacy Policy</span>
            </Link>
            <Link href="/data-deletion" onClick={() => setOpen(false)} className={itemCls}>
              <Trash2 className="h-4 w-4" />
              <span className="flex-1">Data Deletion</span>
            </Link>
          </div>

          <div className="border-t border-zinc-800 p-1">
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-red-400 hover:bg-red-500/10 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              <span className="flex-1">Logout</span>
            </button>
          </div>
        </div>
      )}

      {tip && (
        <div className="fixed inset-x-3 bottom-4 z-[80] animate-fade-in rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold">Install Reelmaster app</p>
              {tip === 'ios' ? (
                <p className="mt-1 text-xs text-zinc-400">
                  Safari में नीचे <strong>Share</strong> बटन दबाएँ, फिर <strong>Add to Home Screen</strong> चुनें।
                </p>
              ) : (
                <p className="mt-1 text-xs text-zinc-400">
                  Browser के ऊपर वाले <strong>⋮ menu</strong> में जाएँ और <strong>Install app</strong> या{' '}
                  <strong>Add to Home screen</strong> दबाएँ।
                </p>
              )}
            </div>
            <button onClick={() => setTip(null)} className="text-zinc-500" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
