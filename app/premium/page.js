'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crown,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Tag,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { api } from '@/lib/client';

const daysText = (d) => (Number(d) === 30 ? 'month' : Number(d) === 365 ? 'year' : `${d} days`);
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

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

export default function PremiumPage() {
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState(null); // { text, action }
  const [plan, setPlan] = useState(null);
  const [username, setUsername] = useState('');
  const [msg, setMsg] = useState(null);

  const [planId, setPlanId] = useState('');
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState(null);
  const [checking, setChecking] = useState(false);

  const [upi, setUpi] = useState(null); // full UPI info from the server
  const [upiLoading, setUpiLoading] = useState(false);
  const [upiError, setUpiError] = useState('');
  const [pending, setPending] = useState(null);
  const [utr, setUtr] = useState('');
  const [utrError, setUtrError] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState(false);

  const plans = plan?.plans || [];
  const selected = plans.find((p) => p.id === planId) || plans[0] || null;
  const razorpay = Boolean(plan?.paymentsEnabled);
  const autopay = plan?.billingMode === 'autopay';

  const loadMe = useCallback(async () => {
    setLoading(true);
    const { ok, status, data } = await api('/api/me');
    setLoading(false);
    if (status === 401) {
      setFatal({ text: 'Please login first.', action: 'home' });
      return;
    }
    if (!ok || !data.connected || !data.account) {
      setFatal({
        text: data?.error || 'Premium लेने के लिए पहले अपना Instagram account connect करें।',
        action: 'connect',
      });
      return;
    }
    setFatal(null);
    setPlan(data.plan || null);
    setUsername(data.account.ig_username || '');
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  // Plan from the link (?planId=...)
  useEffect(() => {
    if (!plans.length || planId) return;
    const fromUrl = new URLSearchParams(window.location.search).get('planId');
    setPlanId(plans.some((p) => p.id === fromUrl) ? fromUrl : plans[0].id);
  }, [plans, planId]);

  // Loads QR + UPI ID + amount for the selected plan (always fresh from the server)
  const loadUpi = useCallback(async () => {
    if (!selected) return;
    setUpiLoading(true);
    setUpiError('');
    const params = new URLSearchParams({ full: '1', planId: selected.id });
    if (quote?.couponCode) params.set('coupon', quote.couponCode);
    const { ok, data } = await api(`/api/billing/upi?${params.toString()}`);
    setUpiLoading(false);
    if (!ok) {
      setUpi(null);
      setUpiError(data.error || 'Could not load payment details.');
      return;
    }
    setPending(data.pending || null);
    if (!data.qr && !data.upiId) {
      setUpi(null);
      setUpiError('Admin ने अभी QR code / UPI ID set नहीं किया है। Admin panel → UPI / QR में QR डालकर Save करें।');
      return;
    }
    setUpi(data);
  }, [selected, quote?.couponCode]);

  useEffect(() => {
    if (!plan || !selected) return;
    loadUpi();
  }, [plan, selected, loadUpi]);

  // Auto-hide success message
  useEffect(() => {
    if (msg?.type !== 'success') return undefined;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);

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
      setMsg({ type: 'error', text: data.error });
      return;
    }
    setQuote(data);
    setMsg({ type: 'success', text: `Coupon लग गया! ${rupees(data.discountInr)} की छूट।` });
  }

  async function submitUtr(e) {
    e.preventDefault();
    const code = utr.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z0-9]{6,30}$/.test(code)) {
      setUtrError('Sahi UTR / transaction ID डालें (आमतौर पर 12 अंक)।');
      return;
    }
    setUtrError('');
    setSending(true);
    const { ok, data } = await api('/api/billing/upi', {
      method: 'POST',
      body: JSON.stringify({ planId: selected?.id || null, coupon: quote?.couponCode || '', utr: code }),
    });
    setSending(false);
    if (!ok) {
      setUtrError(data.error || 'Could not submit. Please try again.');
      return;
    }
    setUtr('');
    setPending(data.pending || null);
    setMsg({ type: 'success', text: 'Payment भेज दिया गया। Admin approve करते ही Premium चालू हो जाएगा।' });
  }

  async function payRazorpay() {
    if (!selected) return;
    setPaying(true);
    try {
      const loaded = await loadRazorpay();
      if (!loaded) throw new Error('Could not load Razorpay. Check your internet connection.');
      const { ok, data } = await api('/api/billing/order', {
        method: 'POST',
        body: JSON.stringify({ planId: selected.id, coupon: quote?.couponCode || '' }),
      });
      if (!ok) throw new Error(data.error);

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
            setMsg({ type: 'success', text: '🎉 Premium activated!' });
            loadMe();
          } else {
            setMsg({ type: 'error', text: v.error || 'Payment verification failed.' });
          }
        },
        modal: { ondismiss: () => setPaying(false) },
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
      rzp.on('payment.failed', (r) => setMsg({ type: 'error', text: r?.error?.description || 'Payment failed.' }));
      rzp.open();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setPaying(false);
    }
  }

  const upiLink =
    upi?.upiId &&
    `upi://pay?pa=${encodeURIComponent(upi.upiId)}&pn=${encodeURIComponent(upi.upiName || 'Reelmaster m4u')}&am=${encodeURIComponent(
      Number(upi.amountInr).toFixed(2)
    )}&cu=INR&tn=${encodeURIComponent(`Reelmaster ${upi.planName || 'Premium'}`)}`;

  const firstInr = quote?.firstInr ?? (selected?.introAvailable ? selected.introPriceInr : selected?.priceInr);
  const firstDays = quote?.firstDays ?? (selected?.introAvailable ? selected.introDays : selected?.days);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link
            href="/"
            aria-label="Back"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500">
              <Crown className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold">Reelmaster Premium</h1>
              {username && <p className="truncate text-xs text-zinc-400">@{username}</p>}
            </div>
          </div>
        </div>
      </header>

      {msg && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          <div
            role={msg.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-md animate-fade-in items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-2xl ${
              msg.type === 'error' ? 'bg-red-600' : 'bg-emerald-600'
            }`}
          >
            {msg.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="min-w-0 flex-1 break-words">{msg.text}</span>
            <button onClick={() => setMsg(null)} aria-label="Close" className="shrink-0 text-white/80">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-16">
            <Loader2 className="h-6 w-6 animate-spin text-pink-400" />
          </div>
        ) : fatal ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-300">{fatal.text}</p>
            <a
              href={fatal.action === 'connect' ? '/api/auth/instagram' : '/'}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white"
            >
              {fatal.action === 'connect' ? 'Connect Instagram' : 'Go to login'}
            </a>
          </section>
        ) : (
          <>
            {/* Current status */}
            {plan?.premium ? (
              <section className="flex items-center gap-3 rounded-2xl border-2 border-amber-400/60 bg-gradient-to-r from-amber-500/15 via-pink-500/10 to-orange-500/15 p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500">
                  <Crown className="h-6 w-6 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-base font-bold">{plan.planName || 'Premium'} active</p>
                  <p className="text-xs text-zinc-400">
                    till {new Date(plan.premiumUntil).toLocaleDateString('en-IN')} · नीचे से extend कर सकते हैं
                  </p>
                  {plan.autopay && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-400">
                      <RefreshCw className="h-3 w-3" /> AutoPay on ({plan.autopay.status})
                    </p>
                  )}
                </div>
              </section>
            ) : (
              <section className="rounded-2xl border border-pink-500/30 bg-gradient-to-br from-pink-500/10 via-zinc-900/60 to-orange-500/10 p-4">
                <p className="text-sm font-semibold">
                  Free plan — {plan?.usedThisMonth || 0}/{plan?.monthlyReelLimit ?? 5} reels used this month
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Free: {plan?.monthlyReelLimit ?? 5} reels/month · Comment-to-DM {plan?.features?.automationLimit ?? 2} reels (trial) ·{' '}
                  {plan?.features?.logoVideoLimit ?? 3} logo videos (watermark ke saath). Premium लेकर ज़्यादा reels, live insights,
                  watermark-free logo videos और ज़्यादा Comment-to-DM पाएँ।
                </p>
              </section>
            )}

            {/* Plans */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <h2 className="text-sm font-semibold">1. Plan चुनें</h2>
              {!plans.length ? (
                <p className="mt-2 text-xs text-zinc-400">अभी कोई plan active नहीं है। Admin से संपर्क करें।</p>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {plans.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPlanId(p.id);
                        setQuote(null);
                      }}
                      className={`rounded-xl border p-3 text-left text-xs ${
                        selected?.id === p.id ? 'border-pink-500 bg-pink-500/10' : 'border-zinc-700 hover:border-zinc-500'
                      }`}
                    >
                      <p className="flex items-center justify-between text-sm font-semibold text-zinc-100">
                        {p.name}
                        {selected?.id === p.id && <Check className="h-4 w-4 text-pink-400" />}
                      </p>
                      <p className="mt-0.5 text-zinc-300">
                        {rupees(p.priceInr)}/{daysText(p.days)}
                      </p>
                      <p className="text-zinc-500">
                        {p.monthlyReelLimit === null || p.monthlyReelLimit === undefined ? 'Unlimited reels' : `${p.monthlyReelLimit} reels/month`}
                        {p.dailyLimit ? ` · max ${p.dailyLimit}/day` : ''}
                      </p>
                      <p className="text-zinc-500">
                        Comment-to-DM:{' '}
                        {p.automationLimit === null || p.automationLimit === undefined ? 'Unlimited' : `${p.automationLimit} reels/month`}
                      </p>
                      <p className="text-zinc-500">
                        Logo videos:{' '}
                        {p.logoVideoLimit === null || p.logoVideoLimit === undefined ? 'Unlimited' : `${p.logoVideoLimit}/month`} (no watermark)
                      </p>
                      <p className="text-zinc-500">Live insights</p>
                      {p.introAvailable && (
                        <p className="mt-1 font-semibold text-emerald-400">
                          First {daysText(p.introDays)} {rupees(p.introPriceInr)}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}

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
                  disabled={checking || !coupon.trim() || !selected}
                  className="rounded-lg border border-zinc-700 px-3 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
                >
                  {checking ? '…' : 'Apply'}
                </button>
              </div>
              {selected && (
                <p className="mt-3 text-sm">
                  Pay करना है: <b className="text-lg">{rupees(firstInr)}</b>{' '}
                  <span className="text-xs text-zinc-400">({daysText(firstDays)})</span>
                </p>
              )}
            </section>

            {/* Payment */}
            {selected && (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                  <QrCode className="h-4 w-4 text-pink-400" /> 2. QR / UPI से pay करें
                </h2>

                {pending && (
                  <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words">
                      आपका {rupees(pending.amount_inr)} का payment (UTR {pending.utr}) admin approval के लिए रुका है।
                    </span>
                  </p>
                )}

                {upiLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-pink-400" />
                  </div>
                ) : upiError ? (
                  <div className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-3 text-xs text-red-400">
                    <p>{upiError}</p>
                    <button
                      type="button"
                      onClick={loadUpi}
                      className="mt-2 inline-flex items-center gap-1 rounded-md border border-red-500/40 px-2 py-1 font-semibold"
                    >
                      <RefreshCw className="h-3 w-3" /> Try again
                    </button>
                  </div>
                ) : upi ? (
                  <>
                    <div className="mt-3 rounded-xl bg-gradient-to-r from-pink-500/10 to-orange-400/10 p-3 text-center">
                      <p className="text-xs text-zinc-400">Amount to pay</p>
                      <p className="text-3xl font-extrabold">{rupees(upi.amountInr)}</p>
                      <p className="text-xs text-zinc-400">
                        {upi.planName} · {daysText(upi.days)}
                      </p>
                    </div>

                    {upi.qr && (
                      <div className="mx-auto mt-4 w-full max-w-[280px] overflow-hidden rounded-xl border border-zinc-800 bg-white p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={upi.qr} alt="UPI QR code" className="h-auto w-full object-contain" />
                      </div>
                    )}

                    {upi.upiId && (
                      <div className="mt-3 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm">
                        <span className="text-xs text-zinc-500">UPI ID</span>
                        <span className="min-w-0 flex-1 truncate font-semibold">{upi.upiId}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(upi.upiId).catch(() => null);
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
                        className="mt-2 flex items-center justify-center gap-2 rounded-lg border border-zinc-700 px-3 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                      >
                        <Smartphone className="h-4 w-4" /> Open UPI app (GPay / PhonePe / Paytm)
                      </a>
                    )}

                    <ol className="mt-4 list-decimal space-y-1 pl-5 text-xs text-zinc-400">
                      <li>QR scan करें या ऊपर वाली UPI ID पर pay करें।</li>
                      <li>ठीक {rupees(upi.amountInr)} pay करें।</li>
                      <li>UPI app से UTR / transaction ID copy करके नीचे डालें।</li>
                    </ol>

                    <form onSubmit={submitUtr} className="mt-3 space-y-2">
                      <input
                        value={utr}
                        onChange={(e) => {
                          setUtr(e.target.value.toUpperCase().slice(0, 30));
                          setUtrError('');
                        }}
                        autoComplete="off"
                        placeholder="UTR / transaction ID (12 digits)"
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm tracking-wide outline-none focus:border-pink-500"
                      />
                      {utrError && (
                        <p className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white" role="alert">
                          {utrError}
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
                      <p className="text-center text-[11px] text-zinc-500">
                        Admin payment check करके approve करेगा, फिर Premium अपने आप चालू हो जाएगा।
                      </p>
                    </form>
                  </>
                ) : null}

                {razorpay && (
                  <div className="mt-5 border-t border-zinc-800 pt-4">
                    <p className="text-xs text-zinc-400">या card / UPI AutoPay से तुरंत pay करें:</p>
                    <button
                      type="button"
                      onClick={payRazorpay}
                      disabled={paying}
                      className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-pink-500 to-orange-400 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
                      {autopay ? `AutoPay — ${rupees(firstInr)}` : `Pay ${rupees(firstInr)}`}
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
