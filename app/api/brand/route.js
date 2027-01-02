import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';
import { getLogoQuota } from '@/lib/plan';
import { logoApiConfigured, WATERMARK_TEXT } from '@/lib/logoApi';

export const dynamic = 'force-dynamic';

// GET → Logo Branding quota for this month + whether the external Logo API is set up
export async function GET() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const quota = await getLogoQuota(supabase, account);
    return NextResponse.json({ quota, apiConfigured: logoApiConfigured(), watermarkText: WATERMARK_TEXT });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
