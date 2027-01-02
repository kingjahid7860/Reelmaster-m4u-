import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { removeReelFiles } from '@/lib/supabase';
import { removeUsage } from '@/lib/plan';

export const dynamic = 'force-dynamic';

// Cancels a queued / scheduled reel, or removes a failed one. Body: { id }
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const { id } = await readJson(request);
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const { data: post } = await supabase
      .from('posts')
      .select('id, status, storage_path, storage_deleted')
      .eq('id', id)
      .eq('ig_user_id', account.ig_user_id)
      .maybeSingle();

    if (!post) return NextResponse.json({ error: 'Reel not found.' }, { status: 404 });
    if (!['queued', 'failed'].includes(post.status)) {
      return NextResponse.json(
        { error: 'This reel is already being published and cannot be cancelled.' },
        { status: 400 }
      );
    }

    const { data: deleted } = await supabase
      .from('posts')
      .delete()
      .eq('id', post.id)
      .in('status', ['queued', 'failed'])
      .select('id');

    if (!deleted?.length) {
      return NextResponse.json(
        { error: 'This reel just started publishing and cannot be cancelled.' },
        { status: 409 }
      );
    }

    // A reel that never went live does not count for the monthly limit
    await removeUsage(supabase, { kind: 'reel', refIds: [post.id] });

    if (post.storage_path && !post.storage_deleted) {
      await removeReelFiles([post.storage_path]);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
