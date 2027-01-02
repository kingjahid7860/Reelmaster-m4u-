import { sendPrivateReply, replyToComment, fetchMediaComments, isRateLimitError } from '@/lib/meta';
import { withToken } from '@/lib/tokenPool';
import { getSettings } from '@/lib/settings';
import { getPlans } from '@/lib/plans';
import { isPremium, planFeatures, startOfMonthIST } from '@/lib/plan';
import { failedJobsEnabled, recordFailedJob, resolveFailedJob } from '@/lib/failedJobs';

// ---------------------------------------------------------------------
// Comment-to-DM Automation
// A viewer comments on a reel → webhook (or the cron poll as backup) finds
// the automation for that reel → keyword match → optional public reply →
// private DM to the viewer. Every comment is saved in comment_dm_log, so the
// same comment never gets two DMs (webhooks can arrive twice).
// ---------------------------------------------------------------------

export const AUTOMATIONS = 'comment_automations';
export const DM_LOG = 'comment_dm_log';

// DM errors where trying again cannot help
const DM_PERMANENT =
  /outside of allowed window|outside the allowed window|already (been )?replied|only one private reply|not available right now|cannot message|user.*(not|isn't) available|permission|not authorized|\(#10\)|\(#200\)|\(#551\)/i;
const DM_PERMANENT_CODES = new Set([10, 100, 200, 551]);

function nowIso() {
  return new Date().toISOString();
}

export function friendlySetupError(error) {
  const msg = String(error?.message || error || 'Database error');
  if (/comment_automations|comment_dm_log/i.test(msg) && /(does not exist|not find|schema cache)/i.test(msg)) {
    return 'Database setup pending: run supabase/upgrade-v2.sql in the Supabase SQL Editor.';
  }
  return msg;
}

/** Does the comment text match the automation's trigger? */
export function matchesKeyword(automation, text) {
  const mode = automation.match_mode || 'contains';
  if (mode === 'any') return true;
  const body = String(text || '').trim().toLowerCase();
  if (!body) return false;
  const words = String(automation.keyword || '')
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  if (!words.length) return true;
  if (mode === 'exact') return words.some((w) => body === w);
  return words.some((w) => body.includes(w));
}

function personalize(text, username) {
  return String(text || '')
    .replace(/\{username\}/gi, username ? `@${username}` : '')
    .replace(/\s{3,}/g, '  ')
    .trim();
}

/** Plan limits for Comment-to-DM for this account. */
export async function getAutomationLimits(supabase, account) {
  const settings = await getSettings(supabase);
  const premium = isPremium(account);
  const allPlans = await getPlans(supabase, { includeInactive: true });
  const current = premium ? allPlans.find((p) => p.id === String(account.plan_id)) || null : null;
  const features = planFeatures({ premium, current, settings });

  let used = 0;
  if (features.automationPeriod === 'total') {
    const { count } = await supabase
      .from(AUTOMATIONS)
      .select('id', { count: 'exact', head: true })
      .eq('ig_user_id', account.ig_user_id)
      .eq('active', true)
      .eq('deleted', false);
    used = count || 0;
  } else {
    const { count } = await supabase
      .from(AUTOMATIONS)
      .select('id', { count: 'exact', head: true })
      .eq('ig_user_id', account.ig_user_id)
      .gte('activated_at', startOfMonthIST());
    used = count || 0;
  }

  const limit = features.automationLimit;
  return {
    tier: features.tier,
    premium,
    planName: current ? current.name : premium ? 'Premium' : 'Free',
    limit,
    period: features.automationPeriod,
    used,
    remaining: limit === null ? null : Math.max(0, limit - used),
  };
}

/**
 * Free accounts (e.g. premium ended): only the oldest N active automations keep working.
 * Premium accounts: every active automation works (limits are checked when turning on).
 */
async function automationStillAllowed(supabase, account, automation) {
  if (isPremium(account)) return true;
  const settings = await getSettings(supabase);
  const freeLimit = Number(settings.free_automation_limit ?? 2);
  if (freeLimit <= 0) return false;
  const { data } = await supabase
    .from(AUTOMATIONS)
    .select('id')
    .eq('ig_user_id', account.ig_user_id)
    .eq('active', true)
    .eq('deleted', false)
    .order('created_at', { ascending: true })
    .limit(freeLimit);
  return (data || []).some((r) => r.id === automation.id);
}

/** Sends the DM (and the optional public reply) for one saved log row. */
export async function deliverForLog(supabase, automation, log) {
  const username = log.commenter_username || '';
  const dmText = personalize(automation.dm_message, username);
  let replyStatus = null;

  // 1. Optional public reply under the comment
  if (automation.reply_enabled && automation.reply_message && !log.reply_status) {
    try {
      await withToken(supabase, automation.ig_user_id, (token) =>
        replyToComment({ commentId: log.comment_id, accessToken: token, message: personalize(automation.reply_message, username) })
      );
      replyStatus = 'posted';
    } catch (err) {
      replyStatus = `failed: ${String(err.message || '').slice(0, 150)}`;
    }
  }

  // 2. Private DM (needs the Page token)
  try {
    await withToken(
      supabase,
      automation.ig_user_id,
      (token, c) => {
        if (!c.pageId) {
          throw Object.assign(new Error('No Facebook Page linked to this Instagram account. Reconnect Instagram and select the Page (needed for DMs).'), { code: 10 });
        }
        return sendPrivateReply({ pageId: c.pageId, pageAccessToken: token, commentId: log.comment_id, message: dmText });
      },
      { kind: 'page' }
    );
    await supabase
      .from(DM_LOG)
      .update({ status: 'sent', error: null, ...(replyStatus ? { reply_status: replyStatus } : {}), updated_at: nowIso() })
      .eq('id', log.id);
    await supabase.from(AUTOMATIONS).update({ last_triggered_at: nowIso() }).eq('id', automation.id);
    await resolveFailedJob('comment_dm', log.comment_id);
    return { ok: true };
  } catch (err) {
    let message = err.message || 'DM failed.';
    if (err.noToken) {
      message = 'No Facebook Page token for this account. Reconnect Instagram and select the Facebook Page (needed for DMs).';
    }
    const permanent =
      !err.rateLimited &&
      !isRateLimitError(err) &&
      (err.noToken || DM_PERMANENT.test(message) || DM_PERMANENT_CODES.has(Number(err.code)));

    let status = 'failed';
    if (failedJobsEnabled()) {
      const job = await recordFailedJob({
        userId: automation.ig_user_id,
        jobType: 'comment_dm',
        refId: log.comment_id,
        payload: {
          automation_id: automation.id,
          log_id: log.id,
          comment_id: log.comment_id,
          ig_user_id: automation.ig_user_id,
          commenter_username: username,
        },
        errorMessage: message,
        permanent,
        delayMin: err.retryAt ? Math.max(1, Math.ceil((new Date(err.retryAt).getTime() - Date.now()) / 60000)) : null,
      });
      if (job?.status === 'pending') status = 'retrying';
    }
    await supabase
      .from(DM_LOG)
      .update({
        status,
        error: String(message).slice(0, 400),
        ...(replyStatus ? { reply_status: replyStatus } : {}),
        updated_at: nowIso(),
      })
      .eq('id', log.id);
    return { ok: false, error: message, status };
  }
}

/**
 * Handles one comment (from the webhook or the poll).
 * Returns a short result word: sent | failed | retrying | duplicate | no_automation | no_match | own_comment | not_allowed
 */
export async function handleComment(supabase, { igUserId, commentId, text, fromId, fromUsername, mediaId, source = 'webhook' }) {
  if (!igUserId || !commentId || !mediaId) return 'invalid';
  if (fromId && String(fromId) === String(igUserId)) return 'own_comment';

  const { data: automation } = await supabase
    .from(AUTOMATIONS)
    .select('*')
    .eq('ig_user_id', String(igUserId))
    .eq('media_id', String(mediaId))
    .eq('active', true)
    .eq('deleted', false)
    .maybeSingle();
  if (!automation) return 'no_automation';
  if (!matchesKeyword(automation, text)) return 'no_match';

  const { data: account } = await supabase
    .from('instagram_accounts')
    .select('ig_user_id, ig_username, premium_until, plan_id')
    .eq('ig_user_id', String(igUserId))
    .maybeSingle();
  if (!account) return 'no_automation';
  if (fromUsername && account.ig_username && String(fromUsername).toLowerCase() === String(account.ig_username).toLowerCase()) {
    return 'own_comment';
  }
  if (!(await automationStillAllowed(supabase, account, automation))) return 'not_allowed';

  // Save first – the unique comment_id stops double DMs
  const { data: log, error } = await supabase
    .from(DM_LOG)
    .insert({
      automation_id: automation.id,
      ig_user_id: String(igUserId),
      media_id: String(mediaId),
      comment_id: String(commentId),
      comment_text: String(text || '').slice(0, 500),
      commenter_id: fromId ? String(fromId) : null,
      commenter_username: fromUsername ? String(fromUsername).slice(0, 60) : null,
      source,
      status: 'processing',
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') return 'duplicate';
    return 'failed';
  }

  const result = await deliverForLog(supabase, automation, log);
  return result.ok ? 'sent' : result.status || 'failed';
}

/** Retry of a failed DM from the Auto-Retry Queue. Returns true when sent. */
export async function retryCommentDm(supabase, job) {
  const p = job.payload || {};
  const { data: log } = await supabase.from(DM_LOG).select('*').eq('comment_id', String(p.comment_id || job.ref_id)).maybeSingle();
  if (!log) return { done: true };
  if (log.status === 'sent') return { done: true };
  const { data: automation } = await supabase.from(AUTOMATIONS).select('*').eq('id', log.automation_id).maybeSingle();
  if (!automation || automation.deleted) return { done: true };
  const res = await deliverForLog(supabase, automation, log);
  return { done: res.ok };
}

/**
 * Backup for webhooks: reads the latest comments of active automations
 * (a few per cron run) and handles new ones. Comments written before the
 * automation was turned on are skipped.
 */
export async function pollAutomations(supabase, { limit = 10, igUserIds = [] } = {}) {
  const summary = { checked: 0, sent: 0 };
  let q = supabase
    .from(AUTOMATIONS)
    .select('*')
    .eq('active', true)
    .eq('deleted', false)
    .or(`last_polled_at.is.null,last_polled_at.lt.${new Date(Date.now() - 2 * 60000).toISOString()}`)
    .order('last_polled_at', { ascending: true, nullsFirst: true })
    .limit(limit);
  if (igUserIds.length) q = q.in('ig_user_id', igUserIds);
  const { data: list, error } = await q;
  if (error || !list?.length) return summary;

  for (const a of list) {
    summary.checked++;
    await supabase.from(AUTOMATIONS).update({ last_polled_at: nowIso() }).eq('id', a.id);
    let comments = [];
    try {
      comments = await withToken(supabase, a.ig_user_id, (token) => fetchMediaComments({ mediaId: a.media_id, accessToken: token, limit: 50 }));
    } catch {
      continue;
    }
    const since = new Date(a.activated_at || a.created_at).getTime() - 60000;
    const fresh = comments.filter((c) => c?.id && (!c.timestamp || new Date(c.timestamp).getTime() >= since));
    if (!fresh.length) continue;

    // Skip comments we already handled
    const { data: done } = await supabase.from(DM_LOG).select('comment_id').in('comment_id', fresh.map((c) => String(c.id)));
    const seen = new Set((done || []).map((d) => String(d.comment_id)));
    for (const c of fresh) {
      if (seen.has(String(c.id))) continue;
      const r = await handleComment(supabase, {
        igUserId: a.ig_user_id,
        commentId: c.id,
        text: c.text,
        fromId: c.from?.id,
        fromUsername: c.from?.username || c.username,
        mediaId: a.media_id,
        source: 'poll',
      });
      if (r === 'sent') summary.sent++;
    }
  }
  return summary;
}
