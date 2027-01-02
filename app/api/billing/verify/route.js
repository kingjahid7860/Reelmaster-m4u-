import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import {
  fetchOrder,
  fetchPayment,
  fetchSubscription,
  verifyOrderSignature,
  verifySubscriptionSignature,
} from '@/lib/razorpay';
import { grantPremium } from '@/lib/billing';

export const dynamic = 'force-dynamic';

// Called by the website right after Razorpay Checkout succeeds.
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const {
      razorpay_order_id: orderId,
      razorpay_subscription_id: subscriptionId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = await readJson(request);

    if (!paymentId || !signature || (!orderId && !subscriptionId)) {
      return NextResponse.json({ error: 'Payment details missing.' }, { status: 400 });
    }

    // ---------- AutoPay (subscription) ----------
    if (subscriptionId) {
      if (!verifySubscriptionSignature({ subscriptionId, paymentId, signature })) {
        return NextResponse.json({ error: 'Payment verification failed.' }, { status: 400 });
      }
      const sub = await fetchSubscription(subscriptionId);
      const notes = sub?.notes || {};
      if (String(notes.ig_user_id) !== String(account.ig_user_id)) {
        return NextResponse.json({ error: 'This payment belongs to another account.' }, { status: 400 });
      }
      const payment = await fetchPayment(paymentId);
      if (!['captured', 'authorized'].includes(payment?.status)) {
        return NextResponse.json({ error: 'Payment not completed yet.' }, { status: 400 });
      }

      const result = await grantPremium(supabase, {
        igUserId: account.ig_user_id,
        paymentId,
        subscriptionId,
        amountPaise: Number(payment.amount || 0),
        days: Number(notes.first_days) || 30,
        planId: notes.plan_id || null,
        couponCode: notes.coupon || null,
        intro: notes.intro === '1',
        method: 'autopay',
      });

      await supabase
        .from('instagram_accounts')
        .update({ subscription_status: sub.status === 'created' ? 'authenticated' : sub.status })
        .eq('ig_user_id', account.ig_user_id);

      return NextResponse.json({ success: true, premiumUntil: result.premiumUntil, autopay: true });
    }

    // ---------- One-time payment ----------
    if (!verifyOrderSignature({ orderId, paymentId, signature })) {
      return NextResponse.json({ error: 'Payment verification failed.' }, { status: 400 });
    }
    const order = await fetchOrder(orderId);
    const notes = order?.notes || {};
    if (String(notes.ig_user_id) !== String(account.ig_user_id)) {
      return NextResponse.json({ error: 'This payment belongs to another account.' }, { status: 400 });
    }
    if (Number(order.amount_paid || 0) < Number(order.amount || 0) && order.status !== 'paid') {
      return NextResponse.json({ error: 'Payment not completed yet.' }, { status: 400 });
    }

    const result = await grantPremium(supabase, {
      igUserId: account.ig_user_id,
      paymentId,
      orderId,
      amountPaise: Number(order.amount || 0),
      days: Number(notes.days || notes.first_days) || 30,
      planId: notes.plan_id || null,
      couponCode: notes.coupon || null,
      intro: notes.intro === '1',
      method: 'razorpay',
    });

    return NextResponse.json({ success: true, premiumUntil: result.premiumUntil });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
