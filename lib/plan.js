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

/**
 * What this account may use. The server checks these on every request,
 * so a free user only gets free features even if they change the page.
 *
 * | plan        | reels / month | Comment-to-DM reels | Logo videos / month      |
 * | free  (₹0)  | 5 (Settings)  | 2 total (trial)     | 3, with watermark         |
 * | basic (₹199)| 30            | 50 / month          | 30, watermark-free        |
 * | pro   (₹399)| unlimited     | unlimited           | unlimited, watermark-free |
 *
 * Limits of basic/pro come from Admin → Plans (empty = unlimited).
 * Premium given by the admin / referral without a plan = pro.
 */
export function planFeatures({ premium, current, settings }) {
  if (!premium) {
    return {
      tier: 'free',
      liveInsights: false,
      priorityQueue: false,
      monthlyReelLimit: Number(settings?.free_monthly_reel_limit ?? 5),
      automationLimit: Number(settings?.free_automation_limit ?? 2),
      automationPeriod: 'total',
      logoVideoLimit: Number(settings?.free_logo_video_limit ?? 3),
      logoWatermark: true,
    };
  }
  return {
    tier: current ? current.tier : 'pro',
    liveInsights: true,
    priorityQueue: true,
    monthlyReelLimit: current ? current.monthly_reel_limit : null,
    automationLimit: current ? current.automation_limit : null,
    automationPeriod: 'month',
    logoVideoLimit: current ? current.logo_video_limit : null,
    logoWatermark: false,
  };
}

/** Usage this month from the usage_events table (kept even after reels are cleaned up). */
export async function countUsageThisMonth(supabase, igUserId, kind) {
  try {
    const { count, error } = await supabase
      .from('usage_events')
      .select('id', { count: 'exact', head: true })
      .eq('ig_user_id', igUserId)
      .eq('kind', kind)
      .gte('created_at', startOfMonthIST());
    if (error) return null; // table missing (upgrade-v2.sql not run) → limit not enforced
    return count || 0;
  } catch {
    return null;
  }
}

/** Records usage (one row per reel / logo video). Returns the new row ids. */
export async function recordUsage(supabase, igUserId, kind, refIds = [null], meta = null) {
  try {
    const rows = refIds.map((ref) => ({ ig_user_id: igUserId, kind, ref_id: ref ? String(ref) : null, meta }));
    const { data, error } = await supabase.from('usage_events').insert(rows).select('id');
    if (error) return [];
    return (data || []).map((r) => r.id);
  } catch {
    return [];
  }
}

/** Gives usage back (e.g. cancelled reel, failed logo render). */
export async function removeUsage(supabase, { ids = [], kind, refIds = [] } = {}) {
  try {
    if (ids.length) await supabase.from('usage_events').delete().in('id', ids);
    if (kind && refIds.length) await supabase.from('usage_events').delete().eq('kind', kind).in('ref_id', refIds.map(String));
  } catch {
    // ignore
  }
}

/** Logo Branding quota for this account. */
export async function getLogoQuota(supabase, account) {
  const settings = await getSettings(supabase);
  const premium = isPremium(account);
  const allPlans = await getPlans(supabase, { includeInactive: true });
  const current = premium ? allPlans.find((p) => p.id === String(account.plan_id)) || null : null;
  const f = planFeatures({ premium, current, settings });
  const used = (await countUsageThisMonth(supabase, account.ig_user_id, 'logo_video')) ?? 0;
  return {
    tier: f.tier,
    limit: f.logoVideoLimit,
    used,
    remaining: f.logoVideoLimit === null ? null : Math.max(0, f.logoVideoLimit - used),
    watermark: f.logoWatermark,
  };
}

/** Midnight of the 1st of this month in India (IST), as ISO string. */
export function startOfMonthIST() {
  const offset = 5.5 * 60 * 60 * 1000;
  const ist = new Date(Date.now() + offset);
  ist.setUTCDate(1);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - offset).toISOString();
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

  const features = planFeatures({ premium, current, settings });

  // Monthly reel limit (Free 5 · Basic 30 · Pro unlimited)
  const monthlyReelLimit = features.monthlyReelLimit;
  const usedThisMonth = monthlyReelLimit === null ? 0 : (await countUsageThisMonth(supabase, account.ig_user_id, 'reel')) ?? 0;
  const remainingThisMonth = monthlyReelLimit === null ? null : Math.max(0, monthlyReelLimit - usedThisMonth);

  const subActive = ['created', 'authenticated', 'active', 'pending'].includes(account.subscription_status || '');
  return {
    premium,
    premiumUntil: account.premium_until || null,
    planName: current ? current.name : premium ? 'Premium' : 'Free',
    dailyLimit,
    usedToday,
    remainingToday,
    monthlyReelLimit,
    usedThisMonth,
    remainingThisMonth,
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
    features,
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
