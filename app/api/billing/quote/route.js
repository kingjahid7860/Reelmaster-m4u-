import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { quote } from '@/lib/billing';

export const dynamic = 'force-dynamic';

// Price preview (with coupon). Body: { planId, coupon }
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const { planId, coupon } = await readJson(request);
    const q = await quote(supabase, account, planId, coupon);
    if (q.error) return NextResponse.json({ error: q.error }, { status: 400 });
    return NextResponse.json({
      planId: q.plan.id,
      introApplied: q.introApplied,
      couponCode: q.couponCode,
      discountInr: q.discountInr,
      firstInr: q.firstInr,
      firstDays: q.firstDays,
      regularInr: q.regularInr,
      regularDays: q.regularDays,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
