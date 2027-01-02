import { fetchProfileStats, fetchAccountInsights } from '@/lib/meta';
import { withToken } from '@/lib/tokenPool';

// Live Instagram dashboard: profile stats + account insights.
// Results are cached on the instagram_accounts row for a few minutes so the
// Graph API is not called on every page open.

const CACHE_MS = 10 * 60 * 1000;

function nowIso() {
  return new Date().toISOString();
}

/** +1 on the saved post count as soon as a reel is published. */
export async function bumpMediaCount(supabase, igUserId) {
  try {
    const { error } = await supabase.rpc('increment_media_count', { p_ig_user_id: String(igUserId) });
    if (!error) return;
  } catch {
    // function missing → fallback below
  }
  try {
    const { data } = await supabase
      .from('instagram_accounts')
      .select('media_count')
      .eq('ig_user_id', String(igUserId))
      .maybeSingle();
    if (data && data.media_count !== null && data.media_count !== undefined) {
      await supabase
        .from('instagram_accounts')
        .update({ media_count: Number(data.media_count || 0) + 1 })
        .eq('ig_user_id', String(igUserId));
    }
  } catch {
    // columns missing → ignore
  }
}

/**
 * Returns the live dashboard for one account.
 * includeInsights = premium feature (reach / views / interactions for 28 days).
 */
export async function getLiveDashboard(supabase, account, { force = false, includeInsights = false } = {}) {
  const syncedAt = account.insights_synced_at ? new Date(account.insights_synced_at).getTime() : 0;
  const cached = account.insights && typeof account.insights === 'object' ? account.insights : null;
  const fresh = Date.now() - syncedAt < CACHE_MS;
  const hasProfile = account.followers_count !== null && account.followers_count !== undefined;

  const build = (extra = {}) => ({
    profile: {
      username: account.ig_username,
      picture: account.profile_picture_url || null,
      followers: Number(account.followers_count || 0),
      mediaCount: Number(account.media_count || 0),
    },
    insights: includeInsights ? cached?.account || null : null,
    insightsLocked: !includeInsights,
    syncedAt: account.insights_synced_at || null,
    ...extra,
  });

  if (!force && fresh && hasProfile && (!includeInsights || cached?.account)) {
    return build({ cached: true });
  }

  let profile = null;
  let accountInsights = cached?.account || null;
  let error = null;

  try {
    profile = await withToken(supabase, account.ig_user_id, (token) =>
      fetchProfileStats({ igUserId: account.ig_user_id, accessToken: token })
    );
  } catch (err) {
    error = err.message;
  }

  if (includeInsights) {
    try {
      accountInsights = await withToken(supabase, account.ig_user_id, (token) =>
        fetchAccountInsights({ igUserId: account.ig_user_id, accessToken: token, days: 28 })
      );
    } catch (err) {
      error = error || err.message;
    }
  }

  if (!profile && !accountInsights) {
    return build({ stale: true, error });
  }

  const patch = { insights_synced_at: nowIso() };
  if (profile) {
    patch.followers_count = profile.followers;
    patch.media_count = profile.mediaCount;
    if (profile.profilePictureUrl) patch.profile_picture_url = profile.profilePictureUrl;
    if (profile.username) patch.ig_username = profile.username;
  }
  if (accountInsights) patch.insights = { account: accountInsights, days: 28 };

  try {
    await supabase.from('instagram_accounts').update(patch).eq('ig_user_id', account.ig_user_id);
  } catch {
    // columns missing (upgrade-v2.sql not run) → still show live values
  }

  return {
    profile: {
      username: profile?.username || account.ig_username,
      picture: profile?.profilePictureUrl || account.profile_picture_url || null,
      followers: profile ? profile.followers : Number(account.followers_count || 0),
      mediaCount: profile ? profile.mediaCount : Number(account.media_count || 0),
    },
    insights: includeInsights ? accountInsights : null,
    insightsLocked: !includeInsights,
    syncedAt: patch.insights_synced_at,
    error: error || null,
  };
}
