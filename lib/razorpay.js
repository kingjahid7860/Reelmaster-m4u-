import crypto from 'crypto';

const API = 'https://api.razorpay.com/v1';

function authHeader() {
  const id = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) {
    throw new Error('Payments are not set up yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing).');
  }
  return 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64');
}

async function rzp(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: authHeader(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.description || `Razorpay error (${res.status}).`;
    throw new Error(msg);
  }
  return data;
}

export function paymentsConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

// ---------- One-time payments ----------
export async function createOrder({ amountPaise, receipt, notes }) {
  return rzp('/orders', { method: 'POST', body: { amount: amountPaise, currency: 'INR', receipt, notes } });
}

export async function fetchOrder(orderId) {
  return rzp(`/orders/${encodeURIComponent(orderId)}`);
}

export async function fetchPayment(paymentId) {
  return rzp(`/payments/${encodeURIComponent(paymentId)}`);
}

// ---------- AutoPay (Subscriptions) ----------
/** Razorpay billing period for a number of days. */
export function periodFor(days) {
  const d = Math.max(1, Math.round(Number(days) || 30));
  if (d === 30 || d === 31) return { period: 'monthly', interval: 1 };
  if (d === 90) return { period: 'monthly', interval: 3 };
  if (d === 180) return { period: 'monthly', interval: 6 };
  if (d === 365 || d === 366) return { period: 'yearly', interval: 1 };
  if (d % 7 === 0) return { period: 'weekly', interval: d / 7 };
  return { period: 'daily', interval: Math.max(7, d) };
}

export async function createRzpPlan({ name, amountPaise, days }) {
  const { period, interval } = periodFor(days);
  return rzp('/plans', {
    method: 'POST',
    body: { period, interval, item: { name: String(name).slice(0, 80), amount: amountPaise, currency: 'INR' } },
  });
}

/**
 * First payment = firstAmountPaise (charged now, with the AutoPay approval),
 * then the plan price is charged automatically every period, starting after firstDays.
 */
export async function createSubscription({ rzpPlanId, firstAmountPaise, firstDays, days, notes }) {
  const startAt = Math.floor(Date.now() / 1000) + Math.max(1, Math.round(firstDays)) * 86400;
  const { period, interval } = periodFor(days);
  const perYear = { daily: 365 / interval, weekly: 52 / interval, monthly: 12 / interval, yearly: 1 / interval }[period] || 12;
  const totalCount = Math.max(1, Math.min(100, Math.round(perYear * 5))); // up to ~5 years
  return rzp('/subscriptions', {
    method: 'POST',
    body: {
      plan_id: rzpPlanId,
      total_count: totalCount,
      quantity: 1,
      customer_notify: 1,
      start_at: startAt,
      addons: [{ item: { name: 'First payment', amount: firstAmountPaise, currency: 'INR' } }],
      notes,
    },
  });
}

export async function fetchSubscription(id) {
  return rzp(`/subscriptions/${encodeURIComponent(id)}`);
}

export async function cancelSubscription(id) {
  return rzp(`/subscriptions/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { cancel_at_cycle_end: 0 } });
}

// ---------- Signatures ----------
function safeEqualHex(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function verifyOrderSignature({ orderId, paymentId, signature }) {
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeEqualHex(expected, signature);
}

export function verifySubscriptionSignature({ subscriptionId, paymentId, signature }) {
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');
  return safeEqualHex(expected, signature);
}

export function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}
