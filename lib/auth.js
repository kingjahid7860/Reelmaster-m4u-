import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAppUser, getLinkedIds } from '@/lib/appUser';

/**
 * Returns { user, session, account, supabase } for the logged-in website user
 * and their active Instagram account, or { errorResponse } when not allowed.
 */
export async function requireAccount() {
  let supabase;
  let session;
  try {
    supabase = getSupabaseAdmin();
    session = getSession();
  } catch (err) {
    return { errorResponse: NextResponse.json({ error: err.message }, { status: 500 }) };
  }

  const user = await getAppUser(supabase);
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Please login first.', loginRequired: true },
        { status: 401 }
      ),
    };
  }

  let ids;
  try {
    ids = await getLinkedIds(supabase, user.id);
  } catch (err) {
    return { errorResponse: NextResponse.json({ error: err.message }, { status: 500 }) };
  }

  if (!ids.length) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Please connect your Instagram account first.' },
        { status: 401 }
      ),
    };
  }

  const active = session && ids.includes(String(session.active)) ? String(session.active) : ids[0];

  const { data: account, error } = await supabase
    .from('instagram_accounts')
    .select('*')
    .eq('ig_user_id', active)
    .maybeSingle();

  if (error) {
    return { errorResponse: NextResponse.json({ error: error.message }, { status: 500 }) };
  }
  if (!account) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Instagram account not found. Please connect again.' },
        { status: 401 }
      ),
    };
  }

  return { user, session: { accounts: ids, active }, account, supabase };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
