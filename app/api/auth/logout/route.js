import { NextResponse } from 'next/server';
import { getSession, setSessionCookie, clearSessionCookie } from '@/lib/session';
import { readJson } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Body: { all: true } = disconnect every account, otherwise only the active one
export async function POST(request) {
  const body = await readJson(request);
  let session = null;
  try {
    session = getSession();
  } catch {
    session = null;
  }

  if (!session || body.all) {
    return clearSessionCookie(NextResponse.json({ ok: true, remaining: 0 }));
  }

  const accounts = session.accounts.filter((id) => id !== session.active);
  if (!accounts.length) {
    return clearSessionCookie(NextResponse.json({ ok: true, remaining: 0 }));
  }

  const response = NextResponse.json({ ok: true, remaining: accounts.length });
  return setSessionCookie(response, { accounts, active: accounts[0] });
}
