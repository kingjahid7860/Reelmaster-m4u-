import { NextResponse } from 'next/server';
import { buildOAuthUrl, getRedirectUri } from '@/lib/meta';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const state = crypto.randomUUID();
    const redirectUri = getRedirectUri(req);
    const oauthUrl = buildOAuthUrl(redirectUri, state);

    const response = NextResponse.redirect(oauthUrl);
    response.cookies.set('ig_oauth_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 600,
    });

    return response;
  } catch (err) {
    const url = new URL('/?error=' + encodeURIComponent(err.message), req.url);
    return NextResponse.redirect(url);
  }
}
