import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase';
import { processQueue } from '@/lib/jobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Called by the open app every few seconds to move the user's queue forward
export async function POST() {
  try {
    const session = getSession();
    if (!session) return NextResponse.json({ error: 'Not connected' }, { status: 401 });

    const supabase = getSupabaseAdmin();
    const summary = await processQueue(supabase, { igUserIds: session.accounts, limit: 3 });
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
