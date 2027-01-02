import crypto from 'crypto';
import { isRateLimitError, isInvalidTokenError, fetchAllInstagramAccounts } from '@/lib/meta';

// ---------------------------------------------------------------------
// Token Rotation & Rate-Limit Pool
// Every Instagram account can have many tokens in "token_pool":
//   - the long-lived user token of every website user who connected it
//   - the Page token of its Facebook Page (does not expire)
//   - extra tokens the admin adds (admin panel → Jobs & Tokens)
// Each API call uses the token that was used least recently. When a token
// hits a rate limit (HTTP 429 or Graph codes 4 / 17 / 32 / 613 / 800xx) it is
// put on cooldown and the next active token continues the same job.
// If the table is missing, the old single token from instagram_accounts is used.
// ---------------------------------------------------------------------

const TABLE = 'token_pool';

const COOLDOWN_MIN_BY_CODE = {
  4: 10, // app-level limit
  17: 60, // user-level limit
  32: 60, // page-level limit
  613: 15, // custom limit
};
const DEFAULT_COOLDOWN_MIN = 15;
const BUC_COOLDOWN_MIN = 60; // 800xx business use case limits

export class AllTokensLimitedError extends Error {
  constructor(retryAt) {
    const at = retryAt ? new Date(retryAt) : new Date(Date.now() + DEFAULT_COOLDOWN_MIN * 60000);
    super(
      `Instagram rate limit on every token of this account. It continues automatically after ${at.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })} IST.`
    );
    this.name = 'AllTokensLimitedError';
    this.rateLimited = true;
    this.retryAt = at.toISOString();
  }
}

export class NoTokenError extends Error {
  constructor() {
    super('Instagram account disconnected. Connect again and Retry.');
    this.name = 'NoTokenError';
    this.noToken = true;
  }
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function cooldownMinutes(err) {
  const code = Number(err?.code);
  if (COOLDOWN_MIN_BY_CODE[code]) return COOLDOWN_MIN_BY_CODE[code];
  if (code >= 80001 && code <= 80009) return BUC_COOLDOWN_MIN;
  return DEFAULT_COOLDOWN_MIN;
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * Adds / refreshes tokens for one Instagram account.
 * tokens: [{ token, kind: 'user' | 'page' | 'extra', pageId, expiresAt, label, addedBy }]
 */
export async function registerTokens(supabase, igUserId, tokens) {
  const rows = (tokens || [])
    .filter((t) => t && t.token)
    .map((t) => ({
      ig_user_id: String(igUserId),
      token: String(t.token),
      token_hash: hashToken(t.token),
      token_kind: ['user', 'page', 'extra'].includes(t.kind) ? t.kind : 'user',
      page_id: t.pageId ? String(t.pageId) : null,
      label: t.label ? String(t.label).slice(0, 80) : null,
      added_by: t.addedBy ? String(t.addedBy).slice(0, 120) : null,
      expires_at: t.expiresAt || null,
      status: 'active',
      cooldown_until: null,
      last_error: null,
      fail_count: 0,
      updated_at: nowIso(),
    }));
  if (!rows.length) return 0;
  try {
    const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'ig_user_id,token_hash' });
    if (error) return 0;
    return rows.length;
  } catch {
    return 0;
  }
}

async function loadPoolRows(supabase, igUserId) {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('id, token, token_kind, page_id, status, cooldown_until, last_used_at, use_count, fail_count, expires_at')
      .eq('ig_user_id', String(igUserId))
      .neq('status', 'invalid')
      .order('last_used_at', { ascending: true, nullsFirst: true })
      .limit(50);
    if (error) return null;
    return data || [];
  } catch {
    return null;
  }
}

/**
 * Tokens that can be used right now, least recently used first.
 * kind = 'page' → only Page tokens (needed for DMs).
 * Returns { candidates, nextFreeAt }.
 */
export async function getTokenCandidates(supabase, igUserId, { kind = null } = {}) {
  const now = Date.now();
  const rows = await loadPoolRows(supabase, igUserId);
  const candidates = [];
  let nextFreeAt = null;

  for (const r of rows || []) {
    if (kind && r.token_kind !== kind) continue;
    if (r.expires_at && new Date(r.expires_at).getTime() < now) continue;
    const coolingUntil = r.cooldown_until ? new Date(r.cooldown_until).getTime() : 0;
    if (r.status === 'cooldown' && coolingUntil > now) {
      if (!nextFreeAt || coolingUntil < nextFreeAt) nextFreeAt = coolingUntil;
      continue;
    }
    candidates.push({ id: r.id, token: r.token, kind: r.token_kind, pageId: r.page_id, useCount: Number(r.use_count || 0) });
  }

  // Fallback: tokens saved on the account itself (old behaviour / pool table missing)
  const { data: acc } = await supabase
    .from('instagram_accounts')
    .select('*')
    .eq('ig_user_id', String(igUserId))
    .maybeSingle();
  const known = new Set(candidates.map((c) => c.token));
  // Only when the pool is missing or has nothing usable, so a cooled-down token is not reused.
  const useFallback = rows === null || (!candidates.length && !nextFreeAt);
  if (acc && useFallback) {
    if (!kind || kind === 'page') {
      if (acc.page_access_token && !known.has(acc.page_access_token)) {
        candidates.push({ id: null, token: acc.page_access_token, kind: 'page', pageId: acc.page_id || null, useCount: 0 });
        known.add(acc.page_access_token);
      }
    }
    if (!kind || kind === 'user') {
      if (acc.access_token && !known.has(acc.access_token)) {
        candidates.push({ id: null, token: acc.access_token, kind: 'user', pageId: acc.page_id || null, useCount: 0 });
      }
    }
  }

  // Accounts connected before the upgrade: copy their saved tokens into the pool once
  if (acc && Array.isArray(rows) && rows.length === 0) {
    await registerTokens(supabase, igUserId, [
      acc.access_token ? { token: acc.access_token, kind: 'user', pageId: acc.page_id, expiresAt: acc.token_expires_at, label: 'Login token' } : null,
      acc.page_access_token ? { token: acc.page_access_token, kind: 'page', pageId: acc.page_id, label: 'Page token' } : null,
    ]);
  }

  // Page id is needed for DMs even when the token came from the user side
  for (const c of candidates) {
    if (!c.pageId && acc?.page_id) c.pageId = acc.page_id;
  }

  return { candidates, nextFreeAt: nextFreeAt ? new Date(nextFreeAt).toISOString() : null };
}

async function markUsed(supabase, candidate) {
  if (!candidate.id) return;
  try {
    await supabase
      .from(TABLE)
      .update({ last_used_at: nowIso(), use_count: candidate.useCount + 1, status: 'active', cooldown_until: null })
      .eq('id', candidate.id);
  } catch {
    // ignore
  }
}

async function markCooldown(supabase, candidate, err) {
  const until = new Date(Date.now() + cooldownMinutes(err) * 60000).toISOString();
  if (candidate.id) {
    try {
      await supabase
        .from(TABLE)
        .update({
          status: 'cooldown',
          cooldown_until: until,
          last_used_at: nowIso(),
          last_error: String(err?.message || 'Rate limit').slice(0, 300),
          updated_at: nowIso(),
        })
        .eq('id', candidate.id);
    } catch {
      // ignore
    }
  }
  return until;
}

async function markInvalid(supabase, candidate, err) {
  if (!candidate.id) return;
  try {
    await supabase
      .from(TABLE)
      .update({
        status: 'invalid',
        last_error: String(err?.message || 'Invalid token').slice(0, 300),
        fail_count: 99,
        updated_at: nowIso(),
      })
      .eq('id', candidate.id);
  } catch {
    // ignore
  }
}

/**
 * Runs fn(token, candidate) with token rotation.
 * - rate limit → cooldown this token, try the next one
 * - dead token → mark invalid, try the next one
 * - any other error → thrown as it is
 * Throws AllTokensLimitedError when every token is cooling down,
 * NoTokenError when the account has no token at all.
 */
export async function withToken(supabase, igUserId, fn, { kind = null, maxTries = 6 } = {}) {
  const { candidates, nextFreeAt } = await getTokenCandidates(supabase, igUserId, { kind });
  if (!candidates.length) {
    if (nextFreeAt) throw new AllTokensLimitedError(nextFreeAt);
    throw new NoTokenError();
  }

  let lastRateLimit = null;
  let earliestFree = nextFreeAt ? new Date(nextFreeAt).getTime() : null;
  let lastError = null;
  const list = candidates.slice(0, Math.max(1, maxTries));

  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    try {
      const result = await fn(c.token, c);
      await markUsed(supabase, c);
      return result;
    } catch (err) {
      if (isRateLimitError(err)) {
        const until = await markCooldown(supabase, c, err);
        const t = new Date(until).getTime();
        if (!earliestFree || t < earliestFree) earliestFree = t;
        lastRateLimit = err;
        continue;
      }
      if (isInvalidTokenError(err) && list.length > 1 && i < list.length - 1) {
        await markInvalid(supabase, c, err);
        lastError = err;
        continue;
      }
      if (isInvalidTokenError(err)) await markInvalid(supabase, c, err);
      throw err;
    }
  }

  if (lastRateLimit) throw new AllTokensLimitedError(earliestFree ? new Date(earliestFree).toISOString() : null);
  throw lastError || new NoTokenError();
}

/**
 * Keeps the pool fresh (runs from the cron at most every 12 hours):
 * - user tokens past their expiry → invalid
 * - for every working user token, Page tokens are generated again and saved
 *   (this is how new tokens are added automatically)
 */
export async function refreshTokenPool(supabase, { force = false } = {}) {
  const KEY = 'token_pool_refreshed_at';
  try {
    if (!force) {
      const { data } = await supabase.from('app_settings').select('value').eq('key', KEY).maybeSingle();
      const last = data?.value ? new Date(data.value).getTime() : 0;
      if (Date.now() - last < 12 * 60 * 60 * 1000) return { skipped: true };
    }
    await supabase
      .from('app_settings')
      .upsert({ key: KEY, value: nowIso(), updated_at: nowIso() }, { onConflict: 'key' });
  } catch {
    return { skipped: true };
  }

  let expired = 0;
  let added = 0;
  try {
    const { data: exp } = await supabase
      .from(TABLE)
      .update({ status: 'invalid', last_error: 'Token expired', updated_at: nowIso() })
      .lt('expires_at', nowIso())
      .neq('status', 'invalid')
      .select('id');
    expired = (exp || []).length;
  } catch {
    // ignore
  }

  try {
    const { data: userTokens } = await supabase
      .from(TABLE)
      .select('token')
      .eq('token_kind', 'user')
      .neq('status', 'invalid')
      .limit(40);
    const seen = new Set();
    for (const row of userTokens || []) {
      if (seen.has(row.token)) continue;
      seen.add(row.token);
      let accounts = [];
      try {
        accounts = await fetchAllInstagramAccounts(row.token);
      } catch (err) {
        if (isInvalidTokenError(err)) {
          await supabase.from(TABLE).update({ status: 'invalid', last_error: err.message, updated_at: nowIso() }).eq('token_hash', hashToken(row.token));
        }
        continue;
      }
      for (const a of accounts) {
        if (!a.pageAccessToken) continue;
        added += await registerTokens(supabase, a.igUserId, [{ token: a.pageAccessToken, kind: 'page', pageId: a.pageId, label: a.pageName || 'Page token' }]);
        await supabase
          .from('instagram_accounts')
          .update({ page_id: a.pageId, page_access_token: a.pageAccessToken, updated_at: nowIso() })
          .eq('ig_user_id', a.igUserId);
      }
    }
  } catch {
    // ignore
  }
  return { expired, added };
}

/** Pool summary for the admin panel (tokens are never sent to the browser). */
export async function poolSummary(supabase) {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('id, ig_user_id, token_kind, page_id, label, status, cooldown_until, last_used_at, use_count, last_error, expires_at, created_at, token')
      .order('ig_user_id')
      .order('created_at')
      .limit(1000);
    if (error) return { tableError: `${error.message} — run supabase/upgrade-v2.sql`, tokens: [] };
    return {
      tokens: (data || []).map(({ token, ...r }) => ({ ...r, preview: token ? `${String(token).slice(0, 6)}…${String(token).slice(-4)}` : '' })),
    };
  } catch (err) {
    return { tableError: err.message, tokens: [] };
  }
}
