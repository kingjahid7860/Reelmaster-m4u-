'use client';

import { useState } from 'react';
import { Crown, Loader2, Sparkles, Check } from 'lucide-react';
import { api } from '@/lib/client';

function loadRazorpay() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

const PERKS = [
  'Unlimited reels every day (Free = limited per day)',
  'Unlimited scheduled reels & retries',
];

export default function PremiumCard({ plan, onUpgraded, onMessage }) {
  const [loading, setLoading] = useState(false);

  if (!plan) return null;

  if (plan.premium) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-pink-500/10 to-orange-500/10 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500">
            <Crown className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold">Premium active</p>
            <p className="text-xs text-zinc-400">
              Unlimited reels until {new Date(plan.premiumUntil).toLocaleDateString()}
            </p>
          </div>
        </div>
        {plan.paymentsEnabled && (
          <button
            onClick={upgrade}
            disabled={loading}
            className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"
          >
            {loading ? 'Opening…' : `Extend ${plan.premiumDays} days`}
          </button>
        )}
      </section>
    );
  }

  async function upgrade() {
    if (!plan.paymentsEnabled) {
      onMessage?.({ type: 'error', text: 'Payments are not set up yet. Please contact the admin.' });
      return;
    }
    setLoading(true);
    try {
      const ok = await loadRazorpay();
      if (!ok) throw new Error('Could not load Razorpay. Check your internet connection.');

      const { ok: created, data } = await api('/api/billing/order', { method: 'POST' });
      if (!created) throw new Error(data.error);

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: 'Reelmaster m4u',
        description: `Premium — ${data.days} days`,
        notes: { instagram: data.username },
        theme: { color: '#ec4899' },
        handler: async (response) => {
          const { ok: verified, data: v } = await api('/api/billing/verify', {
            method: 'POST',
            body: JSON.stringify(response),
          });
          if (verified) {
            onMessage?.({ type: 'success', text: '🎉 Premium activated! Enjoy unlimited reels.' });
            onUpgraded?.();
          } else {
            onMessage?.({ type: 'error', text: v.error || 'Payment verification failed.' });
          }
        },
        modal: { ondismiss: () => setLoading(false) },
      });
      rzp.on('payment.failed', (r) => {
        onMessage?.({ type: 'error', text: r?.error?.description || 'Payment failed.' });
      });
      rzp.open();
    } catch (err) {
      onMessage?.({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  const used = plan.usedToday || 0;
  const limit = plan.dailyLimit || 0;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-pink-500/30 bg-gradient-to-br from-pink-500/10 via-zinc-900/60 to-orange-500/10 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-pink-400" /> Free plan — {used}/{limit} reels used today
          </p>
          <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-500 to-orange-400 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <ul className="mt-3 grid gap-1 text-xs text-zinc-400 sm:grid-cols-2">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> {p}
              </li>
            ))}
          </ul>
        </div>
        <button
          onClick={upgrade}
          disabled={loading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
          Go Premium — ₹{plan.priceInr}/{plan.premiumDays} days
        </button>
      </div>
    </section>
  );
}
