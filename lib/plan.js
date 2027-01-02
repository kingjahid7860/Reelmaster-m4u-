import { getSettings } from '@/lib/settings';
import { getPlans, publicPlan } from '@/lib/plans';
import { paymentsConfigured } from '@/lib/razorpay';

// Fallback values (the real values come from the admin panel → Settings)
export const FREE_DAILY_LIMIT = Number(process.env.FREE_DAILY_LIMIT || 5);
export const PREMIUM_PRICE_INR = Number(process.env.PREMIUM_PRICE_INR || 199);
export const PREMIUM_DAYS = Number(process.env.PREMIUM_DAYS || 30);
export const STORAGE_LIMIT_MB = Number(process.env.STORAGE_LIMIT_MB || 900);
export const MAX_UPLOAD_MB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB || 50);
export const POST_RETENTION_DAYS = 7;

export function isPremium(account) {
  return Boolean(account?.premium_until && new Date(account.premium_until) > new Date());
}

/** Midnight of the current day in India (IST, UTC+5:30), as ISO string. */
export function startOfTodayIST() {
  const offset = 5.5 * 60 * 60 * 1000;
  const ist = new Date(Date.now() + offset);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - offset).toISOString();
}

export async function countUsedToday(supabase, igUserId) {
  const { count } = await supabase
    .from('posts')
    .select('id', { count: 'exact', head: true })
    .eq('ig_user_id', igUserId)
    .gte('created_at', startOfTodayIST())
    .not('status', 'in', '(failed,cancelled)');
  return count || 0;
}

export async function getPlanInfo(supabase, account) {
  const settings = await getSettings(supabase);
  const premium = isPremium(account);
  const usedToday = await countUsedToday(supabase, account.ig_user_id);
  const plans = await getPlans(supabase);
  const allPlans = await getPlans(supabase, { includeInactive: true });
  const current = premium ? allPlans.find((p) => p.id === String(account.plan_id)) || null : null;

  // Free users: free limit. Premium users: their plan's limit (empty = unlimited).
  const dailyLimit = premium ? (current ? current.daily_limit : null) : settings.free_daily_limit;
  const remainingToday = dailyLimit === null ? null : Math.max(0, dailyLimit - usedToday);

  const subActive = ['created', 'authenticated', 'active', 'pending'].includes(account.subscription_status || '');
  return {
    premium,
    premiumUntil: account.premium_until || null,
    planName: current ? current.name : premium ? 'Premium' : 'Free',
    dailyLimit,
    usedToday,
    remainingToday,
    priceInr: plans[0]?.price_inr ?? settings.premium_price_inr,
    premiumDays: plans[0]?.days ?? settings.premium_days,
    plans: plans.map((p) => ({
      ...publicPlan(p),
      introAvailable: Boolean(p.intro_price_inr && p.intro_days && !account.intro_used),
    })),
    billingMode: settings.billing_mode,
    autopay: subActive && account.subscription_status !== 'created'
      ? { status: account.subscription_status, planId: account.subscription_plan_id || null }
      : null,
    paymentsEnabled: paymentsConfigured(),
  };
}

export async function getStorageUsage(supabase) {
  const settings = await getSettings(supabase);
  const { data } = await supabase
    .from('posts')
    .select('file_size')
    .eq('storage_deleted', false)
    .not('storage_path', 'is', null)
    .limit(5000);

  const usedBytes = (data || []).reduce((sum, r) => sum + Number(r.file_size || 0), 0);
  const limitMB = settings.storage_limit_mb;
  const limitBytes = limitMB * 1024 * 1024;
  return {
    usedBytes,
    usedMB: Number((usedBytes / (1024 * 1024)).toFixed(1)),
    limitMB,
    limitBytes,
    isFull: usedBytes >= limitBytes,
  };
}
