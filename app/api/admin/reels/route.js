import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

// GET /api/admin/reels?status=all|queued|processing|published|failed|cancelled&q=username
export async function GET(request) {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'all';
    const q = (searchParams.get('q') || '').trim().toLowerCase().replace(/^@/, '');

    const { data: accounts } = await supabase.from('instagram_accounts').select('ig_user_id, ig_username');
    const names = new Map((accounts || []).map((a) => [String(a.ig_user_id), a.ig_username]));

    let query = supabase
      .from('posts')
      .select('id, ig_user_id, caption, status, permalink, scheduled_at, attempts, views_count, likes_count, comments_count, error_message, storage_path, storage_deleted, file_size, created_at, published_at')
      .order('created_at', { ascending: false })
      .limit(300);
    if (status === 'processing') query = query.in('status', ['processing', 'publishing']);
    else if (status !== 'all') query = query.eq('status', status);
    if (q) {
      const ids = (accounts || [])
        .filter((a) => String(a.ig_username || '').toLowerCase().includes(q) || String(a.ig_user_id).includes(q))
        .map((a) => String(a.ig_user_id));
      if (!ids.length) return NextResponse.json({ posts: [] });
      query = query.in('ig_user_id', ids);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json({
      posts: (data || []).map((p) => ({ ...p, ig_username: names.get(String(p.ig_user_id)) || null })),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
