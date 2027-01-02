const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const DEFAULT_CONFIG_ID = '1681509897089013';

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
  const res = await fetch(url.toString(), { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && !data.error, data };
}

async function graphPost(path, params = {}) {
  const body = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
  });
  const res = await fetch(`${GRAPH_BASE}/${path.replace(/^\//, '')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && !data.error, data };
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

/** Returns every Instagram Professional account the login gave access to. */
export async function fetchAllInstagramAccounts(accessToken) {
  const found = new Map();

  // 1. Facebook Login for Business: directly assigned Instagram accounts
  try {
    const { ok, data } = await graphGet('me/assigned_instagram_accounts', {
      fields: 'id,username,profile_picture_url',
      access_token: accessToken,
    });
    if (ok && Array.isArray(data.data)) {
      for (const ig of data.data) {
        if (ig?.id) {
          found.set(String(ig.id), {
            igUserId: String(ig.id),
            igUsername: ig.username || 'instagram_user',
            profilePictureUrl: ig.profile_picture_url || null,
          });
        }
      }
    }
  } catch {
    // Fall back to Page-linked lookup below
  }

  // 2. Page-linked Instagram Professional accounts
  try {
    const { ok, data } = await graphGet('me/accounts', {
      fields: 'id,name,instagram_business_account{id,username,profile_picture_url}',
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

export async function createReelContainer({
  igUserId,
  accessToken,
  videoUrl,
  caption,
  thumbOffsetMs,
}) {
  const { ok, data } = await graphPost(`${igUserId}/media`, {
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
    throw new Error(data.error?.message || 'Failed to create Reel media container.');
  }
  return String(data.id);
}

export async function checkContainerStatus({ creationId, accessToken }) {
  const { ok, data } = await graphGet(creationId, {
    fields: 'status_code,status',
    access_token: accessToken,
  });
  if (!ok) {
    throw new Error(data.error?.message || 'Failed to check container status.');
  }
  return data;
}

export async function publishReelContainer({ igUserId, accessToken, creationId }) {
  const { ok, data } = await graphPost(`${igUserId}/media_publish`, {
    creation_id: creationId,
    access_token: accessToken,
  });
  if (!ok || !data.id) {
    throw new Error(data.error?.message || 'Failed to publish Reel.');
  }
  return String(data.id);
}

/** Posts a comment on a published reel (needs the instagram_manage_comments permission). */
export async function postComment({ mediaId, accessToken, message }) {
  const { ok, data } = await graphPost(`${mediaId}/comments`, {
    message: String(message || '').slice(0, 2200),
    access_token: accessToken,
  });
  if (!ok || !data.id) {
    throw new Error(data.error?.message || 'Failed to post the first comment.');
  }
  return String(data.id);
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
