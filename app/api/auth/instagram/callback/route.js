import { NextResponse } from 'next/server';
import {
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  fetchConnectedInstagramAccount,
  getRedirectUri,
} from '@/lib/meta';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const errorReason = searchParams.get('error_message') || searchParams.get('error');

  if (errorReason || !code) {
    const redirectUrl = new URL(
      '/?error=' + encodeURIComponent(errorReason || 'Instagram login was cancelled.'),
      req.url
    );
    return NextResponse.redirect(redirectUrl);
  }

  try {
    const redirectUri = getRedirectUri(req);
    const shortTokenData = await exchangeCodeForToken(code, redirectUri);

    let accessToken = shortTokenData.access_token;
    let expiresIn = shortTokenData.expires_in || 3600;

    try {
      const longTokenData = await exchangeForLongLivedToken(accessToken);
      if (longTokenData.access_token) {
        accessToken = longTokenData.access_token;
        expiresIn = longTokenData.expires_in || 5184000;
      }
    } catch {
      // Fall back to short-lived token if long-lived exchange fails
    }

    const { igUserId, igUsername } = await fetchConnectedInstagramAccount(accessToken);
    const tokenExpiresAt = new Date(Date.now() + Number(expiresIn) * 1000).toISOString();

    const supabase = getSupabaseAdmin();
    const { error: dbError } = await supabase.from('instagram_accounts').upsert(
      {
        user_id: igUserId,
        ig_user_id: igUserId,
        ig_username: igUsername,
        access_token: accessToken,
        token_expires_at: tokenExpiresAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'ig_user_id' }
    );

    if (dbError) {
      throw new Error(dbError.message);
    }

    const response = NextResponse.redirect(new URL('/?connected=1', req.url));
    response.cookies.delete('ig_oauth_state');
    response.cookies.set('rm_ig_user_id', igUserId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });

    return response;
  } catch (err) {
    const redirectUrl = new URL('/?error=' + encodeURIComponent(err.message), req.url);
    return NextResponse.redirect(redirectUrl);
  }
}
