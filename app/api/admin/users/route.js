import { NextResponse } from 'next/server';
import { requireAdmin, listAllAuthUsers, providersOf } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

// GET /api/admin/users?q=search&filter=all|premium|free|blocked
export async function GET(request) {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim().toLowerCase().replace(/^@/, '');
    const filter = searchParams.get('filter') || 'all';

    const [authUsers, linkRes, accRes, blockRes, postRes] = await Promise.all([
      listAllAuthUsers(supabase),
      supabase.from('user_instagram_accounts').select('user_id, ig_user_id'),
      supabase.from('instagram_accounts').select('ig_user_id, ig_username, premium_until'),
      supabase.from('user_blocks').select('user_id, reason, created_at'),
      supabase.from('posts').select('ig_user_id').neq('status', 'cancelled').limit(20000),
    ]);
    if (linkRes.error) throw new Error(linkRes.error.message);

    const now = new Date();
    const accById = new Map((accRes.data || []).map((a) => [String(a.ig_user_id), a]));
    const blocks = new Map((blockRes.data || []).map((b) => [b.user_id, b]));
    const reelCount = new Map();
    for (const p of postRes.data || []) reelCount.set(String(p.ig_user_id), (reelCount.get(String(p.ig_user_id)) || 0) + 1);

    let users = authUsers.map((u) => {
      const igIds = (linkRes.data || []).filter((l) => l.user_id === u.id).map((l) => String(l.ig_user_id));
      const igAccounts = igIds.map((id) => accById.get(id)).filter(Boolean);
      const premiumUntil = igAccounts
        .map((a) => a.premium_until)
        .filter((d) => d && new Date(d) > now)
        .sort()
        .pop() || null;
      return {
        id: u.id,
        email: u.email || '',
        name: u.user_metadata?.full_name || u.user_metadata?.name || '',
        providers: providersOf(u),
        confirmed: Boolean(u.email_confirmed_at || u.confirmed_at),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
        instagram: igAccounts.map((a) => a.ig_username || a.ig_user_id),
        premium: Boolean(premiumUntil),
        premiumUntil,
        blocked: blocks.has(u.id),
        blockReason: blocks.get(u.id)?.reason || null,
        reels: igIds.reduce((s, id) => s + (reelCount.get(id) || 0), 0),
      };
    });

    if (q) {
      users = users.filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          u.instagram.some((n) => String(n).toLowerCase().includes(q))
      );
    }
    if (filter === 'premium') users = users.filter((u) => u.premium);
    if (filter === 'free') users = users.filter((u) => !u.premium);
    if (filter === 'blocked') users = users.filter((u) => u.blocked);

    users.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return NextResponse.json({ users, total: users.length });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
