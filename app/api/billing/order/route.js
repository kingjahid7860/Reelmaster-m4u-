import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { createOrder, createSubscription, cancelSubscription } from '@/lib/razorpay';
import { getSettings } from '@/lib/settings';
import { quote, ensureRzpPlan } from '@/lib/billing';

export const dynamic = 'force-dynamic';

// Starts a payment. Body: { planId, coupon }
// AutoPay mode → Razorpay Subscription (first payment now, then plan price every period)
// One-time mode → normal Razorpay order
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const { planId, coupon } = await readJson(request);
    const settings = await getSettings(supabase, { fresh: true });
    const q = await quote(supabase, account, planId, coupon);
    if (q.error) return NextResponse.json({ error: q.error }, { status: 400 });

    const notes = {
      ig_user_id: String(account.ig_user_id),
      plan_id: q.plan.id,
      first_days: String(q.firstDays),
      regular_days: String(q.regularDays),
      intro: q.introApplied ? '1' : '0',
      coupon: q.couponCode || '',
    };
    const firstPaise = Math.round(q.firstInr * 100);
    const base = {
      keyId: process.env.RAZORPAY_KEY_ID,
      username: account.ig_username,
      planName: q.plan.name,
      firstInr: q.firstInr,
      firstDays: q.firstDays,
      regularInr: q.regularInr,
      regularDays: q.regularDays,
    };

    if (settings.billing_mode === 'autopay') {
      const rzpPlanId = await ensureRzpPlan(supabase, q.plan);

      // An old unfinished AutoPay for this account is replaced
      if (account.subscription_id && ['created', 'authenticated'].includes(account.subscription_status || '')) {
        try {
          await cancelSubscription(account.subscription_id);
        } catch {
          // ignore – may already be gone
        }
      }

      const sub = await createSubscription({
        rzpPlanId,
        firstAmountPaise: firstPaise,
        firstDays: q.firstDays,
        days: q.regularDays,
        notes,
      });

      const { error: upErr } = await supabase
        .from('instagram_accounts')
        .update({
          subscription_id: sub.id,
          subscription_status: 'created',
          subscription_plan_id: q.plan.id === 'default' ? null : q.plan.id,
          updated_at: new Date().toISOString(),
        })
        .eq('ig_user_id', account.ig_user_id);
      if (upErr) {
        return NextResponse.json({ error: `${upErr.message} (Run supabase/pro.sql in the Supabase SQL Editor.)` }, { status: 500 });
      }

      return NextResponse.json({ ...base, mode: 'subscription', subscriptionId: sub.id, amount: firstPaise, currency: 'INR' });
    }

    const order = await createOrder({
      amountPaise: firstPaise,
      receipt: `rm_${String(account.ig_user_id).slice(-10)}_${Date.now()}`.slice(0, 40),
      notes: { ...notes, days: String(q.firstDays) },
    });

    return NextResponse.json({
      ...base,
      mode: 'order',
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      days: q.firstDays,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
