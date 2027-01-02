import { getSettings } from '@/lib/settings';
import { getPlanById, getPlans, clearPlansCache } from '@/lib/plans';
import { createRzpPlan } from '@/lib/razorpay';
import { notifyAccount } from '@/lib/telegram';

const round2 = (n) => Math.round(Number(n) * 100) / 100;

/** Checks a coupon. Returns { coupon } or { error }. */
export async function checkCoupon(supabase, code, planId) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return { coupon: null };
  const { data, error } = await supabase.from('coupons').select('*').eq('code', c).maybeSingle();
  if (error) return { error: 'Coupons are not set up yet (run supabase/pro.sql).' };
  if (!data || !data.active) return { error: 'This coupon code is not valid.' };
  if (data.expires_at && new Date(data.expires_at) < new Date()) return { error: 'This coupon has expired.' };
  if (data.max_uses && Number(data.used_count || 0) >= Number(data.max_uses)) {
    return { error: 'This coupon has been fully used.' };
  }
  if (data.plan_id && String(data.plan_id) !== String(planId)) {
    return { error: 'This coupon is not for this plan.' };
  }
  return { coupon: data };
}

/**
 * What the user pays now, for how many days, and what they pay later.
 * Intro offer: only once per Instagram account.
 */
export async function quote(supabase, account, planId, couponCode) {
  const plans = await getPlans(supabase);
  const plan = (planId && (await getPlanById(supabase, planId))) || plans[0];
  if (!plan || !plan.active) return { error: 'This plan is not available.' };

  const introEligible = Boolean(plan.intro_price_inr && plan.intro_days && !account.intro_used);
  const base = introEligible ? plan.intro_price_inr : plan.price_inr;
  const firstDays = introEligible ? plan.intro_days : plan.days;

  let discount = 0;
  let coupon = null;
  if (couponCode) {
    const res = await checkCoupon(supabase, couponCode, plan.id);
    if (res.error) return { error: res.error };
    coupon = res.coupon;
    discount = coupon.kind === 'flat' ? Number(coupon.value) : (base * Number(coupon.value)) / 100;
  }
  const firstInr = Math.max(1, round2(base - discount));

  return {
    plan,
    introApplied: introEligible,
    couponCode: coupon ? coupon.code : null,
    discountInr: round2(base - firstInr),
    firstInr,
    firstDays,
    regularInr: plan.price_inr,
    regularDays: plan.days,
  };
}

/** Makes sure the plan has a Razorpay plan with the current price. Returns the Razorpay plan id. */
export async function ensureRzpPlan(supabase, plan) {
  const amount = Math.round(plan.price_inr * 100);
  if (plan.rzp_plan_id && Number(plan.rzp_plan_amount) === amount && Number(plan.rzp_plan_days) === plan.days) {
    return plan.rzp_plan_id;
  }
  if (plan.virtual) {
    // Settings-based plan: cache the Razorpay plan id in settings-like storage
    const key = `rzp_plan_${amount}_${plan.days}`;
    const { data } = await supabase.from('app_settings').select('value').eq('key', key).maybeSingle();
    if (data?.value) return data.value;
    const created = await createRzpPlan({ name: plan.name, amountPaise: amount, days: plan.days });
    await supabase.from('app_settings').upsert({ key, value: created.id, updated_at: new Date().toISOString() });
    return created.id;
  }
  const created = await createRzpPlan({ name: `${plan.name} ₹${plan.price_inr}/${plan.days}d`, amountPaise: amount, days: plan.days });
  await supabase
    .from('plans')
    .update({ rzp_plan_id: created.id, rzp_plan_amount: amount, rzp_plan_days: plan.days, updated_at: new Date().toISOString() })
    .eq('id', plan.id);
  clearPlansCache();
  return created.id;
}

/**
 * Records a payment and gives premium. Safe to call twice for the same payment
 * (the second call does nothing). Returns { premiumUntil, duplicate }.
 */
export async function grantPremium(
  supabase,
  { igUserId, paymentId, orderId = null, subscriptionId = null, amountPaise, days, planId = null, couponCode = null, intro = false, method = 'razorpay' }
) {
  const { data: acc, error: accErr } = await supabase
    .from('instagram_accounts')
    .select('*')
    .eq('ig_user_id', String(igUserId))
    .maybeSingle();
  if (accErr) throw new Error(accErr.message);
  if (!acc) throw new Error('Instagram account not found.');

  const validPlan = planId && planId !== 'default' ? planId : null;
  const { error: payErr } = await supabase.from('payments').insert({
    ig_user_id: String(igUserId),
    razorpay_order_id: orderId,
    razorpay_payment_id: String(paymentId),
    amount_paise: Number(amountPaise || 0),
    status: 'paid',
    method,
    premium_days: days,
    subscription_id: subscriptionId,
    coupon_code: couponCode,
    plan_id: validPlan,
  });
  if (payErr) {
    if (payErr.code === '23505') return { premiumUntil: acc.premium_until, duplicate: true };
    throw new Error(payErr.message);
  }

  const now = new Date();
  const base = acc.premium_until && new Date(acc.premium_until) > now ? new Date(acc.premium_until) : now;
  const premiumUntil = new Date(base.getTime() + Number(days) * 86400000).toISOString();

  const patch = { premium_until: premiumUntil, updated_at: now.toISOString() };
  if (validPlan) patch.plan_id = validPlan;
  if (intro) patch.intro_used = true;
  const { error: upErr } = await supabase.from('instagram_accounts').update(patch).eq('ig_user_id', String(igUserId));
  if (upErr) throw new Error(upErr.message);

  if (couponCode) {
    try {
      await supabase.rpc('use_coupon', { p_code: couponCode });
    } catch {
      // ignore
    }
  }

  await rewardReferrer(supabase, acc);
  await notifyAccount(
    supabase,
    igUserId,
    `💎 Premium payment received: ₹${(Number(amountPaise || 0) / 100).toFixed(0)}. Premium active till ${new Date(premiumUntil).toLocaleDateString('en-IN')}.`
  );
  return { premiumUntil, duplicate: false };
}

/** When a referred user pays for the first time, the inviter gets free premium days. */
async function rewardReferrer(supabase, acc) {
  try {
    if (!acc.referred_by || acc.referral_rewarded) return;
    const settings = await getSettings(supabase);
    const days = Number(settings.referral_reward_days || 0);
    await supabase.from('instagram_accounts').update({ referral_rewarded: true }).eq('ig_user_id', acc.ig_user_id);
    if (days <= 0) return;
    const { data: inviter } = await supabase
      .from('instagram_accounts')
      .select('ig_user_id, premium_until')
      .eq('ig_user_id', String(acc.referred_by))
      .maybeSingle();
    if (!inviter) return;
    const now = new Date();
    const base = inviter.premium_until && new Date(inviter.premium_until) > now ? new Date(inviter.premium_until) : now;
    const until = new Date(base.getTime() + days * 86400000).toISOString();
    await supabase.from('instagram_accounts').update({ premium_until: until }).eq('ig_user_id', inviter.ig_user_id);
    await supabase.from('payments').insert({
      ig_user_id: inviter.ig_user_id,
      razorpay_order_id: null,
      razorpay_payment_id: `referral_${acc.ig_user_id}`,
      amount_paise: 0,
      status: 'paid',
      method: 'referral',
      note: `Referral reward for @${acc.ig_username || acc.ig_user_id}`,
      premium_days: days,
    });
    await notifyAccount(supabase, inviter.ig_user_id, `🎁 Your friend @${acc.ig_username || ''} joined Premium. You got ${days} free premium days!`);
  } catch {
    // ignore
  }
}
