import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { reelsBucket, REELS_BUCKET } from '@/lib/supabase';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST { url } → copies the processed video (Temp URL from the Logo API) into our storage,
 * so a scheduled reel still works after the Temp URL expires.
 * Only hosts of the Logo API (or LOGO_API_RESULT_HOSTS, comma separated) are allowed.
 */
function allowedHost(url) {
  let host;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  const hosts = String(process.env.LOGO_API_RESULT_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  try {
    hosts.push(new URL(process.env.LOGO_API_URL).hostname.toLowerCase());
  } catch {
    // ignore
  }
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const { url } = await readJson(request);
    if (!allowedHost(String(url || ''))) {
      // Not copied → caller publishes straight from the Temp URL
      return NextResponse.json({ copied: false, reason: 'host_not_allowed' });
    }

    const { max_upload_mb: maxMb } = await getSettings(supabase);
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(45000) });
    if (!res.ok) return NextResponse.json({ error: `Processed video download failed (HTTP ${res.status}).` }, { status: 502 });
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > maxMb * 1024 * 1024) return NextResponse.json({ copied: false, reason: 'too_large' });

    const path = `${account.ig_user_id}/${Date.now()}-logo-${Math.random().toString(36).slice(2, 8)}.mp4`;
    const bucket = reelsBucket();
    const { error } = await bucket.upload(path, buffer, { contentType: 'video/mp4', upsert: false });
    if (error) return NextResponse.json({ copied: false, reason: error.message });
    return NextResponse.json({ copied: true, path, bucket: REELS_BUCKET, publicUrl: bucket.getPublicUrl(path).data.publicUrl, fileSize: buffer.length });
  } catch (err) {
    return NextResponse.json({ copied: false, reason: err.message });
  }
}
