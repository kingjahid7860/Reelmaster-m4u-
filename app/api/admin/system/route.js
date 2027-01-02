import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { getStorageUsage } from '@/lib/plan';
import { getSettings, upiReady } from '@/lib/settings';
import { telegramConfigured } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const now = new Date();
    const [storage, settings, accRes, failedRes, stuckRes, logRes] = await Promise.all([
      getStorageUsage(supabase),
      getSettings(supabase, { fresh: true }),
      supabase.from('instagram_accounts').select('ig_user_id, ig_username, token_expires_at').order('token_expires_at', { ascending: true }),
      supabase.from('posts').select('error_message').eq('status', 'failed').limit(5000),
      supabase
        .from('posts')
        .select('id', { count: 'exact', head: true })
        .in('status', ['processing', 'publishing'])
        .lt('updated_at', new Date(now.getTime() - 30 * 60000).toISOString()),
      supabase.from('admin_logs').select('admin_email, action, target, details, created_at').order('created_at', { ascending: false }).limit(100),
    ]);

    const expiring = (accRes.data || []).filter(
      (a) => a.token_expires_at && new Date(a.token_expires_at) - now < 7 * 86400000
    );

    const reasons = new Map();
    for (const p of failedRes.data || []) {
      const key = String(p.error_message || 'Unknown error').slice(0, 160);
      reasons.set(key, (reasons.get(key) || 0) + 1);
    }

    const env = {
      SUPABASE: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      SESSION_SECRET: Boolean(process.env.SESSION_SECRET),
      CRON_SECRET: Boolean(process.env.CRON_SECRET),
      META_APP: Boolean(process.env.NEXT_PUBLIC_META_APP_ID && process.env.META_APP_SECRET),
      RAZORPAY: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      ADMIN_PASSWORD: Boolean(process.env.ADMIN_PASSWORD),
      TELEGRAM: telegramConfigured(),
      UPI_QR: await upiReady(supabase),
    };

    return NextResponse.json({
      storage,
      workerLastRun: settings.worker_last_run,
      stuckReels: stuckRes.count || 0,
      expiringTokens: expiring.map((a) => ({
        ig_username: a.ig_username,
        ig_user_id: a.ig_user_id,
        token_expires_at: a.token_expires_at,
        expired: new Date(a.token_expires_at) < now,
      })),
      failedReasons: [...reasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
      env,
      logs: logRes.error ? [] : logRes.data || [],
      logsReady: !logRes.error,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
