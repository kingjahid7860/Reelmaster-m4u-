import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { fetchOrder } from '@/lib/razorpay';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = await readJson(request);

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json({ error: 'Payment details missing.' }, { status: 400 });
    }

    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: 'Payment verification failed.' }, { status: 400 });
    }

    const order = await fetchOrder(orderId);
    if (String(order?.notes?.ig_user_id) !== String(account.ig_user_id)) {
      return NextResponse.json({ error: 'This payment belongs to another account.' }, { status: 400 });
    }
    const settings = await getSettings(supabase, { fresh: true });
    // Days promised when the order was created (falls back to the current setting)
    const PREMIUM_DAYS = Number(order?.notes?.days) > 0 ? Number(order.notes.days) : settings.premium_days;
    if (Number(order.amount_paid || 0) < Number(order.amount || 0) && order.status !== 'paid') {
      return NextResponse.json({ error: 'Payment not completed yet.' }, { status: 400 });
    }

    // Record payment once (unique payment_id prevents double credit)
    const { error: payErr } = await supabase.from('payments').insert({
      ig_user_id: account.ig_user_id,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      amount_paise: Number(order.amount || 0),
      status: 'paid',
      method: 'razorpay',
      premium_days: PREMIUM_DAYS,
    });

    if (payErr) {
      if (payErr.code === '23505') {
        return NextResponse.json({ success: true, premiumUntil: account.premium_until });
      }
      return NextResponse.json({ error: payErr.message }, { status: 500 });
    }

    const base =
      account.premium_until && new Date(account.premium_until) > new Date()
        ? new Date(account.premium_until)
        : new Date();
    const premiumUntil = new Date(base.getTime() + PREMIUM_DAYS * 86400000).toISOString();

    const { error: updErr } = await supabase
      .from('instagram_accounts')
      .update({ premium_until: premiumUntil, updated_at: new Date().toISOString() })
      .eq('ig_user_id', account.ig_user_id);

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    return NextResponse.json({ success: true, premiumUntil });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
