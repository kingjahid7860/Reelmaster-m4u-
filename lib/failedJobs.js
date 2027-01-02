import { createClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------
// Failed Jobs database (a SEPARATE Supabase project – your 3rd one).
// Failed reel uploads and failed Comment-DMs are saved here, not in the main
// database, and the Auto-Retry Queue tries them again after a short wait.
// Vercel env: FAILED_JOBS_SUPABASE_URL + FAILED_JOBS_SUPABASE_SERVICE_ROLE_KEY
// (server only – never the anon key). If not set, the old in-row retry is used.
// ---------------------------------------------------------------------

const TABLE = 'failed_jobs';
export const DEFAULT_MAX_RETRIES = 3;
const RETRY_DELAYS_MIN = [2, 5, 10, 20, 30]; // wait before retry 1, 2, 3, ...

let client = null;

function keyOf() {
  return process.env.FAILED_JOBS_SUPABASE_SERVICE_ROLE_KEY || '';
}

export function failedJobsEnabled() {
  return Boolean(process.env.FAILED_JOBS_SUPABASE_URL && keyOf());
}

export function getFailedJobsDb() {
  if (!failedJobsEnabled()) return null;
  if (!client) {
    client = createClient(process.env.FAILED_JOBS_SUPABASE_URL, keyOf(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export function retryDelayMinutes(retryCount) {
  return RETRY_DELAYS_MIN[Math.min(Math.max(0, retryCount), RETRY_DELAYS_MIN.length - 1)];
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * Saves (or updates) a failed job.
 * First failure → pending, retry in 2 min. Each next failure → next wait.
 * After max_retries (or permanent = true) → failed_permanently.
 * Returns { status, retryCount, maxRetries, nextRetryAt, waitMin } or null when the DB is not set / not reachable.
 */
export async function recordFailedJob({
  userId,
  jobType,
  refId,
  payload = {},
  errorMessage,
  permanent = false,
  maxRetries = DEFAULT_MAX_RETRIES,
  delayMin = null,
}) {
  const db = getFailedJobsDb();
  if (!db) return null;
  const message = String(errorMessage || 'Job failed.').slice(0, 1000);
  try {
    const { data: existing, error: readErr } = await db
      .from(TABLE)
      .select('id, retry_count, max_retries, status')
      .eq('job_type', jobType)
      .eq('ref_id', String(refId))
      .maybeSingle();
    if (readErr) return null;

    const retryCount = Number(existing?.retry_count || 0);
    const max = Number(existing?.max_retries || maxRetries || DEFAULT_MAX_RETRIES);
    const givesUp = permanent || retryCount >= max;
    const waitMin = givesUp ? null : delayMin ?? retryDelayMinutes(retryCount);
    const nextRetryAt = givesUp ? null : new Date(Date.now() + waitMin * 60000).toISOString();
    const row = {
      user_id: String(userId || ''),
      job_type: jobType,
      ref_id: String(refId),
      payload,
      error_message: message,
      retry_count: retryCount,
      max_retries: max,
      status: givesUp ? 'failed_permanently' : 'pending',
      next_retry_at: nextRetryAt,
      updated_at: nowIso(),
    };

    if (existing) {
      const { error } = await db.from(TABLE).update(row).eq('id', existing.id);
      if (error) return null;
    } else {
      const { error } = await db.from(TABLE).insert(row);
      if (error) return null;
    }
    return { status: row.status, retryCount, maxRetries: max, nextRetryAt, waitMin };
  } catch {
    return null;
  }
}

/** Job finished fine → remove it from the failed jobs table. */
export async function resolveFailedJob(jobType, refId) {
  return resolveFailedJobs(jobType, [refId]);
}

export async function resolveFailedJobs(jobType, refIds) {
  const db = getFailedJobsDb();
  const ids = [...new Set((refIds || []).filter(Boolean).map(String))];
  if (!db || !ids.length) return;
  try {
    await db.from(TABLE).delete().eq('job_type', jobType).in('ref_id', ids);
  } catch {
    // ignore
  }
}

/** Takes due pending jobs and marks them "retrying" (only one worker wins each job). */
export async function claimDueJobs({ limit = 10, userIds = [] } = {}) {
  const db = getFailedJobsDb();
  if (!db) return [];
  try {
    let q = db
      .from(TABLE)
      .select('*')
      .eq('status', 'pending')
      .lte('next_retry_at', nowIso())
      .order('next_retry_at', { ascending: true })
      .limit(limit);
    if (userIds.length) q = q.in('user_id', userIds.map(String));
    const { data, error } = await q;
    if (error || !data?.length) return [];

    const claimed = [];
    for (const job of data) {
      const { data: won } = await db
        .from(TABLE)
        .update({ status: 'retrying', retry_count: Number(job.retry_count || 0) + 1, updated_at: nowIso() })
        .eq('id', job.id)
        .eq('status', 'pending')
        .select('*');
      if (Array.isArray(won) && won.length) claimed.push(won[0]);
    }
    return claimed;
  } catch {
    return [];
  }
}

/** Jobs stuck in "retrying" for more than `minutes` (worker stopped mid-way). */
export async function staleRetryingJobs({ minutes = 30, limit = 20 } = {}) {
  const db = getFailedJobsDb();
  if (!db) return [];
  try {
    const { data } = await db
      .from(TABLE)
      .select('*')
      .eq('status', 'retrying')
      .lt('updated_at', new Date(Date.now() - minutes * 60000).toISOString())
      .limit(limit);
    return data || [];
  } catch {
    return [];
  }
}

export async function updateFailedJob(id, patch) {
  const db = getFailedJobsDb();
  if (!db) return;
  try {
    await db.from(TABLE).update({ ...patch, updated_at: nowIso() }).eq('id', id);
  } catch {
    // ignore
  }
}

/** Latest failed jobs for one account (shown to the user next to a failed reel). */
export async function jobsForRefs(jobType, refIds) {
  const db = getFailedJobsDb();
  const ids = [...new Set((refIds || []).filter(Boolean).map(String))];
  if (!db || !ids.length) return new Map();
  try {
    const { data } = await db
      .from(TABLE)
      .select('ref_id, status, retry_count, max_retries, next_retry_at, error_message')
      .eq('job_type', jobType)
      .in('ref_id', ids.slice(0, 300));
    return new Map((data || []).map((j) => [String(j.ref_id), j]));
  } catch {
    return new Map();
  }
}

// ----------------------------- Admin ---------------------------------

export async function listFailedJobs({ status = '', jobType = '', limit = 200 } = {}) {
  const db = getFailedJobsDb();
  if (!db) return { enabled: false, jobs: [], counts: {} };
  try {
    let q = db.from(TABLE).select('*').order('updated_at', { ascending: false }).limit(limit);
    if (status) q = q.eq('status', status);
    if (jobType) q = q.eq('job_type', jobType);
    const { data, error } = await q;
    if (error) return { enabled: true, jobs: [], counts: {}, tableError: `${error.message} — run supabase/failed-jobs.sql in the Failed Jobs project` };

    const counts = {};
    for (const s of ['pending', 'retrying', 'failed_permanently']) {
      const { count } = await db.from(TABLE).select('id', { count: 'exact', head: true }).eq('status', s);
      counts[s] = count || 0;
    }
    return { enabled: true, jobs: data || [], counts };
  } catch (err) {
    return { enabled: true, jobs: [], counts: {}, tableError: err.message };
  }
}

export async function adminRetryJob(id) {
  const db = getFailedJobsDb();
  if (!db) throw new Error('Failed Jobs database is not set up.');
  const { data: job, error } = await db.from(TABLE).select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!job) throw new Error('Job not found.');
  const { error: upErr } = await db
    .from(TABLE)
    .update({
      status: 'pending',
      next_retry_at: nowIso(),
      // Give a permanently failed job one more full round
      ...(job.status === 'failed_permanently' ? { retry_count: 0 } : {}),
      updated_at: nowIso(),
    })
    .eq('id', id);
  if (upErr) throw new Error(upErr.message);
}

export async function adminDeleteJobs({ id = null, status = null } = {}) {
  const db = getFailedJobsDb();
  if (!db) throw new Error('Failed Jobs database is not set up.');
  let q = db.from(TABLE).delete();
  if (id) q = q.eq('id', id);
  else if (status) q = q.eq('status', status);
  else throw new Error('Nothing to delete.');
  const { error } = await q;
  if (error) throw new Error(error.message);
}
