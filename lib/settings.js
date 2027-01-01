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
};

const NUMBER_LIMITS = {
  premium_price_inr: [1, 100000],
  premium_days: [1, 3650],
  free_daily_limit: [0, 1000],
  max_upload_mb: [1, 5000],
  storage_limit_mb: [10, 1000000],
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
  settings.maintenance_mode = settings.maintenance_mode === true;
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
  if (input.maintenance_mode !== undefined) clean.maintenance_mode = Boolean(input.maintenance_mode);
  if (input.maintenance_message !== undefined) {
    clean.maintenance_message = String(input.maintenance_message).slice(0, 300);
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
