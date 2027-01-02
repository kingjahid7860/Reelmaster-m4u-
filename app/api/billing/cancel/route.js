import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { cancelSubscription } from '@/lib/razorpay';

export const dynamic = 'force-dynamic';

// Stops AutoPay. Premium stays active until its end date.
export async function POST() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    if (!account.subscription_id) {
      return NextResponse.json({ error: 'AutoPay is not active.' }, { status: 400 });
    }
    try {
      await cancelSubscription(account.subscription_id);
    } catch (err) {
      if (!/cancel/i.test(err.message)) throw err; // already cancelled is fine
    }
    await supabase
      .from('instagram_accounts')
      .update({ subscription_status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('ig_user_id', account.ig_user_id);
    return NextResponse.json({ success: true, premiumUntil: account.premium_until });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
