import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const [payRes, accRes] = await Promise.all([
      supabase
        .from('payments')
        .select('id, ig_user_id, amount_paise, status, method, note, premium_days, razorpay_payment_id, razorpay_order_id, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('instagram_accounts').select('ig_user_id, ig_username'),
    ]);
    if (payRes.error) throw new Error(payRes.error.message);
    const names = new Map((accRes.data || []).map((a) => [String(a.ig_user_id), a.ig_username]));
    const payments = (payRes.data || []).map((p) => ({ ...p, ig_username: names.get(String(p.ig_user_id)) || null }));
    const paid = payments.filter((p) => p.status === 'paid');
    return NextResponse.json({
      payments,
      totals: {
        count: paid.length,
        revenueInr: paid.reduce((s, p) => s + Number(p.amount_paise || 0), 0) / 100,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// Manual payment (UPI / cash): records the payment and gives premium.
// Body: { igUsername, amountInr, days, note }
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const { igUsername, amountInr, days, note } = await readBody(request);
    const username = String(igUsername || '').trim().replace(/^@/, '');
    const amount = Number(amountInr);
    const n = Math.round(Number(days));
    if (!username) return NextResponse.json({ error: 'Instagram username is required.' }, { status: 400 });
    if (!Number.isFinite(amount) || amount < 0) return NextResponse.json({ error: 'Enter a valid amount.' }, { status: 400 });
    if (!Number.isFinite(n) || n < 1 || n > 3650) return NextResponse.json({ error: 'Days must be between 1 and 3650.' }, { status: 400 });

    const { data: acc, error } = await supabase
      .from('instagram_accounts')
      .select('ig_user_id, ig_username, premium_until')
      .ilike('ig_username', username)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!acc) return NextResponse.json({ error: `No connected Instagram account @${username}.` }, { status: 404 });

    const { error: payErr } = await supabase.from('payments').insert({
      ig_user_id: acc.ig_user_id,
      razorpay_order_id: null,
      razorpay_payment_id: `manual_${crypto.randomUUID()}`,
      amount_paise: Math.round(amount * 100),
      status: 'paid',
      method: 'manual',
      note: note ? String(note).slice(0, 300) : null,
      premium_days: n,
    });
    if (payErr) throw new Error(payErr.message);

    const now = new Date();
    const base = acc.premium_until && new Date(acc.premium_until) > now ? new Date(acc.premium_until) : now;
    const premiumUntil = new Date(base.getTime() + n * 86400000).toISOString();
    const { error: upErr } = await supabase
      .from('instagram_accounts')
      .update({ premium_until: premiumUntil, updated_at: now.toISOString() })
      .eq('ig_user_id', acc.ig_user_id);
    if (upErr) throw new Error(upErr.message);

    await logAdmin(supabase, admin, 'manual_payment', acc.ig_user_id, { amountInr: amount, days: n, note: note || null });
    return NextResponse.json({ success: true, premiumUntil });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
