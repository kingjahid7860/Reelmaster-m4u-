import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function GET(req) {
  try {
    const allowedEmail = (process.env.ADMIN_EMAIL || 'kingjahid0786@gmail.com').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';
    const supabase = getSupabaseAdmin();

    const authHeader = req.headers.get('authorization') || '';
    const googleToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';

    if (googleToken) {
      // Google login: the token comes from Supabase Auth. Only the admin Gmail is allowed.
      const { data: userData, error: userError } = await supabase.auth.getUser(googleToken);
      const user = userData?.user;
      const userEmail = String(user?.email || '').trim().toLowerCase();
      const usedGoogle =
        user?.app_metadata?.provider === 'google' ||
        (user?.identities || []).some((i) => i.provider === 'google');

      if (userError || !user) {
        return NextResponse.json({ error: 'Google session expired. Please sign in again.' }, { status: 401 });
      }
      if (!usedGoogle || !user.email_confirmed_at || userEmail !== allowedEmail) {
        return NextResponse.json({ error: 'This Google account is not allowed to open the admin panel.' }, { status: 403 });
      }
    } else {
      const providedEmail = (req.headers.get('x-admin-email') || '').trim().toLowerCase();
      const providedPassword = req.headers.get('x-admin-password') || '';

      if (!adminPassword || providedEmail !== allowedEmail || !safeEqual(providedPassword, adminPassword)) {
        return NextResponse.json({ error: 'Invalid admin email or password.' }, { status: 401 });
      }
    }

    const [accRes, postRes, payRes] = await Promise.all([
      supabase
        .from('instagram_accounts')
        .select('id, ig_user_id, ig_username, token_expires_at, premium_until, created_at, updated_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('posts')
        .select(
          'id, ig_user_id, ig_media_id, caption, permalink, status, scheduled_at, views_count, likes_count, comments_count, error_message, created_at, last_synced_at'
        )
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('payments')
        .select('id, ig_user_id, amount_paise, status, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    // Website users (email/password + Google) and their saved Instagram accounts
    let authUsers = [];
    try {
      for (let page = 1; page <= 10; page++) {
        const { data: uData, error: uErr } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
        if (uErr) break;
        const batch = uData?.users || [];
        authUsers = authUsers.concat(batch);
        if (batch.length < 1000) break;
      }
    } catch {
      authUsers = [];
    }
    const { data: linkRows, error: linkErr } = await supabase
      .from('user_instagram_accounts')
      .select('user_id, ig_user_id');
    const links = linkErr ? [] : linkRows || [];

    if (accRes.error) throw new Error(accRes.error.message);
    if (postRes.error) throw new Error(postRes.error.message);

    const accounts = accRes.data || [];
    const posts = postRes.data || [];
    const payments = payRes.error ? [] : payRes.data || [];
    const now = new Date();
    const usernames = new Map(accounts.map((a) => [String(a.ig_user_id), a.ig_username]));

    const premiumIds = new Set(
      accounts.filter((a) => a.premium_until && new Date(a.premium_until) > now).map((a) => String(a.ig_user_id))
    );
    const postCounts = new Map();
    for (const p of posts) postCounts.set(String(p.ig_user_id), (postCounts.get(String(p.ig_user_id)) || 0) + 1);

    const users = authUsers
      .map((u) => {
        const igIds = links.filter((l) => l.user_id === u.id).map((l) => String(l.ig_user_id));
        const providers = [
          ...new Set([
            ...(u.app_metadata?.providers || []),
            ...(u.identities || []).map((i) => i.provider),
          ]),
        ];
        return {
          id: u.id,
          email: u.email || '',
          providers: providers.length ? providers : ['email'],
          confirmed: Boolean(u.email_confirmed_at || u.confirmed_at),
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at || null,
          instagram: igIds.map((id) => usernames.get(id) || id),
          premium: igIds.some((id) => premiumIds.has(id)),
          recentReels: igIds.reduce((sum, id) => sum + (postCounts.get(id) || 0), 0),
        };
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const stats = {
      totalUsers: users.length,
      totalAccounts: accounts.length,
      premiumAccounts: accounts.filter((a) => a.premium_until && new Date(a.premium_until) > now).length,
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.status === 'published').length,
      queuedPosts: posts.filter((p) => ['queued', 'processing', 'publishing'].includes(p.status)).length,
      failedPosts: posts.filter((p) => p.status === 'failed').length,
      totalViews: posts.reduce((s, p) => s + Number(p.views_count || 0), 0),
      totalLikes: posts.reduce((s, p) => s + Number(p.likes_count || 0), 0),
      totalComments: posts.reduce((s, p) => s + Number(p.comments_count || 0), 0),
      revenueInr: payments.reduce((s, p) => s + Number(p.amount_paise || 0), 0) / 100,
    };

    return NextResponse.json({
      stats,
      users,
      accounts,
      posts: posts.map((p) => ({ ...p, ig_username: usernames.get(String(p.ig_user_id)) || null })),
      payments: payments.map((p) => ({ ...p, ig_username: usernames.get(String(p.ig_user_id)) || null })),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
