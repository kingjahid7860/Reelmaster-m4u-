// Settings that the admin can change from the admin panel.
// Stored in the "app_settings" table; Vercel environment variables are the fallback.

export const DEFAULT_SETTINGS = {
  premium_price_inr: Number(process.env.PREMIUM_PRICE_INR || 199),
  premium_days: Number(process.env.PREMIUM_DAYS || 30),
  free_daily_limit: Number(process.env.FREE_DAILY_LIMIT || 5),
  max_upload_mb: Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB || 50),
  storage_limit_mb: Number(process.env.STORAGE_LIMIT_MB || 900),
  maintenance_mode: false,
  maintenance_message: 'Reelmaster is under maintenance. Please try again in a little while.',
  worker_last_run: null,
  // Payments: 'autopay' = Razorpay Subscription (UPI AutoPay / card), 'one_time' = pay once
  billing_mode: 'autopay',
  // Banner shown to every user on the website
  announcement_enabled: false,
  announcement_text: '',
  announcement_tone: 'info', // info | offer | warning
  // Referral: days of premium the inviter gets when a friend pays the first time (0 = off)
  referral_reward_days: 7,
};

const TEXT_FIELDS = {
  maintenance_message: 300,
  announcement_text: 300,
};
const CHOICE_FIELDS = {
  billing_mode: ['autopay', 'one_time'],
  announcement_tone: ['info', 'offer', 'warning'],
};
const BOOL_FIELDS = ['maintenance_mode', 'announcement_enabled'];

const NUMBER_LIMITS = {
  premium_price_inr: [1, 100000],
  premium_days: [1, 3650],
  free_daily_limit: [0, 1000],
  max_upload_mb: [1, 5000],
  storage_limit_mb: [10, 1000000],
  referral_reward_days: [0, 365],
};

let cache = null;
let cacheAt = 0;
const CACHE_MS = 15000;

export async function getSettings(supabase, { fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cacheAt < CACHE_MS) return cache;
  const settings = { ...DEFAULT_SETTINGS };
  try {
    const { data, error } = await supabase.from('app_settings').select('key, value');
    if (!error) {
      for (const row of data || []) {
        if (row.key in settings && row.value !== null && row.value !== undefined) settings[row.key] = row.value;
      }
    }
  } catch {
    // table missing -> defaults
  }
  for (const k of Object.keys(NUMBER_LIMITS)) settings[k] = Number(settings[k]);
  for (const k of BOOL_FIELDS) settings[k] = settings[k] === true;
  for (const [k, list] of Object.entries(CHOICE_FIELDS)) {
    if (!list.includes(settings[k])) settings[k] = DEFAULT_SETTINGS[k];
  }
  cache = settings;
  cacheAt = Date.now();
  return settings;
}

/** Validates and saves settings. Returns the saved values. */
export async function saveSettings(supabase, input) {
  const clean = {};
  for (const [key, [min, max]] of Object.entries(NUMBER_LIMITS)) {
    if (input[key] === undefined || input[key] === '') continue;
    const n = Number(input[key]);
    if (!Number.isFinite(n) || n < min || n > max) {
      throw new Error(`${key.replace(/_/g, ' ')} must be between ${min} and ${max}.`);
    }
    clean[key] = key === 'premium_price_inr' ? Math.round(n * 100) / 100 : Math.round(n);
  }
  for (const k of BOOL_FIELDS) {
    if (input[k] !== undefined) clean[k] = Boolean(input[k]);
  }
  for (const [k, max] of Object.entries(TEXT_FIELDS)) {
    if (input[k] !== undefined) clean[k] = String(input[k] ?? '').slice(0, max);
  }
  for (const [k, list] of Object.entries(CHOICE_FIELDS)) {
    if (input[k] === undefined) continue;
    if (!list.includes(input[k])) throw new Error(`${k.replace(/_/g, ' ')} is not valid.`);
    clean[k] = input[k];
  }
  if (input.worker_last_run !== undefined) clean.worker_last_run = input.worker_last_run;

  const now = new Date().toISOString();
  const rows = Object.entries(clean).map(([key, value]) => ({ key, value, updated_at: now }));
  if (rows.length) {
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    if (error) throw new Error(error.message);
  }
  cache = null;
  return clean;
}

/** Returns the block row for this website user, or null. */
export async function getBlock(supabase, userId) {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('user_blocks')
      .select('user_id, reason, created_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return null;
    return data || null;
  } catch {
    return null;
  }
}
