import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase';

/**
 * Returns { session, account, supabase } for the active Instagram account,
 * or { errorResponse } when the visitor is not connected.
 */
export async function requireAccount() {
  let session;
  try {
    session = getSession();
  } catch (err) {
    return { errorResponse: NextResponse.json({ error: err.message }, { status: 500 }) };
  }

  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Please connect your Instagram account first.' },
        { status: 401 }
      ),
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: account, error } = await supabase
    .from('instagram_accounts')
    .select('*')
    .eq('ig_user_id', session.active)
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

  return { session, account, supabase };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
