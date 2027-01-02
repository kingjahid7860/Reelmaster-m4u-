import {
  failedJobsEnabled,
  claimDueJobs,
  staleRetryingJobs,
  updateFailedJob,
  resolveFailedJob,
  retryDelayMinutes,
} from '@/lib/failedJobs';
import { videoStillAvailable } from '@/lib/jobs';
import { retryCommentDm } from '@/lib/automation';
import { POST_RETENTION_DAYS } from '@/lib/plan';

// ---------------------------------------------------------------------
// Auto-Retry Queue: takes due jobs from the Failed Jobs database and tries
// them again.
//  - reel_upload → the reel goes back to the publishing queue in the main DB
//                  (same hosted video). Success deletes the failed job; a new
//                  failure updates it (next wait, or failed_permanently).
//  - comment_dm  → the DM is sent again right here.
// ---------------------------------------------------------------------

function nowIso() {
  return new Date().toISOString();
}

async function retryReel(supabase, job) {
  const postId = job.payload?.post_id || job.ref_id;
  const { data: post } = await supabase.from('posts').select('*').eq('id', postId).maybeSingle();

  if (!post || post.status === 'published' || post.status === 'cancelled') {
    await resolveFailedJob('reel_upload', postId);
    return 'resolved';
  }
  if (post.status !== 'failed') return 'busy'; // already queued / processing again

  if (!videoStillAvailable(post)) {
    await updateFailedJob(job.id, {
      status: 'failed_permanently',
      next_retry_at: null,
      error_message: 'Video is no longer stored. Select it from the gallery again.',
    });
    await supabase
      .from('posts')
      .update({ error_message: 'Video is no longer stored. Select it from the gallery again.', updated_at: nowIso() })
      .eq('id', post.id);
    return 'gave_up';
  }

  const { data } = await supabase
    .from('posts')
    .update({
      status: 'queued',
      creation_id: null,
      processing_started_at: null,
      scheduled_at: nowIso(),
      expires_at: new Date(Date.now() + POST_RETENTION_DAYS * 86400000).toISOString(),
      error_message: `Auto-retry ${job.retry_count}/${job.max_retries} running…`,
      updated_at: nowIso(),
    })
    .eq('id', post.id)
    .eq('status', 'failed')
    .select('id');
  return Array.isArray(data) && data.length ? 'requeued' : 'busy';
}

async function retryDm(supabase, job) {
  const res = await retryCommentDm(supabase, job);
  if (res.done) {
    await resolveFailedJob('comment_dm', job.ref_id);
    return 'resolved';
  }
  // deliverForLog already saved the new state of the job (next wait or permanent)
  return 'failed_again';
}

/** Runs due failed jobs. userIds = only these Instagram accounts (page-open ticks). */
export async function processFailedJobs(supabase, { limit = 10, userIds = [] } = {}) {
  const summary = { retried: 0, resolved: 0, gaveUp: 0 };
  if (!failedJobsEnabled()) return summary;

  // Jobs stuck in "retrying" (worker stopped mid-way)
  if (!userIds.length) {
    const stale = await staleRetryingJobs({ minutes: 30 });
    for (const job of stale) {
      if (job.job_type === 'reel_upload') {
        const postId = job.payload?.post_id || job.ref_id;
        const { data: post } = await supabase.from('posts').select('id, status').eq('id', postId).maybeSingle();
        if (!post || post.status === 'published' || post.status === 'cancelled') {
          await resolveFailedJob('reel_upload', postId);
          continue;
        }
        if (['queued', 'processing', 'publishing'].includes(post.status)) continue;
      }
      await updateFailedJob(job.id, {
        status: job.retry_count >= job.max_retries ? 'failed_permanently' : 'pending',
        next_retry_at: new Date(Date.now() + retryDelayMinutes(job.retry_count) * 60000).toISOString(),
      });
    }
  }

  const jobs = await claimDueJobs({ limit, userIds });
  for (const job of jobs) {
    let result;
    try {
      result = job.job_type === 'comment_dm' ? await retryDm(supabase, job) : await retryReel(supabase, job);
    } catch (err) {
      await updateFailedJob(job.id, {
        status: job.retry_count >= job.max_retries ? 'failed_permanently' : 'pending',
        next_retry_at: new Date(Date.now() + retryDelayMinutes(job.retry_count) * 60000).toISOString(),
        error_message: String(err.message || 'Retry failed').slice(0, 1000),
      });
      continue;
    }
    summary.retried++;
    if (result === 'resolved') summary.resolved++;
    if (result === 'gave_up') summary.gaveUp++;
  }
  return summary;
}
