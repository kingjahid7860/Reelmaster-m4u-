'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Crown, Sparkles, Check, RefreshCw, Clock, QrCode, ChevronRight } from 'lucide-react';
import { api } from '@/lib/client';

const daysText = (d) => (Number(d) === 30 ? 'month' : Number(d) === 365 ? 'year' : `${d} days`);

/**
 * Premium box on the home page.
 * Every payment (Razorpay or UPI QR) now happens on its own page: /premium
 */
export default function PremiumCard({ plan, onUpgraded, onMessage }) {
  const [pending, setPending] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const loadPending = useCallback(async () => {
    const { ok, data } = await api('/api/billing/upi');
    if (ok) setPending(data.pending || null);
  }, []);

  useEffect(() => {
    if (plan) loadPending();
  }, [plan, loadPending]);

  if (!plan) return null;

  const plans = plan.plans || [];
  const first = plans[0] || null;
  const introFirst = first?.introAvailable;

  async function stopAutopay() {
    if (!confirm('AutoPay बंद करें? Premium अपनी end date तक चलता रहेगा।')) return;
    setCancelling(true);
    const { ok, data } = await api('/api/billing/cancel', { method: 'POST' });
    setCancelling(false);
    if (!ok) return onMessage?.({ type: 'error', text: data.error });
    onMessage?.({ type: 'success', text: 'AutoPay बंद हो गया।' });
    onUpgraded?.();
  }

  const pendingNotice = pending && (
    <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">
        आपका ₹{Number(pending.amount_inr).toLocaleString('en-IN')} का payment (UTR {pending.utr}) admin approval के लिए
        रुका है।
      </span>
    </p>
  );

  const goButton = (label) => (
    <Link
      href="/premium"
      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95"
    >
      <Crown className="h-4 w-4" />
      {label}
      <ChevronRight className="h-4 w-4" />
    </Link>
  );

  if (plan.premium) {
    return (
      <section className="rounded-2xl border-2 border-amber-400/60 bg-gradient-to-r from-amber-500/15 via-pink-500/10 to-orange-500/15 p-4 shadow-lg shadow-amber-500/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-md shadow-amber-500/30">
              <Crown className="h-6 w-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-1.5 text-base font-bold">
                {plan.planName || 'Premium'} active
                <span className="rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  PRO
                </span>
              </p>
              <p className="text-xs text-zinc-400">
                {plan.monthlyReelLimit !== null && plan.monthlyReelLimit !== undefined
                  ? `${plan.usedThisMonth || 0}/${plan.monthlyReelLimit} reels this month · `
                  : plan.dailyLimit
                  ? `${plan.usedToday}/${plan.dailyLimit} reels today · `
                  : 'Unlimited reels · '}
                till {new Date(plan.premiumUntil).toLocaleDateString('en-IN')}
              </p>
              {plan.autopay && (
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-400">
                  <RefreshCw className="h-3 w-3" /> AutoPay on ({plan.autopay.status})
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {plan.autopay ? (
              <button
                onClick={stopAutopay}
                disabled={cancelling}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-50"
              >
                {cancelling ? 'Stopping…' : 'Stop AutoPay'}
              </button>
            ) : (
              goButton('Extend')
            )}
          </div>
        </div>
        {pendingNotice}
      </section>
    );
  }

  const monthly = plan.monthlyReelLimit !== null && plan.monthlyReelLimit !== undefined;
  const used = monthly ? plan.usedThisMonth || 0 : plan.usedToday || 0;
  const limit = monthly ? plan.monthlyReelLimit : plan.dailyLimit || 0;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-pink-500/30 bg-gradient-to-br from-pink-500/10 via-zinc-900/60 to-orange-500/10 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-pink-400" /> Free plan — {used}/{limit} reels used {monthly ? 'this month' : 'today'}
          </p>
          <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-500 to-orange-400 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <ul className="mt-3 grid gap-1 text-xs text-zinc-400 sm:grid-cols-2">
            <li className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              {first?.monthlyReelLimit === null || first?.monthlyReelLimit === undefined
                ? 'Unlimited reels'
                : `${first.monthlyReelLimit} reels / month`}
            </li>
            <li className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Comment-to-DM{' '}
              {first?.automationLimit === null || first?.automationLimit === undefined ? 'unlimited' : `${first.automationLimit} reels/month`}
            </li>
            <li className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" /> Watermark-free logo videos + live insights
            </li>
            <li className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" /> Scheduling, retries & auto first comment
            </li>
            <li className="flex items-center gap-1.5">
              <QrCode className="h-3.5 w-3.5 text-emerald-400" /> QR / UPI से pay करें
            </li>
          </ul>
          {introFirst && first && (
            <p className="mt-3 text-xs font-semibold text-emerald-400">
              🎁 Offer: पहला {daysText(first.introDays)} सिर्फ ₹{first.introPriceInr}, फिर ₹{first.priceInr}/
              {daysText(first.days)}
            </p>
          )}
          {pendingNotice}
        </div>
        {first && goButton(introFirst ? `Start — ₹${first.introPriceInr}` : `Go Premium — ₹${first.priceInr}`)}
      </div>
    </section>
  );
}
