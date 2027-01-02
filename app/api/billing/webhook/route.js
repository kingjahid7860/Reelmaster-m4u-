import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { verifyWebhookSignature } from '@/lib/razorpay';
import { grantPremium } from '@/lib/billing';
import { notifyAccount } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

// Razorpay → Settings → Webhooks → URL: https://YOUR-SITE/api/billing/webhook
// Events: subscription.authenticated, subscription.activated, subscription.charged,
//         subscription.pending, subscription.halted, subscription.cancelled, subscription.completed
export async function POST(request) {
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get('x-razorpay-signature'))) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Bad JSON' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const sub = event?.payload?.subscription?.entity;
    const payment = event?.payload?.payment?.entity;
    if (!sub?.id) return NextResponse.json({ ok: true, ignored: true });

    const notes = sub.notes || {};
    let igUserId = notes.ig_user_id ? String(notes.ig_user_id) : null;
    if (!igUserId) {
      const { data } = await supabase
        .from('instagram_accounts')
        .select('ig_user_id')
        .eq('subscription_id', sub.id)
        .maybeSingle();
      igUserId = data?.ig_user_id || null;
    }
    if (!igUserId) return NextResponse.json({ ok: true, ignored: true });

    const type = String(event.event || '');
    const statusMap = {
      'subscription.authenticated': 'authenticated',
      'subscription.activated': 'active',
      'subscription.charged': 'active',
      'subscription.pending': 'pending',
      'subscription.halted': 'halted',
      'subscription.cancelled': 'cancelled',
      'subscription.completed': 'completed',
      'subscription.paused': 'paused',
      'subscription.resumed': 'active',
    };

    // Only update the account that still uses this subscription
    if (statusMap[type]) {
      await supabase
        .from('instagram_accounts')
        .update({ subscription_status: statusMap[type], updated_at: new Date().toISOString() })
        .eq('ig_user_id', igUserId)
        .eq('subscription_id', sub.id);
    }

    if ((type === 'subscription.charged' || type === 'subscription.authenticated') && payment?.id && payment.status === 'captured') {
      // First payment of this subscription = intro / first days, later payments = plan days
      const { count } = await supabase
        .from('payments')
        .select('id', { count: 'exact', head: true })
        .eq('subscription_id', sub.id);
      const first = !count;
      await grantPremium(supabase, {
        igUserId,
        paymentId: payment.id,
        subscriptionId: sub.id,
        amountPaise: Number(payment.amount || 0),
        days: first ? Number(notes.first_days) || 30 : Number(notes.regular_days) || 30,
        planId: notes.plan_id || null,
        couponCode: first ? notes.coupon || null : null,
        intro: first && notes.intro === '1',
        method: 'autopay',
      });
    }

    if (type === 'subscription.halted') {
      await notifyAccount(supabase, igUserId, '⚠️ AutoPay payment failed. Please renew Premium on Reelmaster.');
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    // 500 makes Razorpay retry later
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
