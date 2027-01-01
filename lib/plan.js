import { getSettings } from '@/lib/settings';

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
  const freeLimit = settings.free_daily_limit;
  return {
    premium,
    premiumUntil: account.premium_until || null,
    dailyLimit: premium ? null : freeLimit,
    usedToday,
    remainingToday: premium ? null : Math.max(0, freeLimit - usedToday),
    priceInr: settings.premium_price_inr,
    premiumDays: settings.premium_days,
    paymentsEnabled: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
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
