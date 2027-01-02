import { getSettings } from '@/lib/settings';

// Plans come from the "plans" table (admin panel → Plans).
// If the table is missing or empty, one "Premium" plan is built from Settings.

let cache = null;
let cacheAt = 0;
const CACHE_MS = 15000;

function normalize(p) {
  const intro = Number(p.intro_price_inr);
  const introDays = Number(p.intro_days);
  return {
    id: String(p.id),
    name: p.name || 'Premium',
    price_inr: Number(p.price_inr) || 0,
    days: Math.max(1, Number(p.days) || 30),
    daily_limit: p.daily_limit === null || p.daily_limit === undefined || p.daily_limit === '' ? null : Number(p.daily_limit),
    intro_price_inr: Number.isFinite(intro) && p.intro_price_inr !== null && p.intro_price_inr !== '' && intro > 0 ? intro : null,
    intro_days: Number.isFinite(introDays) && introDays > 0 ? introDays : null,
    active: p.active !== false,
    sort: Number(p.sort) || 0,
    rzp_plan_id: p.rzp_plan_id || null,
    rzp_plan_amount: p.rzp_plan_amount || null,
    rzp_plan_days: p.rzp_plan_days || null,
    virtual: Boolean(p.virtual),
    // basic | pro (decides feature set). Missing column → pro when automation is unlimited.
    tier: p.tier === 'basic' || p.tier === 'pro' ? p.tier : optionalLimit(p.automation_limit) === null ? 'pro' : 'basic',
    // Reels posted per month (empty = unlimited)
    monthly_reel_limit: optionalLimit(p.monthly_reel_limit),
    // Comment-to-DM: reels per month that can get automation (empty = unlimited)
    automation_limit: optionalLimit(p.automation_limit),
    // Logo Branding videos per month, watermark-free (empty = unlimited)
    logo_video_limit: optionalLimit(p.logo_video_limit),
  };
}

function optionalLimit(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
}

export function clearPlansCache() {
  cache = null;
}

/** All plans (active first, sorted). */
export async function getPlans(supabase, { fresh = false, includeInactive = false } = {}) {
  if (fresh || !cache || Date.now() - cacheAt > CACHE_MS) {
    let rows = [];
    try {
      const { data, error } = await supabase.from('plans').select('*').order('sort').order('price_inr');
      if (!error) rows = data || [];
    } catch {
      rows = [];
    }
    if (!rows.length) {
      const s = await getSettings(supabase);
      rows = [{ id: 'default', name: 'Premium', price_inr: s.premium_price_inr, days: s.premium_days, daily_limit: null, virtual: true }];
    }
    cache = rows.map(normalize);
    cacheAt = Date.now();
  }
  return includeInactive ? cache : cache.filter((p) => p.active);
}

export async function getPlanById(supabase, id, { fresh = false } = {}) {
  const plans = await getPlans(supabase, { fresh, includeInactive: true });
  if (!id) return null;
  return plans.find((p) => p.id === String(id)) || null;
}

/** Public view of a plan for the website. */
export function publicPlan(p) {
  return {
    id: p.id,
    name: p.name,
    priceInr: p.price_inr,
    days: p.days,
    dailyLimit: p.daily_limit,
    introPriceInr: p.intro_price_inr,
    introDays: p.intro_days,
    tier: p.tier,
    monthlyReelLimit: p.monthly_reel_limit,
    automationLimit: p.automation_limit,
    logoVideoLimit: p.logo_video_limit,
  };
}
