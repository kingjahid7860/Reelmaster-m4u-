import { NextResponse } from 'next/server';
import { verifyAdminLogin, setAdminCookie, readBody, logAdmin } from '@/lib/adminAuth';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// Body: { email, password }  or header Authorization: Bearer <google token>
export async function POST(request) {
  try {
    const body = await readBody(request);
    const auth = request.headers.get('authorization') || '';
    const googleToken = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
    const email = await verifyAdminLogin({ email: body.email, password: body.password, googleToken });
    try {
      await logAdmin(getSupabaseAdmin(), email, 'login', null, { method: googleToken ? 'google' : 'password' });
    } catch {}
    return setAdminCookie(NextResponse.json({ success: true, email }), email);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
