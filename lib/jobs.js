import {
  createReelContainer,
  checkContainerStatus,
  publishReelContainer,
  fetchMediaStats,
  postComment,
} from '@/lib/meta';
import { notifyAccount } from '@/lib/telegram';
import { POST_RETENTION_DAYS } from '@/lib/plan';
import { removeReelFiles } from '@/lib/supabase';
import { withToken } from '@/lib/tokenPool';
import { failedJobsEnabled, recordFailedJob, resolveFailedJob } from '@/lib/failedJobs';
import { bumpMediaCount } from '@/lib/insights';

const PROCESSING_TIMEOUT_MS = 20 * 60 * 1000; // Instagram gets 20 minutes to process a video
const PUBLISHING_STUCK_MS = 5 * 60 * 1000;
const STATS_REFRESH_MS = 3 * 60 * 60 * 1000; // Auto stats sync every 3 hours
const FAILED_STORAGE_KEEP_MS = 24 * 60 * 60 * 1000; // Keep failed videos 24h so Retry can use the same URL
const MAX_AUTO_RETRIES = 3; // A failed reel is tried again automatically from the same hosted URL
const RETRY_DELAYS_MIN = [2, 5, 10]; // wait before auto-retry 1, 2, 3 (old in-row retry)
// Errors where trying again cannot help (login / permission problems)
const NO_RETRY = /disconnected|oauth|access token|session has expired|permission|not authorized|\(#10\)|\(#200\)|code 190/i;

function nowIso() {
  return new Date().toISOString();
}

function retentionDate() {
  return new Date(Date.now() + POST_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Instagram accounts whose premium plan is active right now. */
async function loadPremiumIds(supabase, igUserIds) {
  const ids = [...new Set(igUserIds.map(String))];
  if (!ids.length) return new Set();
  const { data } = await supabase
    .from('instagram_accounts')
    .select('ig_user_id, premium_until')
    .in('ig_user_id', ids)
    .gt('premium_until', nowIso());
  return new Set((data || []).map((a) => String(a.ig_user_id)));
}

export async function removeStoredVideo(supabase, post, { clearUrl = false } = {}) {
  if (!post?.storage_path || post.storage_deleted) return;
  const { failed } = await removeReelFiles([post.storage_path]);
  if (failed) return; // keep it marked as stored – cleanup / admin panel tries again later
  await supabase
    .from('posts')
    .update({
      storage_deleted: true,
      // Published: only the Instagram link is kept, the video URL is not needed any more
      ...(clearUrl ? { video_url: null } : {}),
      updated_at: nowIso(),
    })
    .eq('id', post.id);
}

export function videoStillAvailable(post) {
  return Boolean(post.video_url) && (!post.storage_path || !post.storage_deleted);
}

function retryPayload(post) {
  return {
    post_id: post.id,
    ig_user_id: String(post.ig_user_id),
    caption: String(post.caption || '').slice(0, 200),
    video_url: post.video_url || null,
    storage_path: post.storage_path || null,
    attempts: Number(post.attempts || 0),
  };
}

/**
 * Marks a reel as failed.
 * - Failed Jobs DB set up → the job goes to the separate failed_jobs table and
 *   the Auto-Retry Queue tries it again (2 → 5 → 10 min, max 3 times).
 * - Not set up → old behaviour: back to the queue in the same row, max 3 times.
 */
async function markFailed(supabase, post, message, { retry = true } = {}) {
  const text = String(message || 'Publishing failed.').slice(0, 450);
  const canRetry = retry && !NO_RETRY.test(text) && videoStillAvailable(post);

  // ---- New: separate Failed Jobs database + Auto-Retry Queue ----
  if (failedJobsEnabled()) {
    const job = await recordFailedJob({
      userId: post.ig_user_id,
      jobType: 'reel_upload',
      refId: post.id,
      payload: retryPayload(post),
      errorMessage: text,
      permanent: !canRetry,
    });
    if (job) {
      const willRetry = job.status === 'pending';
      await supabase
        .from('posts')
        .update({
          status: 'failed',
          creation_id: null,
          processing_started_at: null,
          error_message: willRetry
            ? `Auto-retry ${job.retryCount + 1}/${job.maxRetries} in ${job.waitMin} min: ${text}`.slice(0, 450)
            : text,
          updated_at: nowIso(),
        })
        .eq('id', post.id);
      if (!willRetry) {
        await notifyAccount(
          supabase,
          post.ig_user_id,
          `❌ Reel failed: ${String(post.caption || '').slice(0, 60)}\nReason: ${text}\nOpen Reelmaster and tap Retry.`
        );
      }
      return willRetry ? 'retrying' : 'failed';
    }
    // Failed Jobs DB not reachable → fall through to the old behaviour
  }

  // ---- Old behaviour: retry inside the posts row ----
  const attempts = Number(post.attempts || 0);
  if (canRetry && attempts < MAX_AUTO_RETRIES) {
    const wait = RETRY_DELAYS_MIN[Math.min(attempts, RETRY_DELAYS_MIN.length - 1)] || 5;
    const { data } = await supabase
      .from('posts')
      .update({
        status: 'queued',
        creation_id: null,
        processing_started_at: null,
        scheduled_at: new Date(Date.now() + wait * 60000).toISOString(),
        error_message: `Auto-retry ${attempts}/${MAX_AUTO_RETRIES} in ${wait} min: ${text}`,
        updated_at: nowIso(),
      })
      .eq('id', post.id)
      .in('status', ['processing', 'publishing'])
      .select('id');
    if (Array.isArray(data) && data.length) return 'retrying';
  }

  await supabase
    .from('posts')
    .update({
      status: 'failed',
      error_message: text,
      updated_at: nowIso(),
    })
    .eq('id', post.id);
  await notifyAccount(
    supabase,
    post.ig_user_id,
    `❌ Reel failed: ${String(post.caption || '').slice(0, 60)}\nReason: ${text}\nOpen Reelmaster and tap Retry.`
  );
  return 'failed';
}

/** Moves a claimed row from one status to another. Returns true if this worker won the claim. */
async function claim(supabase, postId, fromStatus, patch) {
  const { data } = await supabase
    .from('posts')
    .update({ ...patch, updated_at: nowIso() })
    .eq('id', postId)
    .eq('status', fromStatus)
    .select('id');
  return Array.isArray(data) && data.length > 0;
}

function rateLimitNote(err) {
  return String(err?.message || 'Instagram rate limit – continues automatically.').slice(0, 450);
}

async function finishPublished(supabase, post, mediaId) {
  let stats = null;
  try {
    stats = await withToken(supabase, post.ig_user_id, (token) => fetchMediaStats({ mediaId, accessToken: token }));
  } catch {
    stats = null;
  }

  await supabase
    .from('posts')
    .update({
      status: 'published',
      ig_media_id: mediaId,
      permalink: stats?.permalink || null,
      thumbnail_url: stats?.thumbnailUrl || null,
      likes_count: stats?.likes || 0,
      comments_count: stats?.comments || 0,
      views_count: stats?.views || 0,
      published_at: nowIso(),
      last_synced_at: nowIso(),
      expires_at: retentionDate(),
      error_message: null,
      updated_at: nowIso(),
    })
    .eq('id', post.id);

  // Live dashboard: total posts +1 right away
  await bumpMediaCount(supabase, post.ig_user_id);
  // It worked – remove it from the failed jobs table (if it was a retry)
  await resolveFailedJob('reel_upload', post.id);

  // Video published – delete it from storage right away, keep only the Instagram link
  await removeStoredVideo(supabase, post, { clearUrl: true });

  // Auto first comment
  if (post.first_comment) {
    let commentStatus = 'posted';
    try {
      await withToken(supabase, post.ig_user_id, (token) =>
        postComment({ mediaId, accessToken: token, message: post.first_comment })
      );
    } catch (err) {
      commentStatus = `failed: ${String(err.message || '').slice(0, 200)}`;
    }
    await supabase.from('posts').update({ first_comment_status: commentStatus }).eq('id', post.id);
  }

  await notifyAccount(
    supabase,
    post.ig_user_id,
    `✅ Reel published!${stats?.permalink ? `\n${stats.permalink}` : ''}\n${String(post.caption || '').slice(0, 80)}`
  );
}

async function advanceProcessing(supabase, post) {
  const startedAt = new Date(post.processing_started_at || post.updated_at || Date.now()).getTime();

  let statusData;
  try {
    statusData = await withToken(supabase, post.ig_user_id, (token) =>
      checkContainerStatus({ creationId: post.creation_id, accessToken: token })
    );
  } catch (err) {
    if (err.noToken) {
      return markFailed(supabase, post, err.message, { retry: false });
    }
    if (err.rateLimited) {
      // Every token is cooling down – just wait, the job does not fail
      await supabase.from('posts').update({ error_message: rateLimitNote(err) }).eq('id', post.id);
      return 'waiting';
    }
    if (Date.now() - startedAt > PROCESSING_TIMEOUT_MS) {
      return markFailed(supabase, post, err.message);
    }
    return 'waiting';
  }

  const code = statusData?.status_code;

  if (code === 'FINISHED') {
    const won = await claim(supabase, post.id, 'processing', { status: 'publishing' });
    if (!won) return 'skipped';
    try {
      const mediaId = await withToken(supabase, post.ig_user_id, (token) =>
        publishReelContainer({
          igUserId: post.ig_user_id,
          accessToken: token,
          creationId: post.creation_id,
        })
      );
      await finishPublished(supabase, post, mediaId);
      return 'published';
    } catch (err) {
      if (err.rateLimited) {
        // Instagram refused the call (nothing was posted) – try publishing again later
        await claim(supabase, post.id, 'publishing', { status: 'processing', error_message: rateLimitNote(err) });
        return 'waiting';
      }
      // No auto-retry here: Instagram may have posted it already (avoids double reels)
      return markFailed(supabase, post, err.message, { retry: false });
    }
  }

  if (code === 'PUBLISHED') {
    await supabase
      .from('posts')
      .update({
        status: 'published',
        published_at: nowIso(),
        expires_at: retentionDate(),
        error_message: 'Published on Instagram (link will appear after the next sync).',
        updated_at: nowIso(),
      })
      .eq('id', post.id);
    await bumpMediaCount(supabase, post.ig_user_id);
    await resolveFailedJob('reel_upload', post.id);
    await removeStoredVideo(supabase, post, { clearUrl: true });
    return 'published';
  }

  if (code === 'ERROR' || code === 'EXPIRED') {
    return markFailed(
      supabase,
      post,
      statusData?.status ||
        `Instagram could not process this video (${code}). Use MP4 (H.264), 9:16, 3–90 seconds.`
    );
  }

  if (Date.now() - startedAt > PROCESSING_TIMEOUT_MS) {
    return markFailed(supabase, post, 'Instagram video processing timed out. Tap Retry.');
  }

  return 'waiting';
}

async function startQueued(supabase, rawPost) {
  const previousAttempts = Number(rawPost.attempts || 0);
  const post = { ...rawPost, attempts: previousAttempts + 1 };
  const won = await claim(supabase, post.id, 'queued', {
    status: 'processing',
    processing_started_at: nowIso(),
    attempts: post.attempts,
    error_message: null,
  });
  if (!won) return 'skipped';

  try {
    const creationId = await withToken(supabase, post.ig_user_id, (token) =>
      createReelContainer({
        igUserId: post.ig_user_id,
        accessToken: token,
        videoUrl: post.video_url,
        caption: post.caption,
        thumbOffsetMs: post.thumb_offset_ms,
      })
    );
    await supabase
      .from('posts')
      .update({ creation_id: creationId, updated_at: nowIso() })
      .eq('id', post.id);
    return 'started';
  } catch (err) {
    if (err.rateLimited) {
      // All tokens are cooling down: back to the queue without counting a failed try
      await claim(supabase, post.id, 'processing', {
        status: 'queued',
        attempts: previousAttempts,
        processing_started_at: null,
        scheduled_at: err.retryAt || new Date(Date.now() + 15 * 60000).toISOString(),
        error_message: rateLimitNote(err),
      });
      return 'waiting';
    }
    if (err.noToken) return markFailed(supabase, post, err.message, { retry: false });
    return markFailed(supabase, post, err.message);
  }
}

/**
 * Runs one step of the background publishing queue.
 * igUserIds = limit to these accounts (page-open ticks). Empty = all accounts (cron).
 */
export async function processQueue(supabase, { igUserIds = [], limit = 5 } = {}) {
  const summary = { started: 0, published: 0, failed: 0, waiting: 0 };
  const now = nowIso();

  // 0. Rescue rows stuck in "publishing" (function was stopped mid-way)
  {
    let q = supabase
      .from('posts')
      .update({ status: 'processing', updated_at: now })
      .eq('status', 'publishing')
      .lt('updated_at', new Date(Date.now() - PUBLISHING_STUCK_MS).toISOString());
    if (igUserIds.length) q = q.in('ig_user_id', igUserIds);
    await q;
  }

  // 1. Processing rows: check Instagram and publish when ready
  let processingQuery = supabase
    .from('posts')
    .select('*')
    .eq('status', 'processing')
    .not('creation_id', 'is', null)
    .order('updated_at', { ascending: true })
    .limit(limit);
  if (igUserIds.length) processingQuery = processingQuery.in('ig_user_id', igUserIds);
  const { data: processing } = await processingQuery;

  // 2. Queued rows that are due – premium accounts go first, then oldest first
  let queuedQuery = supabase
    .from('posts')
    .select('*')
    .eq('status', 'queued')
    .lte('scheduled_at', now)
    .order('scheduled_at', { ascending: true })
    .limit(Math.max(limit * 10, 30));
  if (igUserIds.length) queuedQuery = queuedQuery.in('ig_user_id', igUserIds);
  const { data: dueRows } = await queuedQuery;
  const premiumIds = await loadPremiumIds(
    supabase,
    (dueRows || []).map((p) => p.ig_user_id)
  );
  const queued = (dueRows || [])
    .map((p, i) => ({ p, i, pro: premiumIds.has(String(p.ig_user_id)) ? 0 : 1 }))
    .sort((a, b) => a.pro - b.pro || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.p);

  for (const post of processing || []) {
    const result = await advanceProcessing(supabase, post);
    if (result === 'published') summary.published++;
    else if (result === 'failed') summary.failed++;
    else summary.waiting++;
  }

  for (const post of queued || []) {
    const result = await startQueued(supabase, post);
    if (result === 'started') summary.started++;
    else if (result === 'failed') summary.failed++;
    else if (result === 'retrying' || result === 'waiting') summary.waiting++;
  }

  return summary;
}

/** Refreshes views / likes / comments for published reels. */
export async function syncStats(supabase, { igUserIds = [], limit = 20, force = false } = {}) {
  let query = supabase
    .from('posts')
    .select('id, ig_user_id, ig_media_id, permalink, last_synced_at')
    .eq('status', 'published')
    .not('ig_media_id', 'is', null)
    .order('last_synced_at', { ascending: true, nullsFirst: true })
    .limit(limit);

  if (igUserIds.length) query = query.in('ig_user_id', igUserIds);
  if (!force) {
    const cutoff = new Date(Date.now() - STATS_REFRESH_MS).toISOString();
    query = query.or(`last_synced_at.is.null,last_synced_at.lt.${cutoff}`);
  }

  const { data: posts } = await query;
  if (!posts?.length) return 0;

  let synced = 0;
  // Small batches so one account does not burn every token at once
  for (let i = 0; i < posts.length; i += 5) {
    await Promise.all(
      posts.slice(i, i + 5).map(async (post) => {
        try {
          const s = await withToken(supabase, post.ig_user_id, (token) =>
            fetchMediaStats({ mediaId: post.ig_media_id, accessToken: token })
          );
          await supabase
            .from('posts')
            .update({
              views_count: s.views,
              likes_count: s.likes,
              comments_count: s.comments,
              shares_count: s.shares,
              saves_count: s.saves,
              reach_count: s.reach,
              permalink: s.permalink || post.permalink,
              thumbnail_url: s.thumbnailUrl,
              last_synced_at: nowIso(),
            })
            .eq('id', post.id);
          synced++;
        } catch {
          // Ignore single failures (rate limit / removed reel)
        }
      })
    );
  }
  return synced;
}

/** Deletes expired rows and frees storage held by old failed uploads. */
export async function cleanup(supabase, { igUserIds = [] } = {}) {
  const now = nowIso();

  // Expired rows – remove their videos first (if any are still stored)
  let expiredQuery = supabase
    .from('posts')
    .select('id, storage_path, storage_deleted')
    .lt('expires_at', now)
    .not('status', 'in', '(queued,processing,publishing)')
    .limit(200);
  if (igUserIds.length) expiredQuery = expiredQuery.in('ig_user_id', igUserIds);
  const { data: expired } = await expiredQuery;

  if (expired?.length) {
    const paths = expired.filter((p) => p.storage_path && !p.storage_deleted).map((p) => p.storage_path);
    if (paths.length) await removeReelFiles(paths);
    await supabase
      .from('posts')
      .delete()
      .in(
        'id',
        expired.map((p) => p.id)
      );
  }

  // Published / cancelled rows whose video is still stored (e.g. delete failed earlier)
  let leftoverQuery = supabase
    .from('posts')
    .select('id, status, storage_path, storage_deleted')
    .in('status', ['published', 'cancelled'])
    .eq('storage_deleted', false)
    .not('storage_path', 'is', null)
    .limit(200);
  if (igUserIds.length) leftoverQuery = leftoverQuery.in('ig_user_id', igUserIds);
  const { data: leftovers } = await leftoverQuery;
  if (leftovers?.length) {
    const { failed } = await removeReelFiles(leftovers.map((p) => p.storage_path));
    if (!failed) {
      await supabase
        .from('posts')
        .update({ storage_deleted: true, updated_at: now })
        .in('id', leftovers.map((p) => p.id));
      await supabase
        .from('posts')
        .update({ video_url: null })
        .in('id', leftovers.filter((p) => p.status === 'published').map((p) => p.id));
    }
  }

  // Failed rows older than 24h – free their storage
  let oldFailedQuery = supabase
    .from('posts')
    .select('id, storage_path, storage_deleted')
    .eq('status', 'failed')
    .eq('storage_deleted', false)
    .not('storage_path', 'is', null)
    .lt('updated_at', new Date(Date.now() - FAILED_STORAGE_KEEP_MS).toISOString())
    .limit(200);
  if (igUserIds.length) oldFailedQuery = oldFailedQuery.in('ig_user_id', igUserIds);
  const { data: oldFailed } = await oldFailedQuery;

  if (oldFailed?.length) {
    const { failed } = await removeReelFiles(oldFailed.map((p) => p.storage_path));
    if (failed) return;
    await supabase
      .from('posts')
      .update({ storage_deleted: true })
      .in(
        'id',
        oldFailed.map((p) => p.id)
      );
  }
}
