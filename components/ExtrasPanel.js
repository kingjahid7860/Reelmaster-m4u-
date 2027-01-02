'use client';

import { useEffect, useState } from 'react';
import { Gift, Bell, Copy, Check, Loader2, Megaphone } from 'lucide-react';
import { api } from '@/lib/client';

const TONE = {
  info: 'border-sky-500/30 bg-sky-500/10 text-sky-200',
  offer: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
};

/** Message from the admin shown on top of the website. */
export function AnnouncementBar({ announcement }) {
  const [hidden, setHidden] = useState(false);
  if (!announcement?.text || hidden) return null;
  return (
    <div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${TONE[announcement.tone] || TONE.info}`}>
      <Megaphone className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{announcement.text}</p>
      <button onClick={() => setHidden(true)} className="text-xs opacity-70 hover:opacity-100" aria-label="Close">
        ✕
      </button>
    </div>
  );
}

/** Saves ?ref=CODE from the link and claims it once the user is logged in. */
export function useReferralClaim(enabled, onMessage) {
  useEffect(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('ref');
      if (code) localStorage.setItem('rm_ref', code.toUpperCase().slice(0, 20));
    } catch {
      // ignore
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let code = null;
    try {
      code = localStorage.getItem('rm_ref');
    } catch {
      return;
    }
    if (!code) return;
    api('/api/referral/claim', { method: 'POST', body: JSON.stringify({ code }) }).then(({ ok, data }) => {
      try {
        localStorage.removeItem('rm_ref');
      } catch {
        // ignore
      }
      if (ok && !data.already) onMessage?.({ type: 'success', text: '🎁 Invite link saved! Welcome to Reelmaster.' });
    });
  }, [enabled, onMessage]);
}

export default function ExtrasPanel({ accountId, onMessage }) {
  const [ref, setRef] = useState(null);
  const [tg, setTg] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setRef(null);
    setTg(null);
    api('/api/referral').then(({ ok, data }) => ok && setRef(data));
    api('/api/telegram/link').then(({ ok, data }) => ok && setTg(data));
  }, [accountId]);

  // When the user comes back from Telegram, check again if the chat is connected
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== 'visible') return;
      api('/api/telegram/link').then(({ ok, data }) => {
        if (!ok) return;
        setTg((prev) => {
          if (prev && !prev.connected && data.connected) {
            onMessage?.({ type: 'success', text: 'Telegram connected! You will get alerts there.' });
          }
          return data;
        });
      });
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [onMessage]);

  async function telegram(action) {
    setBusy(action);
    const { ok, data } = await api('/api/telegram/link', { method: 'POST', body: JSON.stringify({ action }) });
    setBusy('');
    if (!ok) return onMessage?.({ type: 'error', text: data.error });
    if (action === 'connect' && data.url) {
      onMessage?.({ type: 'success', text: 'Telegram is opening. Press "Start" in the bot chat, then come back here.' });
      // Same tab: phones open the Telegram app directly (pop-ups are often blocked)
      window.location.href = data.url;
    } else if (action === 'disconnect') {
      setTg((t) => ({ ...t, connected: false }));
      onMessage?.({ type: 'success', text: 'Telegram disconnected.' });
    } else if (action === 'test') {
      onMessage?.({ type: 'success', text: 'Test alert sent. Check Telegram.' });
    }
  }

  return (
    <section className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Gift className="h-4 w-4 text-emerald-400" /> Invite friends
        </p>
        {!ref ? (
          <p className="mt-2 text-xs text-zinc-500">Loading…</p>
        ) : (
          <>
            <p className="mt-1 text-xs text-zinc-400">
              {ref.rewardDays > 0
                ? `दोस्त Premium ले तो आपको ${ref.rewardDays} दिन Premium free।`
                : 'अपना link दोस्तों को भेजें।'}
            </p>
            <div className="mt-2 flex gap-2">
              <input readOnly value={ref.link} className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-300" />
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(ref.link).catch(() => null);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 text-xs text-zinc-200 hover:bg-zinc-700"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy
              </button>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              Joined: {ref.joined} · Paid: {ref.paid}
            </p>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Bell className="h-4 w-4 text-sky-400" /> Alerts on Telegram
        </p>
        {!tg ? (
          <p className="mt-2 text-xs text-zinc-500">Loading…</p>
        ) : !tg.available ? (
          <p className="mt-2 text-xs text-zinc-500">Telegram alerts जल्द आ रहे हैं।</p>
        ) : (
          <>
            <p className="mt-1 text-xs text-zinc-400">Reel publish या fail होते ही Telegram पर message आएगा।</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {tg.connected ? (
                <>
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs text-emerald-300">✅ Connected</span>
                  <button onClick={() => telegram('test')} className="rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700">
                    {busy === 'test' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Send test'}
                  </button>
                  <button onClick={() => telegram('disconnect')} className="rounded-lg px-2.5 py-1.5 text-xs text-zinc-500 hover:text-red-400">
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  onClick={() => telegram('connect')}
                  disabled={busy === 'connect'}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  {busy === 'connect' ? 'Opening…' : 'Connect Telegram'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
