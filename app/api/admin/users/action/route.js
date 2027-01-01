import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

async function linkedIds(supabase, userId) {
  const { data, error } = await supabase.from('user_instagram_accounts').select('ig_user_id').eq('user_id', userId);
  if (error) throw new Error(error.message);
  return (data || []).map((r) => String(r.ig_user_id));
}

// Body: { userId, action: 'premium_add' | 'premium_remove' | 'block' | 'unblock', days?, igUserId?, reason? }
// premium_* works on one Instagram account (igUserId) or all accounts of the user.
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { userId, action, days, igUserId, reason } = await readBody(request);
    if (!userId || !action) return NextResponse.json({ error: 'userId and action are required.' }, { status: 400 });

    if (action === 'premium_add' || action === 'premium_remove') {
      let ids = await linkedIds(supabase, userId);
      if (igUserId) ids = ids.filter((id) => id === String(igUserId));
      if (!ids.length) {
        return NextResponse.json(
          { error: 'This user has no connected Instagram account. Premium works per Instagram account.' },
          { status: 400 }
        );
      }

      const { data: accounts, error } = await supabase
        .from('instagram_accounts')
        .select('ig_user_id, premium_until')
        .in('ig_user_id', ids);
      if (error) throw new Error(error.message);

      const now = new Date();
      const n = Math.round(Number(days));
      if (action === 'premium_add' && (!Number.isFinite(n) || n < 1 || n > 3650)) {
        return NextResponse.json({ error: 'Days must be between 1 and 3650.' }, { status: 400 });
      }

      for (const acc of accounts || []) {
        let premiumUntil = null;
        if (action === 'premium_add') {
          const base = acc.premium_until && new Date(acc.premium_until) > now ? new Date(acc.premium_until) : now;
          premiumUntil = new Date(base.getTime() + n * 86400000).toISOString();
        }
        const { error: upErr } = await supabase
          .from('instagram_accounts')
          .update({ premium_until: premiumUntil, updated_at: now.toISOString() })
          .eq('ig_user_id', acc.ig_user_id);
        if (upErr) throw new Error(upErr.message);
      }

      await logAdmin(supabase, admin, action, userId, { days: action === 'premium_add' ? n : null, igUserIds: ids });
      return NextResponse.json({ success: true, updated: (accounts || []).length });
    }

    if (action === 'block') {
      const { error } = await supabase
        .from('user_blocks')
        .upsert({ user_id: userId, reason: reason ? String(reason).slice(0, 300) : null }, { onConflict: 'user_id' });
      if (error) throw new Error(error.message);

      // Stop reels that are waiting in the queue
      const ids = await linkedIds(supabase, userId);
      let cancelled = 0;
      if (ids.length) {
        const { data } = await supabase
          .from('posts')
          .update({ status: 'cancelled', error_message: 'Cancelled: account blocked by admin', updated_at: new Date().toISOString() })
          .in('ig_user_id', ids)
          .eq('status', 'queued')
          .select('id');
        cancelled = (data || []).length;
      }
      await logAdmin(supabase, admin, 'block', userId, { reason: reason || null, cancelledReels: cancelled });
      return NextResponse.json({ success: true, cancelled });
    }

    if (action === 'unblock') {
      const { error } = await supabase.from('user_blocks').delete().eq('user_id', userId);
      if (error) throw new Error(error.message);
      await logAdmin(supabase, admin, 'unblock', userId, null);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
