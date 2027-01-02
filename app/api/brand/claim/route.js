import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { getLogoQuota, recordUsage, removeUsage } from '@/lib/plan';

export const dynamic = 'force-dynamic';

/**
 * In-browser logo rendering (used when the Logo API is not set up).
 * POST {}                      → counts one logo video, returns { watermark, usageId }
 * POST { release: usageId }    → render failed, give the credit back
 */
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const body = await readJson(request);

    if (body.release) {
      const { data } = await supabase.from('usage_events').select('id').eq('id', body.release).eq('ig_user_id', account.ig_user_id).maybeSingle();
      if (data) await removeUsage(supabase, { ids: [data.id] });
      return NextResponse.json({ success: true });
    }

    const quota = await getLogoQuota(supabase, account);
    if (quota.remaining !== null && quota.remaining <= 0) {
      return NextResponse.json(
        {
          error:
            quota.tier === 'free'
              ? `Free plan ke ${quota.limit} logo videos is mahine poore ho gaye. Basic (₹199) mein 30 watermark-free videos milte hain.`
              : `Is mahine ke ${quota.limit} logo videos poore ho gaye. Pro (₹399) mein unlimited milte hain.`,
          code: 'LOGO_LIMIT',
        },
        { status: 402 }
      );
    }
    const [usageId] = await recordUsage(supabase, account.ig_user_id, 'logo_video', [null], { watermark: quota.watermark, via: 'browser' });
    return NextResponse.json({ success: true, watermark: quota.watermark, usageId: usageId || null });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
