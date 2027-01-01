import { NextResponse } from 'next/server';
import { getSession, setSessionCookie, clearSessionCookie } from '@/lib/session';
import { readJson } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAppUser, getLinkedIds, unlinkAccounts } from '@/lib/appUser';

export const dynamic = 'force-dynamic';

// Body: { signout: true } = website logout (accounts stay saved to the user)
//       { all: true }     = disconnect every Instagram account
//       {}                = disconnect only the active Instagram account
export async function POST(request) {
  const body = await readJson(request);

  if (body.signout) {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete('rm_ig_pending');
    return clearSessionCookie(res);
  }

  let session = null;
  try {
    session = getSession();
  } catch {
    session = null;
  }

  try {
    const supabase = getSupabaseAdmin();
    const user = await getAppUser(supabase);
    if (!user) {
      return clearSessionCookie(NextResponse.json({ ok: true, remaining: 0 }));
    }

    const ids = await getLinkedIds(supabase, user.id);
    const active = session && ids.includes(String(session.active)) ? String(session.active) : ids[0];
    const removeIds = body.all ? ids : active ? [active] : [];
    await unlinkAccounts(supabase, user.id, removeIds);

    const remaining = ids.filter((id) => !removeIds.includes(id));
    if (!remaining.length) {
      return clearSessionCookie(NextResponse.json({ ok: true, remaining: 0 }));
    }
    const response = NextResponse.json({ ok: true, remaining: remaining.length });
    return setSessionCookie(response, { accounts: remaining, active: remaining[0] });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
