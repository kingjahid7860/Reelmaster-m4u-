import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { handleComment } from '@/lib/automation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Meta webhook for Instagram comments (Comment-to-DM automation).
// Meta App → Webhooks → Instagram → Callback URL: https://YOUR_DOMAIN/api/webhooks/instagram
// Verify token = META_WEBHOOK_VERIFY_TOKEN (Vercel env). Subscribe to the "comments" field.

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN || '';

  if (mode === 'subscribe' && expected && token === expected && challenge) {
    return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

function validSignature(raw, header) {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'))) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ received: true });
  }

  const results = [];
  try {
    const supabase = getSupabaseAdmin();
    for (const entry of body?.entry || []) {
      const igUserId = String(entry.id || '');
      for (const change of entry.changes || []) {
        if (change.field !== 'comments' && change.field !== 'live_comments') continue;
        const v = change.value || {};
        const r = await handleComment(supabase, {
          igUserId,
          commentId: v.id,
          text: v.text,
          fromId: v.from?.id,
          fromUsername: v.from?.username,
          mediaId: v.media?.id,
          source: 'webhook',
        });
        results.push(r);
      }
    }
  } catch (err) {
    // Always answer 200, otherwise Meta keeps re-sending and may turn the webhook off.
    // The cron poll picks up anything missed here.
    return NextResponse.json({ received: true, error: err.message });
  }

  return NextResponse.json({ received: true, results });
}
