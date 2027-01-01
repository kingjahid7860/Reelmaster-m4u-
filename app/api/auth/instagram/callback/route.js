import { NextResponse } from 'next/server';
import {
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  fetchAllInstagramAccounts,
  getRedirectUri,
} from '@/lib/meta';
import { getSupabaseAdmin } from '@/lib/supabase';
import { decodeSession, encodeSession, setSessionCookie, SESSION_COOKIE } from '@/lib/session';

export const dynamic = 'force-dynamic';

function redirectWithError(req, message) {
  const response = NextResponse.redirect(
    new URL('/?error=' + encodeURIComponent(message), req.url)
  );
  response.cookies.delete('ig_oauth_state');
  return response;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const errorReason =
    searchParams.get('error_message') ||
    searchParams.get('error_description') ||
    searchParams.get('error');

  if (errorReason || !code) {
    return redirectWithError(req, errorReason || 'Instagram login was cancelled.');
  }

  const savedState = req.cookies.get('ig_oauth_state')?.value;
  if (!savedState || savedState !== state) {
    return redirectWithError(req, 'Login session expired. Please tap Connect Instagram again.');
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

    const igAccounts = await fetchAllInstagramAccounts(accessToken);
    const tokenExpiresAt = new Date(Date.now() + Number(expiresIn) * 1000).toISOString();
    const now = new Date().toISOString();

    const supabase = getSupabaseAdmin();
    const { error: dbError } = await supabase.from('instagram_accounts').upsert(
      igAccounts.map((ig) => ({
        user_id: ig.igUserId,
        ig_user_id: ig.igUserId,
        ig_username: ig.igUsername,
        profile_picture_url: ig.profilePictureUrl,
        access_token: accessToken,
        token_expires_at: tokenExpiresAt,
        updated_at: now,
      })),
      { onConflict: 'ig_user_id' }
    );

    if (dbError) {
      throw new Error(dbError.message);
    }

    // Merge with accounts already connected in this browser (multi-account)
    const existing = decodeSession(req.cookies.get(SESSION_COOKIE)?.value);
    const newIds = igAccounts.map((a) => a.igUserId);
    const accounts = [...new Set([...(existing?.accounts || []), ...newIds])].slice(0, 20);

    const response = NextResponse.redirect(new URL('/?connected=1', req.url));
    response.cookies.delete('ig_oauth_state');
    setSessionCookie(response, { accounts, active: newIds[0] });
    // Saved to the logged-in website user on the next /api/me call
    response.cookies.set('rm_ig_pending', encodeSession({ accounts: newIds, active: newIds[0] }), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 30,
    });

    return response;
  } catch (err) {
    return redirectWithError(req, err.message);
  }
}
