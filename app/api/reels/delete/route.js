import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { removeReelFiles } from '@/lib/supabase';
import { removeUsage } from '@/lib/plan';
import { resolveFailedJobs } from '@/lib/failedJobs';

export const dynamic = 'force-dynamic';

const DELETABLE = ['published', 'failed', 'cancelled'];

// Deletes reels from the website history (links list). The reel stays on Instagram.
// Body: { ids: [...] }  (max 200)
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const { ids } = await readJson(request);
    const list = Array.isArray(ids) ? ids.map(String).filter(Boolean).slice(0, 200) : [];
    if (!list.length) return NextResponse.json({ error: 'Pehle reels select karein.' }, { status: 400 });

    const { data: rows, error } = await supabase
      .from('posts')
      .select('id, status, storage_path, storage_deleted')
      .eq('ig_user_id', account.ig_user_id)
      .in('id', list)
      .in('status', DELETABLE);
    if (error) throw new Error(error.message);
    if (!rows?.length) return NextResponse.json({ error: 'Yeh reels abhi publish ho rahi hain — baad mein delete karein.' }, { status: 400 });

    const delIds = rows.map((r) => r.id);
    const { error: delError } = await supabase.from('posts').delete().in('id', delIds).in('status', DELETABLE);
    if (delError) throw new Error(delError.message);

    const files = rows.filter((r) => r.storage_path && !r.storage_deleted).map((r) => r.storage_path);
    if (files.length) await removeReelFiles(files);

    // Failed reels never went live → give the monthly credit back, stop their auto-retry
    const failed = rows.filter((r) => r.status !== 'published').map((r) => r.id);
    if (failed.length) {
      await removeUsage(supabase, { kind: 'reel', refIds: failed });
      await resolveFailedJobs('reel_upload', failed);
    }

    return NextResponse.json({ success: true, deleted: delIds.length, skipped: list.length - delIds.length });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
