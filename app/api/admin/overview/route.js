import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const allowedEmail = (process.env.ADMIN_EMAIL || 'kingjahid0786@gmail.com')
      .trim()
      .toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';

    const providedEmail = (req.headers.get('x-admin-email') || '').trim().toLowerCase();
    const providedPassword = req.headers.get('x-admin-password') || '';

    if (
      !adminPassword ||
      providedEmail !== allowedEmail ||
      providedPassword !== adminPassword
    ) {
      return NextResponse.json({ error: 'Invalid admin email or password.' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();

    const [{ data: accounts, error: accErr }, { data: posts, error: postErr }] =
      await Promise.all([
        supabase
          .from('instagram_accounts')
          .select('id, ig_user_id, ig_username, token_expires_at, created_at, updated_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('posts')
          .select(
            'id, user_id, media_id, caption, permalink, status, views_count, likes_count, comments_count, error_message, created_at, last_synced_at'
          )
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

    if (accErr) throw new Error(accErr.message);
    if (postErr) throw new Error(postErr.message);

    const safePosts = posts || [];
    const safeAccounts = accounts || [];

    const stats = {
      totalAccounts: safeAccounts.length,
      totalPosts: safePosts.length,
      publishedPosts: safePosts.filter((p) => p.status === 'published').length,
      processingPosts: safePosts.filter((p) => p.status === 'processing').length,
      failedPosts: safePosts.filter((p) => p.status === 'failed').length,
      totalViews: safePosts.reduce((sum, p) => sum + Number(p.views_count || 0), 0),
      totalLikes: safePosts.reduce((sum, p) => sum + Number(p.likes_count || 0), 0),
      totalComments: safePosts.reduce((sum, p) => sum + Number(p.comments_count || 0), 0),
    };

    return NextResponse.json({ stats, accounts: safeAccounts, posts: safePosts });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
