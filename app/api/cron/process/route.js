import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { processQueue, syncStats, cleanup } from '@/lib/jobs';
import { processFailedJobs } from '@/lib/retryQueue';
import { pollAutomations } from '@/lib/automation';
import { refreshTokenPool } from '@/lib/tokenPool';
import { saveSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isAuthorized(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization') || '';
  const key = new URL(request.url).searchParams.get('key') || '';
  return header === `Bearer ${secret}` || key === secret;
}

async function safe(fn, fallback) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

// Background worker: publishes scheduled reels, runs the Auto-Retry Queue,
// checks Comment-to-DM automations, syncs stats, refreshes tokens and cleans storage.
// Call every 1–5 minutes from cron-job.org: /api/cron/process?key=YOUR_CRON_SECRET
async function run(request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const startedAt = Date.now();

    // 1. Failed jobs whose wait is over go back to work first
    const retry = await safe(() => processFailedJobs(supabase, { limit: 10 }), { retried: 0, resolved: 0, gaveUp: 0 });

    // 2. Publishing queue
    const queue = await processQueue(supabase, { limit: 10 });
    // Second pass picks up containers that finished quickly
    if (Date.now() - startedAt < 25000) {
      const again = await processQueue(supabase, { limit: 10 });
      queue.published += again.published;
      queue.failed += again.failed;
      queue.started += again.started;
    }

    // 3. Comment-to-DM backup poll (in case a webhook was missed)
    let automation = { checked: 0, sent: 0 };
    if (Date.now() - startedAt < 35000) {
      automation = await safe(() => pollAutomations(supabase, { limit: 8 }), automation);
    }

    let synced = 0;
    if (Date.now() - startedAt < 42000) {
      synced = await syncStats(supabase, { limit: 25 });
    }

    // 4. Token pool: expired tokens out, fresh Page tokens in (every 12 hours)
    let tokens = { skipped: true };
    if (Date.now() - startedAt < 48000) {
      tokens = await safe(() => refreshTokenPool(supabase), tokens);
    }

    await cleanup(supabase);

    // Shown on the admin panel → System page
    try {
      await saveSettings(supabase, {
        worker_last_run: { at: new Date().toISOString(), ...queue, synced, retried: retry.retried, dmSent: automation.sent },
      });
    } catch {
      // settings table missing -> ignore
    }

    return NextResponse.json({ success: true, queue, retry, automation, tokens, synced, ms: Date.now() - startedAt });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

export async function GET(request) {
  return run(request);
}

export async function POST(request) {
  return run(request);
}
