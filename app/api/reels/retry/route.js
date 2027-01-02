import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { getPlanInfo, POST_RETENTION_DAYS } from '@/lib/plan';
import { resolveFailedJobs } from '@/lib/failedJobs';

export const dynamic = 'force-dynamic';

// Body: { ids: [...] } or { all: true } to retry every failed reel of the active account
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const body = await readJson(request);

    let query = supabase
      .from('posts')
      .select('id, video_url, storage_path, storage_deleted')
      .eq('ig_user_id', account.ig_user_id)
      .eq('status', 'failed');
    if (!body.all) {
      const ids = Array.isArray(body.ids) ? body.ids.slice(0, 50) : [];
      if (!ids.length) return NextResponse.json({ error: 'Nothing to retry.' }, { status: 400 });
      query = query.in('id', ids);
    }

    const { data: failed, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const retryable = (failed || []).filter(
      (p) => p.video_url && (!p.storage_path || !p.storage_deleted)
    );
    const notRetryable = (failed || []).length - retryable.length;

    if (!retryable.length) {
      return NextResponse.json(
        {
          error:
            'These videos are no longer stored (older than 48 hours). Please select them from the gallery again.',
        },
        { status: 400 }
      );
    }

    const plan = await getPlanInfo(supabase, account);
    if (plan.remainingToday !== null && retryable.length > plan.remainingToday) {
      return NextResponse.json(
        {
          error: `${plan.planName} plan: only ${plan.remainingToday} more reel(s) allowed today. Upgrade your plan for more.`,
          code: 'DAILY_LIMIT',
        },
        { status: 402 }
      );
    }

    const now = new Date();
    const { error: updErr } = await supabase
      .from('posts')
      .update({
        status: 'queued',
        creation_id: null,
        error_message: null,
        processing_started_at: null,
        scheduled_at: now.toISOString(),
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + POST_RETENTION_DAYS * 86400000).toISOString(),
        updated_at: now.toISOString(),
      })
      .in(
        'id',
        retryable.map((p) => p.id)
      )
      .eq('status', 'failed');

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    // Manual retry starts a fresh round – old auto-retry jobs for these reels are removed
    await resolveFailedJobs(
      'reel_upload',
      retryable.map((p) => p.id)
    );

    return NextResponse.json({ success: true, retried: retryable.length, skipped: notRetryable });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
