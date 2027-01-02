import { NextResponse } from 'next/server';
import { requireAdmin, listAllAuthUsers } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

function csv(rows) {
  if (!rows.length) return 'no data\n';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // stop formula injection in Excel
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}

async function fetchAll(supabase, table, columns) {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.from(table).select(columns).order('created_at', { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// GET /api/admin/export?type=users|accounts|payments|reels → CSV download
export async function GET(request) {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const type = new URL(request.url).searchParams.get('type') || 'payments';
    let rows = [];
    if (type === 'users') {
      const users = await listAllAuthUsers(supabase);
      rows = users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.user_metadata?.full_name || u.user_metadata?.name || '',
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
      }));
    } else if (type === 'accounts') {
      rows = (await fetchAll(supabase, 'instagram_accounts', '*')).map((a) => ({
        ig_user_id: a.ig_user_id,
        ig_username: a.ig_username,
        premium_until: a.premium_until,
        plan_id: a.plan_id,
        subscription_status: a.subscription_status,
        referred_by: a.referred_by,
        created_at: a.created_at,
      }));
    } else if (type === 'reels') {
      rows = await fetchAll(supabase, 'posts', 'id, ig_user_id, status, caption, permalink, error_message, scheduled_at, published_at, created_at');
    } else {
      rows = await fetchAll(supabase, 'payments', '*');
      rows = rows.map((p) => ({ ...p, amount_inr: Number(p.amount_paise || 0) / 100 }));
    }
    return new NextResponse(csv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="reelmaster-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
