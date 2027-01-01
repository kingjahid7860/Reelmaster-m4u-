import { NextResponse } from 'next/server';
import { getSession, setSessionCookie } from '@/lib/session';
import { readJson } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const session = getSession();
    if (!session) {
      return NextResponse.json({ error: 'Not connected' }, { status: 401 });
    }
    const { igUserId } = await readJson(request);
    if (!igUserId || !session.accounts.includes(String(igUserId))) {
      return NextResponse.json({ error: 'This account is not connected here.' }, { status: 400 });
    }
    const response = NextResponse.json({ ok: true });
    return setSessionCookie(response, { accounts: session.accounts, active: String(igUserId) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
