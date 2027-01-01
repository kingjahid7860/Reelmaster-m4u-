import { NextResponse } from 'next/server';
import { requireAdmin, providersOf } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET(_request, { params }) {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { data: userData, error: userErr } = await supabase.auth.admin.getUserById(params.id);
    const u = userData?.user;
    if (userErr || !u) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

    const { data: links } = await supabase
      .from('user_instagram_accounts')
      .select('ig_user_id, created_at')
      .eq('user_id', u.id);
    const igIds = (links || []).map((l) => String(l.ig_user_id));

    const [accRes, postRes, payRes, blockRes, logRes] = await Promise.all([
      igIds.length
        ? supabase
            .from('instagram_accounts')
            .select('ig_user_id, ig_username, profile_picture_url, token_expires_at, premium_until, created_at')
            .in('ig_user_id', igIds)
        : Promise.resolve({ data: [] }),
      igIds.length
        ? supabase
            .from('posts')
            .select('id, ig_user_id, caption, status, permalink, scheduled_at, views_count, likes_count, comments_count, error_message, created_at')
            .in('ig_user_id', igIds)
            .order('created_at', { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] }),
      igIds.length
        ? supabase
            .from('payments')
            .select('id, ig_user_id, amount_paise, status, method, note, premium_days, razorpay_payment_id, created_at')
            .in('ig_user_id', igIds)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
      supabase.from('user_blocks').select('reason, created_at').eq('user_id', u.id).maybeSingle(),
      supabase.from('admin_logs').select('action, admin_email, details, created_at').eq('target', u.id).order('created_at', { ascending: false }).limit(50),
    ]);

    const names = new Map((accRes.data || []).map((a) => [String(a.ig_user_id), a.ig_username]));

    return NextResponse.json({
      user: {
        id: u.id,
        email: u.email || '',
        name: u.user_metadata?.full_name || u.user_metadata?.name || '',
        providers: providersOf(u),
        confirmed: Boolean(u.email_confirmed_at || u.confirmed_at),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
        blocked: Boolean(blockRes.data),
        blockReason: blockRes.data?.reason || null,
        blockedAt: blockRes.data?.created_at || null,
      },
      accounts: accRes.data || [],
      posts: (postRes.data || []).map((p) => ({ ...p, ig_username: names.get(String(p.ig_user_id)) || null })),
      payments: (payRes.data || []).map((p) => ({ ...p, ig_username: names.get(String(p.ig_user_id)) || null })),
      logs: logRes.data || [],
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
