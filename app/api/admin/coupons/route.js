import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  const { data, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
  if (error) return NextResponse.json({ coupons: [], tableError: `${error.message} — run supabase/pro.sql` });
  return NextResponse.json({ coupons: data || [] });
}

// Body: { action: 'create' | 'toggle' | 'delete', code, ... }
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);
    const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30);
    if (!code) throw new Error('Coupon code is required (letters / numbers).');

    if (body.action === 'delete') {
      const { error } = await supabase.from('coupons').delete().eq('code', code);
      if (error) throw new Error(error.message);
    } else if (body.action === 'toggle') {
      const { error } = await supabase.from('coupons').update({ active: Boolean(body.active) }).eq('code', code);
      if (error) throw new Error(error.message);
    } else {
      const kind = body.kind === 'flat' ? 'flat' : 'percent';
      const value = Number(body.value);
      if (!Number.isFinite(value) || value <= 0 || (kind === 'percent' && value > 100)) {
        throw new Error(kind === 'percent' ? 'Percent must be 1–100.' : 'Flat ₹ discount must be more than 0.');
      }
      const row = {
        code,
        kind,
        value,
        max_uses: body.max_uses ? Math.max(1, Math.round(Number(body.max_uses))) : null,
        expires_at: body.expires_at ? new Date(body.expires_at).toISOString() : null,
        plan_id: body.plan_id || null,
        note: body.note ? String(body.note).slice(0, 200) : null,
        active: true,
      };
      const { error } = await supabase.from('coupons').insert(row);
      if (error) throw new Error(error.code === '23505' ? 'This code already exists.' : error.message);
    }
    await logAdmin(supabase, admin, `coupon_${body.action || 'create'}`, code, body);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
