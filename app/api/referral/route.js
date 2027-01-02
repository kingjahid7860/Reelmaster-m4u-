import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { getAppBaseUrl } from '@/lib/meta';

export const dynamic = 'force-dynamic';

function newCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase(); // 8 characters
}

// Your invite link + how many friends joined / paid
export async function GET(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    let code = account.referral_code;
    for (let i = 0; !code && i < 5; i++) {
      const candidate = newCode();
      const { error } = await supabase
        .from('instagram_accounts')
        .update({ referral_code: candidate })
        .eq('ig_user_id', account.ig_user_id)
        .is('referral_code', null);
      if (!error) code = candidate;
      else if (!/duplicate|unique/i.test(error.message)) {
        return NextResponse.json({ error: `${error.message} (Run supabase/pro.sql.)` }, { status: 500 });
      }
    }

    const [{ count: joined }, { count: paid }, settings] = await Promise.all([
      supabase.from('instagram_accounts').select('id', { count: 'exact', head: true }).eq('referred_by', account.ig_user_id),
      supabase
        .from('instagram_accounts')
        .select('id', { count: 'exact', head: true })
        .eq('referred_by', account.ig_user_id)
        .eq('referral_rewarded', true),
      getSettings(supabase),
    ]);

    return NextResponse.json({
      code,
      link: `${getAppBaseUrl(request)}/?ref=${code}`,
      joined: joined || 0,
      paid: paid || 0,
      rewardDays: settings.referral_reward_days,
      alreadyReferred: Boolean(account.referred_by),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
