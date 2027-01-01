import { NextResponse } from 'next/server';
import { setSessionCookie } from '@/lib/session';
import { readJson } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAppUser, getLinkedIds } from '@/lib/appUser';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const supabase = getSupabaseAdmin();
    const user = await getAppUser(supabase);
    if (!user) {
      return NextResponse.json({ error: 'Please login first.', loginRequired: true }, { status: 401 });
    }
    const ids = await getLinkedIds(supabase, user.id);
    const { igUserId } = await readJson(request);
    if (!igUserId || !ids.includes(String(igUserId))) {
      return NextResponse.json({ error: 'This account is not connected here.' }, { status: 400 });
    }
    const response = NextResponse.json({ ok: true });
    return setSessionCookie(response, { accounts: ids, active: String(igUserId) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
