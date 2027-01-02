import { createClient } from '@supabase/supabase-js';

export function getSupabasePublic() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error('Missing Supabase public environment variables.');
  }

  return createClient(url, anonKey);
}

export function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error('Missing Supabase service role environment variables.');
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// ---------------------------------------------------------------------
// Video storage (can be a SECOND Supabase project)
// If STORAGE_SUPABASE_URL + STORAGE_SUPABASE_SERVICE_ROLE_KEY are set on
// Vercel, reel videos are uploaded to that project. Login, users, admin and
// the database always stay on the main project above.
// If they are not set, videos stay on the main project (old behaviour).
// ---------------------------------------------------------------------
export const REELS_BUCKET = process.env.STORAGE_BUCKET || 'reels';

export function usingSeparateStorage() {
  return Boolean(process.env.STORAGE_SUPABASE_URL && process.env.STORAGE_SUPABASE_SERVICE_ROLE_KEY);
}

export function getStorageAdmin() {
  if (!usingSeparateStorage()) return getSupabaseAdmin();
  return createClient(process.env.STORAGE_SUPABASE_URL, process.env.STORAGE_SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/** The storage bucket where reel videos live. */
export function reelsBucket() {
  return getStorageAdmin().storage.from(REELS_BUCKET);
}

/**
 * Deletes reel video files. When a second storage project is used, the same
 * paths are also removed from the main project, so videos uploaded before the
 * switch are cleaned up too.
 */
export async function removeReelFiles(paths) {
  const list = (paths || []).filter(Boolean);
  if (!list.length) return;
  try {
    await reelsBucket().remove(list);
  } catch {
    // ignore – file may already be gone
  }
  if (usingSeparateStorage()) {
    try {
      await getSupabaseAdmin().storage.from('reels').remove(list);
    } catch {
      // ignore – old bucket may not have this file
    }
  }
}
