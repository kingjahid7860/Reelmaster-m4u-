import { NextResponse } from 'next/server';
import { decodeSession, getSession, setSessionCookie, clearSessionCookie } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getPlanInfo } from '@/lib/plan';
import { getSettings, getBlock } from '@/lib/settings';
import { getAppUser, getLinkedIds, linkAccounts } from '@/lib/appUser';

export const dynamic = 'force-dynamic';

const PENDING_COOKIE = 'rm_ig_pending';

export async function GET(request) {
  try {
    const supabase = getSupabaseAdmin();
    const user = await getAppUser(supabase);
    if (!user) {
      return NextResponse.json(
        { connected: false, account: null, accounts: [], loginRequired: true, error: 'Please login first.' },
        { status: 401 }
      );
    }

    const appUser = {
      id: user.id,
      email: user.email || '',
      name: user.user_metadata?.full_name || user.user_metadata?.name || '',
    };

    // Admin panel: maintenance mode and blocked users
    const settings = await getSettings(supabase);
    if (settings.maintenance_mode) {
      return NextResponse.json(
        { connected: false, account: null, accounts: [], user: appUser, error: settings.maintenance_message, code: 'MAINTENANCE' },
        { status: 503 }
      );
    }
    const block = await getBlock(supabase, user.id);
    if (block) {
      return NextResponse.json(
        {
          connected: false,
          account: null,
          accounts: [],
          user: appUser,
          error: 'Your account has been blocked by the admin.' + (block.reason ? ` Reason: ${block.reason}` : ''),
          code: 'BLOCKED',
        },
        { status: 403 }
      );
    }

    const session = getSession();
    let ids = await getLinkedIds(supabase, user.id);

    // Instagram accounts connected just now in this browser -> save them to this user
    const pending = decodeSession(request.cookies.get(PENDING_COOKIE)?.value);
    const toLink = [...(pending?.accounts || [])];
    // First login after the update: keep the accounts this browser already had
    if (!ids.length && session?.accounts?.length) toLink.push(...session.accounts);

    const newIds = toLink.filter((id) => !ids.includes(String(id)));
    if (newIds.length) {
      const linked = await linkAccounts(supabase, user.id, newIds);
      ids = [...ids, ...linked.filter((id) => !ids.includes(id))];
    }

    if (!ids.length) {
      const res = NextResponse.json({ connected: false, account: null, accounts: [], user: appUser });
      res.cookies.delete(PENDING_COOKIE);
      return clearSessionCookie(res);
    }

    const { data: rows, error } = await supabase
      .from('instagram_accounts')
      .select('*')
      .in('ig_user_id', ids);

    if (error) {
      return NextResponse.json(
        { connected: false, account: null, accounts: [], user: appUser, error: error.message },
        { status: 500 }
      );
    }

    const accounts = (rows || []).sort(
      (a, b) => ids.indexOf(String(a.ig_user_id)) - ids.indexOf(String(b.ig_user_id))
    );
    if (!accounts.length) {
      return NextResponse.json({ connected: false, account: null, accounts: [], user: appUser });
    }

    const wanted = pending?.active || session?.active;
    const account =
      accounts.find((a) => String(a.ig_user_id) === String(wanted)) || accounts[0];

    const plan = await getPlanInfo(supabase, account);
    const expiresAt = account.token_expires_at ? new Date(account.token_expires_at).getTime() : null;
    const tokenExpiringSoon = expiresAt ? expiresAt - Date.now() < 7 * 24 * 60 * 60 * 1000 : false;

    const response = NextResponse.json({
      connected: true,
      user: appUser,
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
      maxUploadMB: settings.max_upload_mb,
      announcement:
        settings.announcement_enabled && settings.announcement_text
          ? { text: settings.announcement_text, tone: settings.announcement_tone }
          : null,
    });

    response.cookies.delete(PENDING_COOKIE);
    return setSessionCookie(response, {
      accounts: accounts.map((a) => String(a.ig_user_id)),
      active: String(account.ig_user_id),
    });
  } catch (err) {
    return NextResponse.json(
      { connected: false, account: null, accounts: [], error: err.message },
      { status: 500 }
    );
  }
}
