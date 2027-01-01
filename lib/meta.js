const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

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

export function buildOAuthUrl(redirectUri, state = 'reelmaster') {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  if (!appId) {
    throw new Error('Missing NEXT_PUBLIC_META_APP_ID environment variable.');
  }

  const scopes = [
    'public_profile',
    'pages_show_list',
    'pages_read_engagement',
    'instagram_basic',
    'instagram_content_publish',
    'instagram_manage_insights',
  ].join(',');

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    scope: scopes,
    response_type: 'code',
    state,
  });

  if (process.env.META_CONFIG_ID) {
    params.set('config_id', process.env.META_CONFIG_ID);
  }

  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

export async function exchangeCodeForToken(code, redirectUri) {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!appId || !appSecret) {
    throw new Error('Missing Meta App ID or App Secret in environment variables.');
  }

  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });

  const res = await fetch(`${GRAPH_BASE}/oauth/access_token?${params.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || 'Failed to exchange OAuth code for token.');
  }

  return data;
}

export async function exchangeForLongLivedToken(shortLivedToken) {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  const params = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortLivedToken,
  });

  const res = await fetch(`${GRAPH_BASE}/oauth/access_token?${params.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || 'Failed to get long-lived token.');
  }

  return data;
}

export async function fetchConnectedInstagramAccount(accessToken) {
  const url = `${GRAPH_BASE}/me/accounts?fields=id,name,instagram_business_account{id,username,profile_picture_url}&access_token=${encodeURIComponent(
    accessToken
  )}`;

  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || 'Failed to fetch connected Facebook pages.');
  }

  const pageWithIg = (data.data || []).find((p) => p.instagram_business_account?.id);
  if (!pageWithIg) {
    throw new Error(
      'No Instagram Professional account found linked to your Facebook Page.'
    );
  }

  return {
    igUserId: pageWithIg.instagram_business_account.id,
    igUsername: pageWithIg.instagram_business_account.username || 'instagram_user',
    pageId: pageWithIg.id,
  };
}

export async function createReelContainer({ igUserId, accessToken, videoUrl, caption }) {
  const params = new URLSearchParams({
    media_type: 'REELS',
    video_url: videoUrl,
    caption: caption || '',
    share_to_feed: 'true',
    access_token: accessToken,
  });

  const res = await fetch(`${GRAPH_BASE}/${igUserId}/media?${params.toString()}`, {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok || data.error || !data.id) {
    throw new Error(data.error?.message || 'Failed to create Reel media container.');
  }

  return data.id;
}

export async function checkContainerStatus({ creationId, accessToken }) {
  const url = `${GRAPH_BASE}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
    accessToken
  )}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || 'Failed to check container status.');
  }
  return data;
}

export async function publishReelContainer({ igUserId, accessToken, creationId }) {
  const params = new URLSearchParams({
    creation_id: creationId,
    access_token: accessToken,
  });

  const res = await fetch(`${GRAPH_BASE}/${igUserId}/media_publish?${params.toString()}`, {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok || data.error || !data.id) {
    throw new Error(data.error?.message || 'Failed to publish Reel.');
  }
  return data.id;
}

export async function fetchMediaPermalink({ mediaId, accessToken }) {
  const url = `${GRAPH_BASE}/${mediaId}?fields=permalink,shortcode&access_token=${encodeURIComponent(
    accessToken
  )}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data.error) {
    return null;
  }
  return data.permalink || null;
}

export async function fetchMediaStats({ mediaId, accessToken }) {
  let likes = 0;
  let comments = 0;
  let views = 0;

  try {
    const basicRes = await fetch(
      `${GRAPH_BASE}/${mediaId}?fields=like_count,comments_count,permalink&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const basicData = await basicRes.json();
    if (basicRes.ok && !basicData.error) {
      likes = Number(basicData.like_count || 0);
      comments = Number(basicData.comments_count || 0);
    }
  } catch {
    // Keep defaults
  }

  try {
    const insightsRes = await fetch(
      `${GRAPH_BASE}/${mediaId}/insights?metric=views,plays&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const insightsData = await insightsRes.json();
    if (insightsRes.ok && Array.isArray(insightsData.data)) {
      const viewsMetric =
        insightsData.data.find((m) => m.name === 'views') ||
        insightsData.data.find((m) => m.name === 'plays');
      if (viewsMetric?.values?.[0]?.value != null) {
        views = Number(viewsMetric.values[0].value);
      }
    }
  } catch {
    // Views insight may be unavailable for very new reels
  }

  return { views, likes, comments };
}
