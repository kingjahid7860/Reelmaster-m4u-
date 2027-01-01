import { NextResponse } from 'next/server';
import { requireAdmin, listAllAuthUsers } from '@/lib/adminAuth';
import { getStorageUsage } from '@/lib/plan';

export const dynamic = 'force-dynamic';

const DAYS = 14;

function dayKey(date) {
  // Day in India time (IST)
  const d = new Date(new Date(date).getTime() + 5.5 * 3600000);
  return d.toISOString().slice(0, 10);
}

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const since = new Date(Date.now() - DAYS * 86400000).toISOString();
    const [accRes, postRes, recentPostsRes, payRes, blockRes, authUsers, storage] = await Promise.all([
      supabase.from('instagram_accounts').select('ig_user_id, premium_until, token_expires_at'),
      supabase.from('posts').select('status, views_count, likes_count, comments_count').limit(20000),
      supabase.from('posts').select('created_at, status').gte('created_at', since).limit(20000),
      supabase.from('payments').select('amount_paise, status, created_at').limit(20000),
      supabase.from('user_blocks').select('user_id'),
      listAllAuthUsers(supabase),
      getStorageUsage(supabase),
    ]);
    if (accRes.error) throw new Error(accRes.error.message);
    if (postRes.error) throw new Error(postRes.error.message);

    const now = new Date();
    const accounts = accRes.data || [];
    const posts = postRes.data || [];
    const payments = (payRes.data || []).filter((p) => p.status === 'paid');
    const sum = (arr, f) => arr.reduce((s, x) => s + Number(x[f] || 0), 0);

    const todayKey = dayKey(now);
    const monthKey = todayKey.slice(0, 7);

    // Chart data for the last 14 days
    const series = [];
    for (let i = DAYS - 1; i >= 0; i--) {
      series.push({ day: dayKey(Date.now() - i * 86400000), signups: 0, reels: 0, revenue: 0 });
    }
    const byDay = new Map(series.map((s) => [s.day, s]));
    for (const u of authUsers) {
      const s = byDay.get(dayKey(u.created_at));
      if (s) s.signups++;
    }
    for (const p of recentPostsRes.data || []) {
      const s = byDay.get(dayKey(p.created_at));
      if (s && p.status !== 'cancelled') s.reels++;
    }
    for (const p of payments) {
      const s = byDay.get(dayKey(p.created_at));
      if (s) s.revenue += Number(p.amount_paise || 0) / 100;
    }

    const stats = {
      totalUsers: authUsers.length,
      newUsersToday: authUsers.filter((u) => dayKey(u.created_at) === todayKey).length,
      activeToday: authUsers.filter((u) => u.last_sign_in_at && dayKey(u.last_sign_in_at) === todayKey).length,
      blockedUsers: (blockRes.data || []).length,
      totalAccounts: accounts.length,
      premiumAccounts: accounts.filter((a) => a.premium_until && new Date(a.premium_until) > now).length,
      tokensExpiringSoon: accounts.filter(
        (a) => a.token_expires_at && new Date(a.token_expires_at) - now < 7 * 86400000
      ).length,
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.status === 'published').length,
      queuedPosts: posts.filter((p) => ['queued', 'processing', 'publishing'].includes(p.status)).length,
      failedPosts: posts.filter((p) => p.status === 'failed').length,
      totalViews: sum(posts, 'views_count'),
      totalLikes: sum(posts, 'likes_count'),
      totalComments: sum(posts, 'comments_count'),
      revenueInr: sum(payments, 'amount_paise') / 100,
      revenueThisMonth: sum(payments.filter((p) => dayKey(p.created_at).startsWith(monthKey)), 'amount_paise') / 100,
      revenueToday: sum(payments.filter((p) => dayKey(p.created_at) === todayKey), 'amount_paise') / 100,
    };

    return NextResponse.json({ stats, series, storage });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
