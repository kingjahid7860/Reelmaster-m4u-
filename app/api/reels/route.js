import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { getPlanInfo, getStorageUsage } from '@/lib/plan';

export const dynamic = 'force-dynamic';

const POST_FIELDS =
  'id, caption, status, scheduled_at, ig_media_id, permalink, thumbnail_url, views_count, likes_count, comments_count, shares_count, saves_count, reach_count, error_message, storage_path, storage_deleted, video_url, published_at, last_synced_at, created_at, expires_at';

export async function GET() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    // Remove links older than 7 days
    await supabase
      .from('posts')
      .delete()
      .eq('ig_user_id', account.ig_user_id)
      .eq('status', 'published')
      .lt('expires_at', new Date().toISOString());

    const { data: posts, error } = await supabase
      .from('posts')
      .select(POST_FIELDS)
      .eq('ig_user_id', account.ig_user_id)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const [storage, plan] = await Promise.all([
      getStorageUsage(supabase),
      getPlanInfo(supabase, account),
    ]);

    return NextResponse.json({
      posts: (posts || []).map((p) => ({
        ...p,
        can_retry:
          p.status === 'failed' && (Boolean(p.video_url) && (!p.storage_path || !p.storage_deleted)),
        storage_path: undefined,
        video_url: undefined,
      })),
      storage,
      plan,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
