import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getPlanInfo, MAX_UPLOAD_MB } from '@/lib/plan';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = getSession();
    if (!session) {
      return NextResponse.json({ connected: false, account: null, accounts: [] });
    }

    const supabase = getSupabaseAdmin();
    const { data: rows, error } = await supabase
      .from('instagram_accounts')
      .select('id, ig_user_id, ig_username, profile_picture_url, token_expires_at, premium_until, updated_at')
      .in('ig_user_id', session.accounts);

    if (error) {
      return NextResponse.json(
        { connected: false, account: null, accounts: [], error: error.message },
        { status: 500 }
      );
    }

    const accounts = rows || [];
    const account = accounts.find((a) => String(a.ig_user_id) === session.active) || null;
    if (!account) {
      return NextResponse.json({ connected: false, account: null, accounts: [] });
    }

    const plan = await getPlanInfo(supabase, account);
    const expiresAt = account.token_expires_at ? new Date(account.token_expires_at).getTime() : null;
    const tokenExpiringSoon = expiresAt ? expiresAt - Date.now() < 7 * 24 * 60 * 60 * 1000 : false;

    return NextResponse.json({
      connected: true,
      account: {
        ig_user_id: account.ig_user_id,
        ig_username: account.ig_username,
        profile_picture_url: account.profile_picture_url,
        token_expires_at: account.token_expires_at,
      },
      accounts: accounts.map((a) => ({
        ig_user_id: a.ig_user_id,
        ig_username: a.ig_username,
        profile_picture_url: a.profile_picture_url,
      })),
      plan,
      tokenExpiringSoon,
      maxUploadMB: MAX_UPLOAD_MB,
    });
  } catch (err) {
    return NextResponse.json(
      { connected: false, account: null, accounts: [], error: err.message },
      { status: 500 }
    );
  }
}
