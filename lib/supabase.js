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
 * Deletes reel video files (in batches of 100). When a second storage project
 * is used, the same paths are also removed from the main project, so videos
 * uploaded before the switch are cleaned up too.
 * Returns { removed, failed } – failed = true when storage gave an error.
 */
export async function removeReelFiles(paths) {
  const list = [...new Set((paths || []).filter(Boolean).map(String))];
  let removed = 0;
  let failed = false;
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    try {
      const { data, error } = await reelsBucket().remove(chunk);
      if (error) failed = true;
      else removed += (data || []).length;
    } catch {
      failed = true;
    }
    if (usingSeparateStorage()) {
      try {
        await getSupabaseAdmin().storage.from('reels').remove(chunk);
      } catch {
        // ignore – old bucket may not have this file
      }
    }
  }
  return { removed, failed };
}

/** Lists one folder of a bucket (all pages). */
async function listFolder(bucket, prefix) {
  const out = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await bucket.list(prefix, {
      limit: 1000,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw new Error(error.message);
    const rows = data || [];
    out.push(...rows);
    if (rows.length < 1000) break;
    offset += 1000;
  }
  return out;
}

/**
 * Every file in a reels bucket: [{ path, size, createdAt }].
 * Videos are saved as "<instagram id>/<file>", so it reads the root and each folder.
 */
export async function listBucketFiles(bucket) {
  const files = [];
  const root = await listFolder(bucket, '');
  for (const item of root) {
    const isFolder = !item.id || !item.metadata;
    if (isFolder) {
      const inner = await listFolder(bucket, item.name);
      for (const f of inner) {
        if (f.id && f.metadata) {
          files.push({ path: `${item.name}/${f.name}`, size: Number(f.metadata.size || 0), createdAt: f.created_at });
        }
      }
    } else {
      files.push({ path: item.name, size: Number(item.metadata?.size || 0), createdAt: item.created_at });
    }
  }
  return files;
}

/** The storage places that can hold reel videos (new storage project + old main bucket). */
export function reelStorageTargets() {
  const targets = [{ key: 'storage', label: usingSeparateStorage() ? 'Video storage project' : 'Main project', bucket: reelsBucket() }];
  if (usingSeparateStorage()) {
    targets.push({ key: 'main', label: 'Main project (old videos)', bucket: getSupabaseAdmin().storage.from('reels') });
  }
  return targets;
}

/** Deletes a list of paths from one bucket, in batches. Returns how many were removed. */
export async function removeFromBucket(bucket, paths) {
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await bucket.remove(paths.slice(i, i + 100));
    if (error) throw new Error(error.message);
    removed += (data || []).length;
  }
  return removed;
}
