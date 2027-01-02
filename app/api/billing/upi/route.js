import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { getSettings, getUpiQr, upiReady } from '@/lib/settings';
import { quote } from '@/lib/billing';

export const dynamic = 'force-dynamic';

const MAX_PENDING = 3;

function cleanUtr(v) {
  return String(v || '').replace(/\s+/g, '').toUpperCase();
}

async function latestPending(supabase, igUserId) {
  try {
    const { data, error } = await supabase
      .from('upi_payments')
      .select('id, utr, amount_inr, days, plan_name, created_at')
      .eq('ig_user_id', String(igUserId))
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) return null;
    return data?.[0] || null;
  } catch {
    return null;
  }
}

// GET            → { enabled, pending }
// GET ?full=1&planId=..&coupon=.. → also QR, UPI ID and the amount to pay
export async function GET(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    // Always read fresh settings so a QR / UPI ID saved just now works at once
    const fresh = await getSettings(supabase, { fresh: true });
    const enabled = Boolean(fresh.upi_id) || (await upiReady(supabase));
    const pending = enabled ? await latestPending(supabase, account.ig_user_id) : null;
    const params = new URL(request.url).searchParams;
    if (!params.get('full')) return NextResponse.json({ enabled, pending });

    if (!enabled) {
      return NextResponse.json({ error: 'Payments are not set up yet. Please contact the admin.' }, { status: 400 });
    }
    const q = await quote(supabase, account, params.get('planId') || null, params.get('coupon') || null);
    if (q.error) return NextResponse.json({ error: q.error }, { status: 400 });

    const settings = fresh;
    return NextResponse.json({
      enabled,
      pending,
      upiId: settings.upi_id || null,
      upiName: settings.upi_name || 'Reelmaster m4u',
      qr: await getUpiQr(supabase),
      amountInr: q.firstInr,
      days: q.firstDays,
      planName: q.plan.name,
      couponCode: q.couponCode,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

// POST { planId, coupon, utr } → saves the payment for admin approval
export async function POST(request) {
  try {
    const { user, account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const freshSettings = await getSettings(supabase, { fresh: true });
    if (!freshSettings.upi_id && !(await upiReady(supabase))) {
      return NextResponse.json({ error: 'Payments are not set up yet. Please contact the admin.' }, { status: 400 });
    }

    const { planId = null, coupon = null, utr } = await readJson(request);
    const code = cleanUtr(utr);
    if (!/^[A-Z0-9]{6,30}$/.test(code)) {
      return NextResponse.json(
        { error: 'Please enter a valid UTR / transaction ID (usually 12 digits, letters and numbers only).' },
        { status: 400 }
      );
    }

    const { count, error: countErr } = await supabase
      .from('upi_payments')
      .select('id', { count: 'exact', head: true })
      .eq('ig_user_id', String(account.ig_user_id))
      .eq('status', 'pending');
    if (countErr) {
      return NextResponse.json(
        { error: 'UPI payments are not set up yet. Admin: run supabase/upi.sql in Supabase.' },
        { status: 500 }
      );
    }
    if ((count || 0) >= MAX_PENDING) {
      return NextResponse.json(
        { error: 'You already have payments waiting for admin approval. Please wait for them first.' },
        { status: 429 }
      );
    }

    const q = await quote(supabase, account, planId, coupon);
    if (q.error) return NextResponse.json({ error: q.error }, { status: 400 });

    const { data, error } = await supabase
      .from('upi_payments')
      .insert({
        ig_user_id: String(account.ig_user_id),
        ig_username: account.ig_username || null,
        user_id: user?.id ? String(user.id) : null,
        utr: code,
        amount_inr: q.firstInr,
        days: q.firstDays,
        plan_id: q.plan.id,
        plan_name: q.plan.name,
        coupon_code: q.couponCode,
        intro: Boolean(q.introApplied),
        status: 'pending',
      })
      .select('id, utr, amount_inr, days, plan_name, created_at')
      .single();
    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'This UTR has already been submitted.' }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      pending: data,
      message: 'Payment submitted. Waiting for admin approval.',
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
