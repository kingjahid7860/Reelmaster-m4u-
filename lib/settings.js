// Settings that the admin can change from the admin panel.
// Stored in the "app_settings" table; Vercel environment variables are the fallback.

export const DEFAULT_SETTINGS = {
  premium_price_inr: Number(process.env.PREMIUM_PRICE_INR || 199),
  premium_days: Number(process.env.PREMIUM_DAYS || 30),
  free_daily_limit: Number(process.env.FREE_DAILY_LIMIT || 5),
  // Free plan (₹0) limits
  free_monthly_reel_limit: Number(process.env.FREE_MONTHLY_REEL_LIMIT || 5), // reels posted per month
  free_automation_limit: Number(process.env.FREE_AUTOMATION_LIMIT || 2), // Comment-to-DM reels (trial)
  free_logo_video_limit: Number(process.env.FREE_LOGO_VIDEO_LIMIT || 3), // logo videos per month (with watermark)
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
  // UPI / QR payments (used when Razorpay is not set up)
  upi_id: '',
  upi_name: '',
};

// The QR image is big, so it is stored in its own row and only loaded when needed.
export const UPI_QR_KEY = 'upi_qr';
const MAX_QR_LENGTH = 900000; // ~650 KB image

const TEXT_FIELDS = {
  maintenance_message: 300,
  announcement_text: 300,
  upi_id: 100,
  upi_name: 60,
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
  free_automation_limit: [0, 100],
  free_monthly_reel_limit: [0, 100000],
  free_logo_video_limit: [0, 100000],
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
    const { data, error } = await supabase.from('app_settings').select('key, value').neq('key', UPI_QR_KEY);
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
    if (input[k] !== undefined) clean[k] = String(input[k] ?? '').trim().slice(0, max);
  }
  if (clean.upi_id && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(clean.upi_id)) {
    throw new Error('UPI ID is not valid. Example: yourname@okaxis');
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

/** The UPI QR image (data URL) saved by the admin, or null. */
export async function getUpiQr(supabase) {
  try {
    const { data, error } = await supabase.from('app_settings').select('value').eq('key', UPI_QR_KEY).maybeSingle();
    if (error || !data) return null;
    const v = typeof data.value === 'string' ? data.value : null;
    return v && v.startsWith('data:image/') ? v : null;
  } catch {
    return null;
  }
}

/** Saves (or removes, with null) the UPI QR image. */
export async function saveUpiQr(supabase, dataUrl) {
  if (dataUrl === null || dataUrl === '') {
    const { error } = await supabase.from('app_settings').delete().eq('key', UPI_QR_KEY);
    if (error) throw new Error(error.message);
    return null;
  }
  const v = String(dataUrl);
  if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) {
    throw new Error('QR code must be a PNG, JPG or WEBP image.');
  }
  if (v.length > MAX_QR_LENGTH) throw new Error('QR image is too big. Please choose a smaller image.');
  const { error } = await supabase
    .from('app_settings')
    .upsert({ key: UPI_QR_KEY, value: v, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
  return v;
}

/** True when the admin has set a UPI ID or a QR code. */
export async function upiReady(supabase) {
  const settings = await getSettings(supabase);
  if (settings.upi_id) return true;
  try {
    const { data } = await supabase.from('app_settings').select('key').eq('key', UPI_QR_KEY).maybeSingle();
    return Boolean(data);
  } catch {
    return false;
  }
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
