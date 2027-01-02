'use client';

import { useCallback, useEffect, useState } from 'react';
import { Crown, Loader2, Sparkles, Check, Tag, RefreshCw, X, Copy, Clock, Smartphone, QrCode } from 'lucide-react';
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

const daysText = (d) => (Number(d) === 30 ? 'month' : Number(d) === 365 ? 'year' : `${d} days`);

/** Pop-up: QR code + UPI ID + amount, and a box for the UTR number. */
function UpiModal({ info, onClose, onSubmitted, onMessage }) {
  const [utr, setUtr] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const upiLink = info.upiId
    ? `upi://pay?pa=${encodeURIComponent(info.upiId)}&pn=${encodeURIComponent(info.upiName || 'Reelmaster m4u')}&am=${encodeURIComponent(
        Number(info.amountInr).toFixed(2)
      )}&cu=INR&tn=${encodeURIComponent(`Reelmaster ${info.planName || 'Premium'}`)}`
    : null;

  async function submit(e) {
    e.preventDefault();
    const code = utr.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z0-9]{6,30}$/.test(code)) {
      setError('Please enter a valid UTR / transaction ID (usually 12 digits).');
      return;
    }
    setError('');
    setSending(true);
    const { ok, data } = await api('/api/billing/upi', {
      method: 'POST',
      body: JSON.stringify({ planId: info.planId, coupon: info.couponCode || '', utr: code }),
    });
    setSending(false);
    if (!ok) {
      setError(data.error || 'Could not submit. Please try again.');
      return;
    }
    onMessage?.({ type: 'success', text: 'Payment submitted. Waiting for admin approval.' });
    onSubmitted?.(data.pending || null);
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full max-w-md animate-fade-in overflow-y-auto rounded-t-2xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-base font-bold">
              <QrCode className="h-5 w-5 shrink-0 text-pink-400" /> Pay with UPI
            </p>
            <p className="text-xs text-zinc-400">
              {info.planName} · {daysText(info.days)}
            </p>
          </div>
          <button onClick={onClose} className="shrink-0 rounded-lg p-1 text-zinc-400 hover:bg-zinc-800" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="rounded-xl bg-gradient-to-r from-pink-500/10 to-orange-400/10 p-3 text-center">
          <p className="text-xs text-zinc-400">Amount to pay</p>
          <p className="text-2xl font-extrabold">₹{Number(info.amountInr).toLocaleString('en-IN')}</p>
        </div>

        {info.qr && (
          <div className="mx-auto mt-4 w-full max-w-[260px] overflow-hidden rounded-xl border border-zinc-800 bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={info.qr} alt="UPI QR code" className="h-auto w-full object-contain" />
          </div>
        )}

        {info.upiId && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">
            <span className="text-xs text-zinc-500">UPI ID</span>
            <span className="min-w-0 flex-1 truncate font-semibold">{info.upiId}</span>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(info.upiId).catch(() => null);
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-xs hover:bg-zinc-700"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy
            </button>
          </div>
        )}

        {upiLink && (
          <a
            href={upiLink}
            className="mt-2 flex items-center justify-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 sm:hidden"
          >
            <Smartphone className="h-4 w-4" /> Open UPI app (GPay / PhonePe / Paytm)
          </a>
        )}

        <ol className="mt-4 list-decimal space-y-1 pl-5 text-xs text-zinc-400">
          <li>Scan the QR code or pay to the UPI ID above.</li>
          <li>Pay exactly ₹{Number(info.amountInr).toLocaleString('en-IN')}.</li>
          <li>Copy the UTR / transaction ID from your UPI app and enter it below.</li>
        </ol>

        <form onSubmit={submit} className="mt-3 space-y-2">
          <input
            value={utr}
            onChange={(e) => {
              setUtr(e.target.value.toUpperCase().slice(0, 30));
              setError('');
            }}
            inputMode="text"
            autoComplete="off"
            placeholder="Enter UTR / transaction ID (12 digits)"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm tracking-wide outline-none focus:border-pink-500"
          />
          {error && (
            <p className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={sending || !utr.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit for approval
          </button>
          <p className="text-center text-[11px] text-zinc-500">Premium starts after the admin checks and approves your payment.</p>
        </form>
      </div>
    </div>
  );
}

export default function PremiumCard({ plan, onUpgraded, onMessage }) {
  const [loading, setLoading] = useState(false);
  const [planId, setPlanId] = useState('');
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState(null);
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [upi, setUpi] = useState(null); // { enabled, pending }
  const [upiInfo, setUpiInfo] = useState(null);

  const plans = plan?.plans || [];
  const selected = plans.find((p) => p.id === planId) || plans[0] || null;
  const autopay = plan?.billingMode === 'autopay';

  useEffect(() => {
    if (!planId && plans[0]) setPlanId(plans[0].id);
  }, [plans, planId]);

  useEffect(() => {
    setQuote(null);
  }, [planId]);

  const paymentsEnabled = Boolean(plan?.paymentsEnabled);
  const loadUpi = useCallback(async () => {
    const { ok, data } = await api('/api/billing/upi');
    if (ok) setUpi({ enabled: Boolean(data.enabled), pending: data.pending || null });
  }, []);

  useEffect(() => {
    if (!plan || paymentsEnabled) return;
    loadUpi();
  }, [plan, paymentsEnabled, loadUpi]);

  if (!plan) return null;

  const upiEnabled = !paymentsEnabled && Boolean(upi?.enabled);
  const canPay = paymentsEnabled || upiEnabled;

  async function openUpi() {
    setLoading(true);
    const params = new URLSearchParams({ full: '1' });
    if (selected?.id) params.set('planId', selected.id);
    if (quote?.couponCode) params.set('coupon', quote.couponCode);
    const { ok, data } = await api(`/api/billing/upi?${params.toString()}`);
    setLoading(false);
    if (!ok) {
      onMessage?.({ type: 'error', text: data.error });
      return;
    }
    if (!data.qr && !data.upiId) {
      onMessage?.({ type: 'error', text: 'Payments are not set up yet. Please contact the admin.' });
      return;
    }
    setUpiInfo({ ...data, planId: selected?.id || null });
  }

  async function applyCoupon() {
    if (!coupon.trim() || !selected) return;
    setChecking(true);
    const { ok, data } = await api('/api/billing/quote', {
      method: 'POST',
      body: JSON.stringify({ planId: selected.id, coupon: coupon.trim() }),
    });
    setChecking(false);
    if (!ok) {
      setQuote(null);
      onMessage?.({ type: 'error', text: data.error });
      return;
    }
    setQuote(data);
    onMessage?.({ type: 'success', text: `Coupon लग गया! ₹${data.discountInr} की छूट।` });
  }

  async function upgrade() {
    if (!plan.paymentsEnabled) {
      if (upiEnabled) {
        await openUpi();
        return;
      }
      onMessage?.({ type: 'error', text: 'Payments are not set up yet. Please contact the admin.' });
      return;
    }
    setLoading(true);
    try {
      const ok = await loadRazorpay();
      if (!ok) throw new Error('Could not load Razorpay. Check your internet connection.');

      const { ok: created, data } = await api('/api/billing/order', {
        method: 'POST',
        body: JSON.stringify({ planId: selected?.id, coupon: quote?.couponCode || '' }),
      });
      if (!created) throw new Error(data.error);

      const options = {
        key: data.keyId,
        name: 'Reelmaster m4u',
        notes: { instagram: data.username },
        theme: { color: '#ec4899' },
        handler: async (response) => {
          const { ok: verified, data: v } = await api('/api/billing/verify', {
            method: 'POST',
            body: JSON.stringify(response),
          });
          if (verified) {
            onMessage?.({
              type: 'success',
              text: v.autopay
                ? `🎉 Premium activated! AutoPay on – next ₹${data.regularInr} अपने आप कटेगा।`
                : '🎉 Premium activated!',
            });
            onUpgraded?.();
          } else {
            onMessage?.({ type: 'error', text: v.error || 'Payment verification failed.' });
          }
        },
        modal: { ondismiss: () => setLoading(false) },
      };
      if (data.mode === 'subscription') {
        options.subscription_id = data.subscriptionId;
        options.description = `${data.planName}: ₹${data.firstInr} now, then ₹${data.regularInr}/${daysText(data.regularDays)}`;
      } else {
        options.order_id = data.orderId;
        options.amount = data.amount;
        options.currency = data.currency;
        options.description = `${data.planName} — ${data.days} days`;
      }

      const rzp = new window.Razorpay(options);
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

  async function stopAutopay() {
    if (!confirm('AutoPay बंद करें? Premium अपनी end date तक चलता रहेगा।')) return;
    setCancelling(true);
    const { ok, data } = await api('/api/billing/cancel', { method: 'POST' });
    setCancelling(false);
    if (!ok) return onMessage?.({ type: 'error', text: data.error });
    onMessage?.({ type: 'success', text: 'AutoPay बंद हो गया।' });
    onUpgraded?.();
  }

  // Price shown on the button
  const firstInr = quote?.firstInr ?? (selected?.introAvailable ? selected.introPriceInr : selected?.priceInr);
  const firstDays = quote?.firstDays ?? (selected?.introAvailable ? selected.introDays : selected?.days);
  const showIntro = selected?.introAvailable || quote?.introApplied;

  const planPicker = plans.length > 1 && (
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
      {plans.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => setPlanId(p.id)}
          className={`rounded-xl border p-3 text-left text-xs ${
            selected?.id === p.id ? 'border-pink-500 bg-pink-500/10' : 'border-zinc-700 hover:border-zinc-500'
          }`}
        >
          <p className="text-sm font-semibold text-zinc-100">{p.name}</p>
          <p className="mt-0.5 text-zinc-300">
            ₹{p.priceInr}/{daysText(p.days)}
          </p>
          <p className="text-zinc-500">{p.dailyLimit ? `${p.dailyLimit} reels/day` : 'Unlimited reels'}</p>
          {p.introAvailable && <p className="mt-1 font-semibold text-emerald-400">First {daysText(p.introDays)} ₹{p.introPriceInr}</p>}
        </button>
      ))}
    </div>
  );

  const couponBox = (
    <div className="mt-3 flex max-w-sm gap-2">
      <div className="relative flex-1">
        <Tag className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
        <input
          value={coupon}
          onChange={(e) => {
            setCoupon(e.target.value.toUpperCase().slice(0, 30));
            setQuote(null);
          }}
          placeholder="Coupon code"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-8 pr-2 text-xs text-zinc-200"
        />
      </div>
      <button
        type="button"
        onClick={applyCoupon}
        disabled={checking || !coupon.trim()}
        className="rounded-lg border border-zinc-700 px-3 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
      >
        {checking ? '…' : 'Apply'}
      </button>
    </div>
  );

  const pendingNotice = upi?.pending && (
    <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">
        Your payment of ₹{Number(upi.pending.amount_inr).toLocaleString('en-IN')} (UTR {upi.pending.utr}) is waiting for admin
        approval.
      </span>
    </p>
  );

  const upiModal = upiInfo && (
    <UpiModal
      info={upiInfo}
      onClose={() => setUpiInfo(null)}
      onMessage={onMessage}
      onSubmitted={(pending) => {
        setUpiInfo(null);
        setUpi((u) => ({ ...(u || { enabled: true }), pending }));
      }}
    />
  );

  const payButton = (label) => (
    <button
      onClick={upgrade}
      disabled={loading || !selected}
      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95 disabled:opacity-60"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
      {label}
    </button>
  );

  if (plan.premium) {
    return (
      <section className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-pink-500/10 to-orange-500/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500">
              <Crown className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-semibold">{plan.planName || 'Premium'} active</p>
              <p className="text-xs text-zinc-400">
                {plan.dailyLimit ? `${plan.usedToday}/${plan.dailyLimit} reels today · ` : 'Unlimited reels · '}
                till {new Date(plan.premiumUntil).toLocaleDateString()}
              </p>
              {plan.autopay && (
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-400">
                  <RefreshCw className="h-3 w-3" /> AutoPay on ({plan.autopay.status})
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {plan.autopay && (
              <button
                onClick={stopAutopay}
                disabled={cancelling}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-50"
              >
                {cancelling ? 'Stopping…' : 'Stop AutoPay'}
              </button>
            )}
            {canPay &&
              !plan.autopay &&
              selected &&
              payButton(paymentsEnabled && autopay ? `Turn on AutoPay ₹${firstInr}` : `Extend ₹${firstInr}/${firstDays}d`)}
          </div>
        </div>
        {!plan.autopay && planPicker}
        {pendingNotice}
        {upiModal}
      </section>
    );
  }

  const used = plan.usedToday || 0;
  const limit = plan.dailyLimit || 0;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-pink-500/30 bg-gradient-to-br from-pink-500/10 via-zinc-900/60 to-orange-500/10 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-pink-400" /> Free plan — {used}/{limit} reels used today
          </p>
          <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full rounded-full bg-gradient-to-r from-pink-500 to-orange-400 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <ul className="mt-3 grid gap-1 text-xs text-zinc-400 sm:grid-cols-2">
            <li className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              {selected?.dailyLimit ? `${selected.dailyLimit} reels every day` : 'Unlimited reels every day'}
            </li>
            <li className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" /> Scheduling, retries & auto first comment
            </li>
          </ul>
          {showIntro && selected && (
            <p className="mt-3 text-xs font-semibold text-emerald-400">
              🎁 Offer: पहला {daysText(firstDays)} सिर्फ ₹{firstInr}, फिर ₹{selected.priceInr}/{daysText(selected.days)}
            </p>
          )}
          {autopay && paymentsEnabled && (
            <p className="mt-1 text-[11px] text-zinc-500">
              AutoPay: UPI / card से हर {daysText(selected?.days || 30)} अपने आप renew। कभी भी “Stop AutoPay” से बंद करें।
            </p>
          )}
          {planPicker}
          {couponBox}
          {pendingNotice}
        </div>
        {selected &&
          payButton(
            showIntro || quote
              ? `Start — ₹${firstInr}${autopay && paymentsEnabled ? ', then ₹' + selected.priceInr : ''}`
              : `Go ${selected.name} — ₹${selected.priceInr}/${daysText(selected.days)}`
          )}
      </div>
      {upiModal}
    </section>
  );
}
