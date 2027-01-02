import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { getSettings, saveSettings, getUpiQr, saveUpiQr } from '@/lib/settings';
import { grantPremium } from '@/lib/billing';
import { notifyAccount } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

const STATUSES = ['pending', 'approved', 'rejected'];

// GET ?status=pending|approved|rejected|all → UPI details + payment requests
export async function GET(request) {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const status = new URL(request.url).searchParams.get('status') || 'pending';
    const settings = await getSettings(supabase, { fresh: true });
    const qr = await getUpiQr(supabase);

    let query = supabase
      .from('upi_payments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (STATUSES.includes(status)) query = query.eq('status', status);
    const { data, error } = await query;

    const { count: pendingCount } = await supabase
      .from('upi_payments')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');

    return NextResponse.json({
      upiId: settings.upi_id || '',
      upiName: settings.upi_name || '',
      qr,
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      requests: error ? [] : data || [],
      pendingCount: pendingCount || 0,
      tableReady: !error,
      tableError: error ? error.message : null,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST { action: 'save', upiId, upiName, qr }   qr: data URL, '' = remove, undefined = keep
//      { action: 'approve', id }
//      { action: 'reject', id, reason }
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);

    if (body.action === 'save') {
      await saveSettings(supabase, { upi_id: body.upiId ?? '', upi_name: body.upiName ?? '' });
      if (body.qr !== undefined) await saveUpiQr(supabase, body.qr || null);
      await logAdmin(supabase, admin, 'upi_update', null, {
        upiId: body.upiId || null,
        qr: body.qr === undefined ? 'unchanged' : body.qr ? 'updated' : 'removed',
      });
      return NextResponse.json({ success: true });
    }

    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Payment id is missing.' }, { status: 400 });

    if (body.action === 'approve') {
      // Claim the request first so it can never be approved twice
      const { data: claimed, error: claimErr } = await supabase
        .from('upi_payments')
        .update({ status: 'approved', reviewed_by: admin, reviewed_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();
      if (claimErr) throw new Error(claimErr.message);
      if (!claimed) return NextResponse.json({ error: 'This payment was already approved or rejected.' }, { status: 409 });

      try {
        const res = await grantPremium(supabase, {
          igUserId: claimed.ig_user_id,
          paymentId: `upi_${claimed.utr}`,
          amountPaise: Math.round(Number(claimed.amount_inr || 0) * 100),
          days: Number(claimed.days || 30),
          planId: claimed.plan_id,
          couponCode: claimed.coupon_code,
          intro: Boolean(claimed.intro),
          method: 'upi',
        });
        await logAdmin(supabase, admin, 'upi_approve', claimed.ig_user_id, {
          utr: claimed.utr,
          amountInr: Number(claimed.amount_inr),
          days: claimed.days,
        });
        return NextResponse.json({ success: true, premiumUntil: res.premiumUntil });
      } catch (err) {
        // Give premium failed → put it back to pending so it can be tried again
        await supabase.from('upi_payments').update({ status: 'pending', reviewed_by: null, reviewed_at: null }).eq('id', id);
        throw err;
      }
    }

    if (body.action === 'reject') {
      const reason = String(body.reason || '').trim().slice(0, 300);
      const { data: row, error } = await supabase
        .from('upi_payments')
        .update({ status: 'rejected', note: reason || null, reviewed_by: admin, reviewed_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return NextResponse.json({ error: 'This payment was already approved or rejected.' }, { status: 409 });
      await notifyAccount(
        supabase,
        row.ig_user_id,
        `❌ Your UPI payment (UTR ${row.utr}) was not approved.${reason ? ` Reason: ${reason}` : ''} Please contact the admin.`
      );
      await logAdmin(supabase, admin, 'upi_reject', row.ig_user_id, { utr: row.utr, reason: reason || null });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
