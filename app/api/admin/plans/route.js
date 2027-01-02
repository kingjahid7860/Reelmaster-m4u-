import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { clearPlansCache } from '@/lib/plans';

export const dynamic = 'force-dynamic';

const num = (v, min, max) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Value ${v} must be between ${min} and ${max}.`);
  return n;
};

function friendly(error) {
  const msg = String(error?.message || error);
  if (/tier|monthly_reel_limit|automation_limit|logo_video_limit/i.test(msg)) return `${msg} — run supabase/upgrade-v2.sql in the Supabase SQL Editor.`;
  return msg;
}

function optional(v) {
  if (v === '' || v === null || v === undefined) return null;
  return Math.round(num(v, 0, 1000000));
}

function clean(body) {
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Plan name is required.');
  const price = num(body.price_inr, 1, 100000);
  const days = num(body.days, 1, 3650);
  if (price === null || days === null) throw new Error('Price and days are required.');
  const intro = num(body.intro_price_inr, 1, 100000);
  const introDays = num(body.intro_days, 1, 3650);
  return {
    name,
    price_inr: price,
    days: Math.round(days),
    daily_limit: body.daily_limit === '' || body.daily_limit === null || body.daily_limit === undefined ? null : Math.round(num(body.daily_limit, 1, 10000)),
    intro_price_inr: intro,
    intro_days: intro ? Math.round(introDays || days) : null,
    active: body.active !== false,
    sort: Math.round(Number(body.sort) || 0),
    tier: body.tier === 'basic' ? 'basic' : 'pro',
    // Empty = unlimited
    monthly_reel_limit: optional(body.monthly_reel_limit),
    automation_limit: optional(body.automation_limit),
    logo_video_limit: optional(body.logo_video_limit),
    updated_at: new Date().toISOString(),
  };
}

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  const { data, error } = await supabase.from('plans').select('*').order('sort').order('price_inr');
  if (error) return NextResponse.json({ plans: [], tableError: `${error.message} — run supabase/pro.sql and supabase/upgrade-v2.sql` });
  // Members per plan
  const { data: accs } = await supabase.from('instagram_accounts').select('plan_id, premium_until').not('plan_id', 'is', null);
  const now = Date.now();
  const counts = {};
  for (const a of accs || []) {
    if (a.premium_until && new Date(a.premium_until).getTime() > now) counts[a.plan_id] = (counts[a.plan_id] || 0) + 1;
  }
  return NextResponse.json({ plans: (data || []).map((p) => ({ ...p, members: counts[p.id] || 0 })) });
}

// Body: { action: 'create' | 'update' | 'delete', id, ...fields }
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);
    let result;
    if (body.action === 'delete') {
      const { error } = await supabase.from('plans').update({ active: false }).eq('id', body.id);
      if (error) throw new Error(error.message);
      result = { id: body.id, active: false };
    } else if (body.action === 'update') {
      const row = clean(body);
      const { data, error } = await supabase.from('plans').update(row).eq('id', body.id).select().single();
      if (error) throw new Error(friendly(error));
      result = data;
    } else {
      const { data, error } = await supabase.from('plans').insert(clean(body)).select().single();
      if (error) throw new Error(friendly(error));
      result = data;
    }
    clearPlansCache();
    await logAdmin(supabase, admin, `plan_${body.action || 'create'}`, result?.id || null, result);
    return NextResponse.json({ success: true, plan: result });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
