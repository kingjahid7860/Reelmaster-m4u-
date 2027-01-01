import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { syncStats } from '@/lib/jobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Refreshes views / likes / comments of the active account's reels from Instagram
export async function POST() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const synced = await syncStats(supabase, {
      igUserIds: [String(account.ig_user_id)],
      limit: 50,
      force: true,
    });

    return NextResponse.json({ success: true, synced });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
