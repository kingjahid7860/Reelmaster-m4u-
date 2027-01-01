'use client';

import { createClient } from '@supabase/supabase-js';

// One shared Supabase client for the website login (email/password + Google).
// It uses its own storage key so the admin panel login stays separate.
let client = null;

export function getBrowserSupabase() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Missing Supabase public environment variables.');
  }
  client = createClient(url, anonKey, {
    auth: {
      storageKey: 'rm-user-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'implicit',
    },
  });
  return client;
}

/** Current login token, or null when nobody is logged in. */
export async function getAccessToken() {
  try {
    const { data } = await getBrowserSupabase().auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}
