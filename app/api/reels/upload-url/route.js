import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { getPlanInfo, getStorageUsage, getLogoQuota } from '@/lib/plan';
import { getSettings } from '@/lib/settings';
import { reelsBucket, usingSeparateStorage, REELS_BUCKET } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// Creates a one-time signed upload URL so the browser can upload the video
// straight to Supabase Storage without needing public write access.
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    // purpose: 'reel' (normal upload) | 'logo' (video sent to the Logo Branding API, not posted yet)
    const { fileName = 'reel.mp4', fileSize = 0, purpose = 'reel' } = await readJson(request);
    const size = Number(fileSize) || 0;
    const { max_upload_mb: MAX_UPLOAD_MB } = await getSettings(supabase);

    if (size > MAX_UPLOAD_MB * 1024 * 1024) {
      return NextResponse.json(
        {
          error: `Video is ${(size / 1024 / 1024).toFixed(1)} MB. Maximum allowed is ${MAX_UPLOAD_MB} MB per video.`,
          code: 'FILE_TOO_LARGE',
        },
        { status: 413 }
      );
    }

    if (purpose === 'logo') {
      const quota = await getLogoQuota(supabase, account);
      if (quota.remaining !== null && quota.remaining <= 0) {
        return NextResponse.json(
          { error: `Is mahine ke ${quota.limit} logo videos poore ho gaye. Zyada ke liye plan upgrade karein.`, code: 'LOGO_LIMIT' },
          { status: 402 }
        );
      }
    } else {
      const plan = await getPlanInfo(supabase, account);
      if (plan.remainingToday !== null && plan.remainingToday <= 0) {
        return NextResponse.json(
          {
            error: `${plan.planName} plan limit reached (${plan.dailyLimit} reels/day). Upgrade your plan for more reels.`,
            code: 'DAILY_LIMIT',
          },
          { status: 402 }
        );
      }
      if (plan.remainingThisMonth !== null && plan.remainingThisMonth <= 0) {
        return NextResponse.json(
          {
            error: `${plan.planName} plan: is mahine ki ${plan.monthlyReelLimit} reels ki limit poori ho gayi. Upgrade karein.`,
            code: 'MONTHLY_LIMIT',
          },
          { status: 402 }
        );
      }
    }

    const storage = await getStorageUsage(supabase);
    if (storage.usedBytes + size > storage.limitBytes) {
      return NextResponse.json(
        {
          error: `Storage is full (${storage.limitMB} MB). Waiting for published videos to be removed.`,
          code: 'STORAGE_FULL',
        },
        { status: 429 }
      );
    }

    const ext = (String(fileName).split('.').pop() || 'mp4').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5) || 'mp4';
    const path = `${account.ig_user_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext.toLowerCase()}`;

    const bucket = reelsBucket();
    const { data, error } = await bucket.createSignedUploadUrl(path);
    if (error || !data?.signedUrl) {
      return NextResponse.json(
        {
          error:
            (error?.message || 'Could not create upload URL.') +
            (usingSeparateStorage()
              ? ' Check that the "reels" bucket exists in your NEW (storage) Supabase project (run supabase/new-storage.sql there).'
              : ' Check that the "reels" storage bucket exists (run supabase/schema.sql).'),
        },
        { status: 500 }
      );
    }

    const { data: pub } = bucket.getPublicUrl(path);

    // Base URL of the Supabase project that stores the videos (for resumable uploads)
    const uploadBase = String(
      (usingSeparateStorage() ? process.env.STORAGE_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL) || ''
    ).replace(/\/+$/, '');

    return NextResponse.json({
      signedUrl: data.signedUrl,
      token: data.token || null,
      path,
      bucket: REELS_BUCKET,
      uploadBase,
      publicUrl: pub.publicUrl,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
