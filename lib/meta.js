const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const DEFAULT_CONFIG_ID = '1681509897089013';

// ---------------------------------------------------------------------
// Errors from the Graph API keep their code, so the token pool can tell a
// rate limit (switch token) apart from a real failure.
// ---------------------------------------------------------------------
export class GraphError extends Error {
  constructor(message, { status = 0, code = null, subcode = null, type = null } = {}) {
    super(message || 'Instagram API error.');
    this.name = 'GraphError';
    this.status = status;
    this.code = code === null || code === undefined ? null : Number(code);
    this.subcode = subcode === null || subcode === undefined ? null : Number(subcode);
    this.type = type;
  }
}

// 4 = app limit, 17 = user limit, 32 = page limit, 613 = custom limit,
// 80001–80009 = business use case (Instagram / Page) limits.
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80001, 80002, 80004, 80005, 80006, 80008, 80009]);

export function isRateLimitError(err) {
  if (!err) return false;
  if (err.rateLimited) return true;
  if (Number(err.status) === 429) return true;
  if (err.code !== null && err.code !== undefined && RATE_LIMIT_CODES.has(Number(err.code))) return true;
  return /rate limit|too many calls|request limit reached|application request limit/i.test(String(err.message || ''));
}

/** Token is dead (expired, password changed, app removed). */
export function isInvalidTokenError(err) {
  if (!err) return false;
  if (Number(err.code) === 190 || Number(err.code) === 102) return true;
  return /session has expired|error validating access token|invalid oauth|access token has expired/i.test(String(err.message || ''));
}

function toGraphError(res, data, fallback) {
  const e = data?.error || {};
  return new GraphError(e.error_user_msg || e.message || fallback, {
    status: res?.status || 0,
    code: e.code,
    subcode: e.error_subcode,
    type: e.type,
  });
}

export function getAppBaseUrl(req) {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  if (req?.url) {
    return new URL(req.url).origin;
  }
  return 'http://localhost:3000';
}

export function getRedirectUri(req) {
  return `${getAppBaseUrl(req)}/api/auth/instagram/callback`;
}

async function graphGet(path, params = {}) {
  const url = new URL(`${GRAPH_BASE}/${path.replace(/^\//, '')}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });
  let res;
  try {
    res = await fetch(url.toString(), { cache: 'no-store' });
  } catch (err) {
    return { ok: false, res: null, data: { error: { message: `Network error: ${err.message}` } } };
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && !data.error, res, data };
}

async function graphPost(path, params = {}) {
  const body = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  });
  let res;
  try {
    res = await fetch(`${GRAPH_BASE}/${path.replace(/^\//, '')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      cache: 'no-store',
    });
  } catch (err) {
    return { ok: false, res: null, data: { error: { message: `Network error: ${err.message}` } } };
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && !data.error, res, data };
}

export function buildOAuthUrl(redirectUri, state = 'reelmaster') {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  if (!appId) {
    throw new Error('Missing NEXT_PUBLIC_META_APP_ID environment variable.');
  }

  const configId = process.env.META_CONFIG_ID || DEFAULT_CONFIG_ID;

  // Facebook Login for Business: permissions come from config_id (no scope param)
  const params = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    display: 'popup',
    override_default_response_type: 'true',
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
    prompt: 'login',
  });

  return `https://www.facebook.com/dialog/oauth?${params.toString()}`;
}

export async function exchangeCodeForToken(code, redirectUri) {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!appId || !appSecret) {
    throw new Error('Missing Meta App ID or App Secret in environment variables.');
  }

  const { ok, data } = await graphGet('oauth/access_token', {
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code: code.replace(/#_$/, ''),
  });
  if (!ok) {
    throw new Error(data.error?.message || 'Failed to exchange OAuth code for token.');
  }
  return data;
}

export async function exchangeForLongLivedToken(shortLivedToken) {
  const { ok, data } = await graphGet('oauth/access_token', {
    grant_type: 'fb_exchange_token',
    client_id: process.env.NEXT_PUBLIC_META_APP_ID,
    client_secret: process.env.META_APP_SECRET,
    fb_exchange_token: shortLivedToken,
  });
  if (!ok) {
    throw new Error(data.error?.message || 'Failed to get long-lived token.');
  }
  return data;
}

/**
 * Returns every Instagram Professional account the login gave access to.
 * For Page-linked accounts it also returns the Facebook Page id and the Page
 * access token (made from the long-lived user token, so it does not expire).
 * The Page token is needed for Comment-to-DM and is added to the token pool.
 */
export async function fetchAllInstagramAccounts(accessToken) {
  const found = new Map();

  // 1. Page-linked Instagram Professional accounts (with Page tokens)
  try {
    const { ok, data } = await graphGet('me/accounts', {
      fields: 'id,name,access_token,instagram_business_account{id,username,profile_picture_url}',
      limit: 100,
      access_token: accessToken,
    });
    if (ok && Array.isArray(data.data)) {
      for (const page of data.data) {
        const ig = page.instagram_business_account;
        if (ig?.id && !found.has(String(ig.id))) {
          found.set(String(ig.id), {
            igUserId: String(ig.id),
            igUsername: ig.username || 'instagram_user',
            profilePictureUrl: ig.profile_picture_url || null,
            pageId: page.id ? String(page.id) : null,
            pageName: page.name || null,
            pageAccessToken: page.access_token || null,
          });
        }
      }
    }
  } catch {
    // Fall back to assigned accounts below
  }

  // 2. Facebook Login for Business: directly assigned Instagram accounts
  try {
    const { ok, data } = await graphGet('me/assigned_instagram_accounts', {
      fields: 'id,username,profile_picture_url',
      access_token: accessToken,
    });
    if (ok && Array.isArray(data.data)) {
      for (const ig of data.data) {
        if (ig?.id && !found.has(String(ig.id))) {
          found.set(String(ig.id), {
            igUserId: String(ig.id),
            igUsername: ig.username || 'instagram_user',
            profilePictureUrl: ig.profile_picture_url || null,
            pageId: null,
            pageName: null,
            pageAccessToken: null,
          });
        }
      }
    }
  } catch {
    // Ignore – handled below
  }

  const list = [...found.values()];
  if (!list.length) {
    throw new Error(
      'No Instagram Professional account found. Make sure your Instagram account is Creator or Business and selected during login.'
    );
  }
  return list;
}

/** Lets the app receive comment webhooks for this Page's Instagram account. Never throws. */
export async function subscribePageToWebhooks({ pageId, pageAccessToken }) {
  if (!pageId || !pageAccessToken) return { ok: false, error: 'No Facebook Page linked.' };
  const { ok, data } = await graphPost(`${pageId}/subscribed_apps`, {
    subscribed_fields: 'feed',
    access_token: pageAccessToken,
  });
  return ok ? { ok: true } : { ok: false, error: data?.error?.message || 'Webhook subscription failed.' };
}

export async function createReelContainer({
  igUserId,
  accessToken,
  videoUrl,
  caption,
  thumbOffsetMs,
}) {
  const { ok, res, data } = await graphPost(`${igUserId}/media`, {
    media_type: 'REELS',
    video_url: videoUrl,
    caption: caption || '',
    share_to_feed: 'true',
    thumb_offset:
      Number.isFinite(Number(thumbOffsetMs)) && Number(thumbOffsetMs) > 0
        ? Math.round(Number(thumbOffsetMs))
        : undefined,
    access_token: accessToken,
  });
  if (!ok || !data.id) {
    throw toGraphError(res, data, 'Failed to create Reel media container.');
  }
  return String(data.id);
}

export async function checkContainerStatus({ creationId, accessToken }) {
  const { ok, res, data } = await graphGet(creationId, {
    fields: 'status_code,status',
    access_token: accessToken,
  });
  if (!ok) {
    throw toGraphError(res, data, 'Failed to check container status.');
  }
  return data;
}

export async function publishReelContainer({ igUserId, accessToken, creationId }) {
  const { ok, res, data } = await graphPost(`${igUserId}/media_publish`, {
    creation_id: creationId,
    access_token: accessToken,
  });
  if (!ok || !data.id) {
    throw toGraphError(res, data, 'Failed to publish Reel.');
  }
  return String(data.id);
}

/** Posts a comment on a published reel (needs the instagram_manage_comments permission). */
export async function postComment({ mediaId, accessToken, message }) {
  const { ok, res, data } = await graphPost(`${mediaId}/comments`, {
    message: String(message || '').slice(0, 2200),
    access_token: accessToken,
  });
  if (!ok || !data.id) {
    throw toGraphError(res, data, 'Failed to post the first comment.');
  }
  return String(data.id);
}

/** Public reply under a viewer's comment. */
export async function replyToComment({ commentId, accessToken, message }) {
  const { ok, res, data } = await graphPost(`${commentId}/replies`, {
    message: String(message || '').slice(0, 2200),
    access_token: accessToken,
  });
  if (!ok || !data.id) {
    throw toGraphError(res, data, 'Failed to reply to the comment.');
  }
  return String(data.id);
}

/**
 * Sends a private reply (DM) to the person who wrote a comment.
 * Instagram allows one private reply per comment, within 7 days.
 * Needs the Page access token and instagram_manage_messages.
 */
export async function sendPrivateReply({ pageId, pageAccessToken, commentId, message }) {
  const { ok, res, data } = await graphPost(`${pageId || 'me'}/messages`, {
    recipient: { comment_id: String(commentId) },
    message: { text: String(message || '').slice(0, 1000) },
    access_token: pageAccessToken,
  });
  if (!ok) {
    throw toGraphError(res, data, 'Failed to send the DM.');
  }
  return data?.message_id ? String(data.message_id) : 'sent';
}

/** Latest comments on one reel (used when webhooks are not set up yet). */
export async function fetchMediaComments({ mediaId, accessToken, limit = 50 }) {
  const { ok, res, data } = await graphGet(`${mediaId}/comments`, {
    fields: 'id,text,username,timestamp,from{id,username}',
    limit,
    access_token: accessToken,
  });
  if (!ok) throw toGraphError(res, data, 'Failed to read comments.');
  return Array.isArray(data.data) ? data.data : [];
}

/** The account's latest reels / posts (for the Comment Automation reel picker). */
export async function fetchRecentMedia({ igUserId, accessToken, limit = 30 }) {
  const { ok, res, data } = await graphGet(`${igUserId}/media`, {
    fields: 'id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp,comments_count,like_count',
    limit,
    access_token: accessToken,
  });
  if (!ok) throw toGraphError(res, data, 'Failed to load your reels.');
  return Array.isArray(data.data) ? data.data : [];
}

/** Followers, total posts, username and picture. */
export async function fetchProfileStats({ igUserId, accessToken }) {
  const { ok, res, data } = await graphGet(igUserId, {
    fields: 'id,username,name,profile_picture_url,followers_count,follows_count,media_count',
    access_token: accessToken,
  });
  if (!ok) throw toGraphError(res, data, 'Failed to load profile stats.');
  return {
    id: String(data.id || igUserId),
    username: data.username || null,
    name: data.name || null,
    profilePictureUrl: data.profile_picture_url || null,
    followers: Number(data.followers_count || 0),
    follows: Number(data.follows_count || 0),
    mediaCount: Number(data.media_count || 0),
  };
}

function readMetricValues(list) {
  const out = {};
  for (const m of list || []) {
    if (!m?.name) continue;
    if (m.total_value && m.total_value.value !== undefined) {
      out[m.name] = Number(m.total_value.value || 0);
    } else if (Array.isArray(m.values)) {
      out[m.name] = m.values.reduce((s, v) => s + (typeof v.value === 'number' ? v.value : 0), 0);
    }
  }
  return out;
}

/**
 * Account insights for the last `days` days (max 30 on Instagram).
 * Metrics that the Graph version does not support are skipped one by one.
 */
export async function fetchAccountInsights({ igUserId, accessToken, days = 28 }) {
  const until = Math.floor(Date.now() / 1000);
  const since = until - Math.min(30, Math.max(1, days)) * 86400 + 60;
  const wanted = ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'shares', 'saves'];

  const base = { period: 'day', metric_type: 'total_value', since, until, access_token: accessToken };
  const all = await graphGet(`${igUserId}/insights`, { ...base, metric: wanted.join(',') });
  if (all.ok && Array.isArray(all.data.data)) return readMetricValues(all.data.data);

  if (all.data?.error && (isRateLimitError(toGraphError(all.res, all.data, '')) || isInvalidTokenError(toGraphError(all.res, all.data, '')))) {
    throw toGraphError(all.res, all.data, 'Insights not available.');
  }

  const result = {};
  for (const metric of wanted) {
    const one = await graphGet(`${igUserId}/insights`, { ...base, metric });
    if (one.ok && Array.isArray(one.data.data)) Object.assign(result, readMetricValues(one.data.data));
  }
  return result;
}

export async function fetchMediaDetails({ mediaId, accessToken }) {
  const { ok, data } = await graphGet(mediaId, {
    fields: 'permalink,thumbnail_url,like_count,comments_count',
    access_token: accessToken,
  });
  if (!ok) return null;
  return data;
}

async function fetchInsights(mediaId, accessToken, metrics) {
  const { ok, data } = await graphGet(`${mediaId}/insights`, {
    metric: metrics,
    access_token: accessToken,
  });
  if (!ok || !Array.isArray(data.data)) return null;
  const result = {};
  for (const m of data.data) {
    const value = m?.values?.[0]?.value ?? m?.total_value?.value;
    if (value != null) result[m.name] = Number(value);
  }
  return result;
}

export async function fetchMediaStats({ mediaId, accessToken }) {
  const stats = {
    views: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0,
    reach: 0,
    permalink: null,
    thumbnailUrl: null,
  };

  const details = await fetchMediaDetails({ mediaId, accessToken });
  if (details) {
    stats.likes = Number(details.like_count || 0);
    stats.comments = Number(details.comments_count || 0);
    stats.permalink = details.permalink || null;
    stats.thumbnailUrl = details.thumbnail_url || null;
  }

  // Newer Graph versions use "views"; older ones use "plays". Try the richest set first.
  const insights =
    (await fetchInsights(mediaId, accessToken, 'views,reach,saved,shares')) ||
    (await fetchInsights(mediaId, accessToken, 'views')) ||
    (await fetchInsights(mediaId, accessToken, 'plays,reach,saved,shares')) ||
    {};

  stats.views = Number(insights.views ?? insights.plays ?? 0);
  stats.reach = Number(insights.reach || 0);
  stats.saves = Number(insights.saved || 0);
  stats.shares = Number(insights.shares || 0);

  return stats;
}
