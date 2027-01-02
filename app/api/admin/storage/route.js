import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { listBucketFiles, reelStorageTargets, removeFromBucket } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Reels that still need their video file (they are waiting / publishing / can be retried)
const NEEDS_FILE = ['queued', 'processing', 'publishing', 'failed'];

async function loadPosts(supabase) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('posts')
      .select('id, status, storage_path, storage_deleted, file_size')
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return rows;
}

function neededPaths(posts) {
  return new Set(
    posts
      .filter((p) => p.storage_path && !p.storage_deleted && NEEDS_FILE.includes(p.status))
      .map((p) => String(p.storage_path))
  );
}

const mb = (bytes) => Number((Number(bytes || 0) / (1024 * 1024)).toFixed(1));

// GET → what is stored right now
export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const posts = await loadPosts(supabase);
    const needed = neededPaths(posts);

    const counts = {};
    for (const p of posts) counts[p.status] = (counts[p.status] || 0) + 1;

    const targets = [];
    for (const t of reelStorageTargets()) {
      try {
        const files = await listBucketFiles(t.bucket);
        const extra = files.filter((f) => !needed.has(f.path));
        targets.push({
          key: t.key,
          label: t.label,
          files: files.length,
          usedMB: mb(files.reduce((s, f) => s + f.size, 0)),
          extraFiles: extra.length,
          extraMB: mb(extra.reduce((s, f) => s + f.size, 0)),
        });
      } catch (err) {
        targets.push({ key: t.key, label: t.label, error: err.message });
      }
    }

    return NextResponse.json({
      totalRows: posts.length,
      counts,
      neededFiles: needed.size,
      trackedMB: mb(
        posts.filter((p) => p.storage_path && !p.storage_deleted).reduce((s, p) => s + Number(p.file_size || 0), 0)
      ),
      targets,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST { action }
//  clean            → delete every video that is not needed any more (safe, queue keeps working)
//  delete_videos    → delete ALL videos; waiting reels are cancelled
//  clear_history    → delete published / failed / cancelled rows (and their videos)
//  delete_all       → delete ALL videos and ALL reel rows (confirm: "DELETE")
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const { action, confirm } = await readBody(request);
    const now = new Date().toISOString();
    const posts = await loadPosts(supabase);
    const needed = neededPaths(posts);
    let removedFiles = 0;
    let rows = 0;

    if (!['clean', 'delete_videos', 'clear_history', 'delete_all'].includes(action)) {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
    if (action === 'delete_all' && confirm !== 'DELETE') {
      return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });
    }

    if (action === 'clean') {
      for (const t of reelStorageTargets()) {
        const files = await listBucketFiles(t.bucket);
        const extra = files.filter((f) => !needed.has(f.path)).map((f) => f.path);
        if (extra.length) removedFiles += await removeFromBucket(t.bucket, extra);
      }
      // Rows that do not need a file any more → mark as deleted
      const doneIds = posts
        .filter((p) => p.storage_path && !p.storage_deleted && !NEEDS_FILE.includes(p.status))
        .map((p) => p.id);
      for (let i = 0; i < doneIds.length; i += 200) {
        const ids = doneIds.slice(i, i + 200);
        await supabase.from('posts').update({ storage_deleted: true, updated_at: now }).in('id', ids);
        rows += ids.length;
      }
      await supabase.from('posts').update({ video_url: null }).eq('status', 'published').eq('storage_deleted', true).not('storage_path', 'is', null);
    }

    if (action === 'delete_videos' || action === 'delete_all') {
      for (const t of reelStorageTargets()) {
        const files = await listBucketFiles(t.bucket);
        if (files.length) removedFiles += await removeFromBucket(t.bucket, files.map((f) => f.path));
      }
    }

    if (action === 'delete_videos') {
      // Waiting reels that used an uploaded video can not be published any more
      const { data: cancelled } = await supabase
        .from('posts')
        .update({ status: 'cancelled', error_message: 'Video deleted by admin', updated_at: now })
        .eq('status', 'queued')
        .not('storage_path', 'is', null)
        .eq('storage_deleted', false)
        .select('id');
      rows = (cancelled || []).length;
      await supabase
        .from('posts')
        .update({ storage_deleted: true, updated_at: now })
        .eq('storage_deleted', false)
        .not('storage_path', 'is', null);
    }

    if (action === 'clear_history') {
      const old = posts.filter((p) => ['published', 'failed', 'cancelled'].includes(p.status));
      const paths = old.filter((p) => p.storage_path && !p.storage_deleted).map((p) => p.storage_path);
      if (paths.length) {
        for (const t of reelStorageTargets()) {
          try {
            removedFiles += await removeFromBucket(t.bucket, paths);
          } catch {
            // ignore – file may not be in this bucket
          }
        }
      }
      const { data: deleted, error } = await supabase
        .from('posts')
        .delete()
        .in('status', ['published', 'failed', 'cancelled'])
        .select('id');
      if (error) throw new Error(error.message);
      rows = (deleted || []).length;
    }

    if (action === 'delete_all') {
      const { data: deleted, error } = await supabase.from('posts').delete().not('id', 'is', null).select('id');
      if (error) throw new Error(error.message);
      rows = (deleted || []).length;
    }

    await logAdmin(supabase, admin, `storage_${action}`, null, { removedFiles, rows });
    return NextResponse.json({ success: true, removedFiles, rows });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
