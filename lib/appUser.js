import { headers } from 'next/headers';

const LINKS_TABLE = 'user_instagram_accounts';

function friendlyDbError(error) {
  const msg = String(error?.message || error || 'Database error');
  if (/user_instagram_accounts/i.test(msg) && /(does not exist|not find|schema cache)/i.test(msg)) {
    return 'Database setup pending: run supabase/users.sql in the Supabase SQL Editor.';
  }
  return msg;
}

/** Reads the website login token (Authorization: Bearer ...) and returns the Supabase user, or null. */
export async function getAppUser(supabase) {
  const authHeader = headers().get('authorization') || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

/** Instagram account IDs saved for this website user (oldest first). */
export async function getLinkedIds(supabase, userId) {
  const { data, error } = await supabase
    .from(LINKS_TABLE)
    .select('ig_user_id, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(friendlyDbError(error));
  return [...new Set((data || []).map((r) => String(r.ig_user_id)))];
}

/** Saves Instagram accounts to this website user (only accounts that really exist). */
export async function linkAccounts(supabase, userId, igUserIds) {
  const ids = [...new Set((igUserIds || []).map(String).filter(Boolean))];
  if (!ids.length) return [];
  const { data: existing, error: exErr } = await supabase
    .from('instagram_accounts')
    .select('ig_user_id')
    .in('ig_user_id', ids);
  if (exErr) throw new Error(exErr.message);
  const valid = (existing || []).map((r) => String(r.ig_user_id));
  if (!valid.length) return [];
  const { error } = await supabase
    .from(LINKS_TABLE)
    .upsert(
      valid.map((ig) => ({ user_id: userId, ig_user_id: ig })),
      { onConflict: 'user_id,ig_user_id', ignoreDuplicates: true }
    );
  if (error) throw new Error(friendlyDbError(error));
  return valid;
}

/** Removes Instagram accounts from this website user. */
export async function unlinkAccounts(supabase, userId, igUserIds) {
  const ids = [...new Set((igUserIds || []).map(String).filter(Boolean))];
  if (!ids.length) return;
  const { error } = await supabase
    .from(LINKS_TABLE)
    .delete()
    .eq('user_id', userId)
    .in('ig_user_id', ids);
  if (error) throw new Error(friendlyDbError(error));
}
