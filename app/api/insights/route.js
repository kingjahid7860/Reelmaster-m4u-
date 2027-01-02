import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { getPlanInfo } from '@/lib/plan';
import { getLiveDashboard } from '@/lib/insights';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Live Instagram dashboard: followers, total posts (+ reach / views / interactions for premium)
// GET /api/insights?force=1 → skip the 10-minute cache
export async function GET(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const force = new URL(request.url).searchParams.get('force') === '1';
    const plan = await getPlanInfo(supabase, account);
    const dashboard = await getLiveDashboard(supabase, account, {
      force,
      includeInsights: Boolean(plan.features?.liveInsights),
    });
    return NextResponse.json({ success: true, ...dashboard, tier: plan.features?.tier || 'free' });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
