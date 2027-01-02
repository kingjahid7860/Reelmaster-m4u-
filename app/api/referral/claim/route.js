import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { getLinkedIds } from '@/lib/appUser';

export const dynamic = 'force-dynamic';

// Saves who invited this account. Body: { code }
// Only for accounts that have never paid, and not for your own accounts.
export async function POST(request) {
  try {
    const { account, user, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const code = String((await readJson(request)).code || '').trim().toUpperCase();
    if (!code) return NextResponse.json({ error: 'Code missing.' }, { status: 400 });
    if (account.referred_by) return NextResponse.json({ success: true, already: true });

    const { data: inviter } = await supabase
      .from('instagram_accounts')
      .select('ig_user_id')
      .eq('referral_code', code)
      .maybeSingle();
    if (!inviter) return NextResponse.json({ error: 'Invite code not found.' }, { status: 404 });
    const ownIds = user ? await getLinkedIds(supabase, user.id).catch(() => []) : [];
    if (String(inviter.ig_user_id) === String(account.ig_user_id) || ownIds.map(String).includes(String(inviter.ig_user_id))) {
      return NextResponse.json({ error: 'You cannot use your own invite link.' }, { status: 400 });
    }

    const { count } = await supabase
      .from('payments')
      .select('id', { count: 'exact', head: true })
      .eq('ig_user_id', account.ig_user_id);
    if (count) return NextResponse.json({ error: 'Invite links work only for new users.' }, { status: 400 });

    await supabase
      .from('instagram_accounts')
      .update({ referred_by: inviter.ig_user_id })
      .eq('ig_user_id', account.ig_user_id)
      .is('referred_by', null);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
