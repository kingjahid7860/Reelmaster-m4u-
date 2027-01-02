import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { requireAccount, readJson } from '@/lib/auth';
import { getLogoQuota, recordUsage, removeUsage } from '@/lib/plan';
import { reelsBucket, removeReelFiles } from '@/lib/supabase';
import { logoApiConfigured, startLogoJob, checkLogoJob } from '@/lib/logoApi';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'];
const SIZES = ['small', 'medium', 'large'];

function limitMessage(q) {
  return q.tier === 'free'
    ? `Free plan ke ${q.limit} logo videos is mahine poore ho gaye. Basic (₹199) mein 30 watermark-free videos milte hain.`
    : `Is mahine ke ${q.limit} logo videos poore ho gaye. Pro (₹399) mein unlimited milte hain.`;
}

/** Saves the logo (data URL) in storage so the Logo API can download it. */
async function uploadLogo(igUserId, dataUrl) {
  const m = /^data:(image\/(png|jpeg|jpg|webp));base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) throw new Error('Logo PNG / JPG / WEBP image honi chahiye.');
  const buffer = Buffer.from(m[3], 'base64');
  if (buffer.length > 600 * 1024) throw new Error('Logo 500 KB se chhota rakhein.');
  const ext = m[2].toLowerCase() === 'jpeg' ? 'jpg' : m[2].toLowerCase();
  const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);
  const path = `${igUserId}/logos/${hash}.${ext}`;
  const bucket = reelsBucket();
  const { error } = await bucket.upload(path, buffer, { contentType: m[1], upsert: true });
  if (error) throw new Error(`Logo upload failed: ${error.message}`);
  return bucket.getPublicUrl(path).data.publicUrl;
}

/**
 * POST { storagePath, videoUrl, logo (data URL), position, opacity, size }
 * → { state: 'ready', url } | { state: 'pending', jobId } | error
 * The video was uploaded first with /api/reels/upload-url { purpose: 'logo' }.
 */
export async function POST(request) {
  let usageIds = [];
  let supabaseRef = null;
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    supabaseRef = supabase;
    if (!logoApiConfigured()) return NextResponse.json({ error: 'Logo API is not set up (LOGO_API_URL).' }, { status: 400 });

    const body = await readJson(request);
    const storagePath = String(body.storagePath || '');
    const videoUrl = String(body.videoUrl || '');
    if (!storagePath.startsWith(`${account.ig_user_id}/`) || !/^https:\/\//i.test(videoUrl)) {
      return NextResponse.json({ error: 'Video upload nahi mila — dobara try karein.' }, { status: 400 });
    }

    const quota = await getLogoQuota(supabase, account);
    if (quota.remaining !== null && quota.remaining <= 0) {
      return NextResponse.json({ error: limitMessage(quota), code: 'LOGO_LIMIT' }, { status: 402 });
    }

    const logoUrl = await uploadLogo(account.ig_user_id, body.logo);
    usageIds = await recordUsage(supabase, account.ig_user_id, 'logo_video', [storagePath], { watermark: quota.watermark, via: 'api' });

    const result = await startLogoJob({
      videoUrl,
      logoUrl,
      position: POSITIONS.includes(body.position) ? body.position : 'bottom-right',
      opacity: Math.min(1, Math.max(0.1, Number(body.opacity) || 0.85)),
      size: SIZES.includes(body.size) ? body.size : 'medium',
      watermark: quota.watermark, // free plan → "Made with Reelmaster" watermark
    });

    if (result.state === 'failed') {
      await removeUsage(supabase, { ids: usageIds });
      await removeReelFiles([storagePath]);
      return NextResponse.json({ error: result.error }, { status: 502 });
    }
    if (result.state === 'ready') await removeReelFiles([storagePath]); // source not needed anymore

    return NextResponse.json({ ...result, watermark: quota.watermark });
  } catch (err) {
    if (usageIds.length && supabaseRef) await removeUsage(supabaseRef, { ids: usageIds });
    return NextResponse.json({ error: err.name === 'TimeoutError' ? 'Logo API ne time par jawab nahi diya.' : err.message }, { status: 500 });
  }
}

/** GET ?jobId=..&storagePath=..&videoUrl=.. → poll a running job */
export async function GET(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get('jobId') || '';
    const storagePath = searchParams.get('storagePath') || '';
    if (!jobId) return NextResponse.json({ error: 'jobId missing' }, { status: 400 });

    const result = await checkLogoJob(jobId, { videoUrl: searchParams.get('videoUrl') || undefined });
    const own = storagePath.startsWith(`${account.ig_user_id}/`);
    if (result.state !== 'pending' && own) await removeReelFiles([storagePath]);
    if (result.state === 'failed' && own) await removeUsage(supabase, { kind: 'logo_video', refIds: [storagePath] });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ state: 'pending', note: err.message });
  }
}
