import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { POST_RETENTION_DAYS } from '@/lib/plan';
import { removeReelFiles } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// Body: { ids: [...], action: 'retry' | 'cancel' | 'delete' }
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { ids, action } = await readBody(request);
    const list = Array.isArray(ids) ? ids.slice(0, 200) : [];
    if (!list.length) return NextResponse.json({ error: 'No reels selected.' }, { status: 400 });

    const { data: posts, error } = await supabase
      .from('posts')
      .select('id, status, video_url, storage_path, storage_deleted')
      .in('id', list);
    if (error) throw new Error(error.message);

    const now = new Date();
    let done = 0;
    let skipped = 0;

    if (action === 'retry') {
      const ok = (posts || []).filter(
        (p) => p.status === 'failed' && p.video_url && (!p.storage_path || !p.storage_deleted)
      );
      skipped = (posts || []).length - ok.length;
      if (ok.length) {
        const { error: e } = await supabase
          .from('posts')
          .update({
            status: 'queued',
            creation_id: null,
            error_message: null,
            processing_started_at: null,
            attempts: 0,
            scheduled_at: now.toISOString(),
            expires_at: new Date(now.getTime() + POST_RETENTION_DAYS * 86400000).toISOString(),
            updated_at: now.toISOString(),
          })
          .in('id', ok.map((p) => p.id))
          .eq('status', 'failed');
        if (e) throw new Error(e.message);
        done = ok.length;
      }
    } else if (action === 'cancel') {
      const ok = (posts || []).filter((p) => p.status === 'queued');
      skipped = (posts || []).length - ok.length;
      if (ok.length) {
        const { error: e } = await supabase
          .from('posts')
          .update({ status: 'cancelled', error_message: 'Cancelled by admin', updated_at: now.toISOString() })
          .in('id', ok.map((p) => p.id))
          .eq('status', 'queued');
        if (e) throw new Error(e.message);
        done = ok.length;
      }
    } else if (action === 'delete') {
      const ok = (posts || []).filter((p) => !['processing', 'publishing'].includes(p.status));
      skipped = (posts || []).length - ok.length;
      const paths = ok.filter((p) => p.storage_path && !p.storage_deleted).map((p) => p.storage_path);
      if (paths.length) await removeReelFiles(paths);
      if (ok.length) {
        const { error: e } = await supabase.from('posts').delete().in('id', ok.map((p) => p.id));
        if (e) throw new Error(e.message);
        done = ok.length;
      }
    } else {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }

    await logAdmin(supabase, admin, `reels_${action}`, null, { count: done, ids: list.slice(0, 20) });
    return NextResponse.json({ success: true, done, skipped });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
