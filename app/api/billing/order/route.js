import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { createOrder } from '@/lib/razorpay';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const settings = await getSettings(supabase, { fresh: true });
    const PREMIUM_PRICE_INR = settings.premium_price_inr;
    const PREMIUM_DAYS = settings.premium_days;

    const order = await createOrder({
      amountPaise: Math.round(PREMIUM_PRICE_INR * 100),
      receipt: `rm_${String(account.ig_user_id).slice(-10)}_${Date.now()}`.slice(0, 40),
      notes: { ig_user_id: String(account.ig_user_id), plan: `premium_${PREMIUM_DAYS}d`, days: String(PREMIUM_DAYS) },
    });

    return NextResponse.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      username: account.ig_username,
      days: PREMIUM_DAYS,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
