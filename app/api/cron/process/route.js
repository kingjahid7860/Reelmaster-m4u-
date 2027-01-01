import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { processQueue, syncStats, cleanup } from '@/lib/jobs';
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

// Background worker: publishes scheduled reels, syncs stats and cleans storage.
// Call every 1–5 minutes from cron-job.org: /api/cron/process?key=YOUR_CRON_SECRET
async function run(request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const startedAt = Date.now();

    const queue = await processQueue(supabase, { limit: 10 });
    // Second pass picks up containers that finished quickly
    if (Date.now() - startedAt < 25000) {
      const again = await processQueue(supabase, { limit: 10 });
      queue.published += again.published;
      queue.failed += again.failed;
      queue.started += again.started;
    }

    let synced = 0;
    if (Date.now() - startedAt < 40000) {
      synced = await syncStats(supabase, { limit: 25 });
    }
    await cleanup(supabase);

    // Shown on the admin panel → System page
    try {
      await saveSettings(supabase, {
        worker_last_run: { at: new Date().toISOString(), ...queue, synced },
      });
    } catch {
      // settings table missing -> ignore
    }

    return NextResponse.json({ success: true, queue, synced, ms: Date.now() - startedAt });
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
