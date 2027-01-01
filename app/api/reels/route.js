import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabaseAdmin } from '@/lib/supabase';

const MAX_STORAGE_BYTES = 900 * 1024 * 1024; // 900 MB guardrail

async function getBucketUsageBytes() {
  const { data, error } = await supabaseAdmin.storage
    .from('reels')
    .list('', { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } });

  if (error || !data) return 0;

  let total = 0;
  for (const item of data) {
    if (item.metadata && typeof item.metadata.size === 'number') {
      total += item.metadata.size;
    }
  }
  return total;
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const igUserId = cookieStore.get('ig_user_id')?.value;

    if (!igUserId) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    // 7 दिन से पुराने लिंक अपने आप डिलीट करें
    const nowIso = new Date().toISOString();
    await supabaseAdmin
      .from('posts')
      .delete()
      .lt('expires_at', nowIso);

    // अभी यूज़र के एक्टिव लिंक लाएँ
    const { data: posts, error } = await supabaseAdmin
      .from('posts')
      .select('id, caption, ig_media_id, permalink, status, created_at, expires_at')
      .eq('ig_user_id', igUserId)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const usedBytes = await getBucketUsageBytes();

    return NextResponse.json({
      posts: posts || [],
      storage: {
        usedBytes,
        usedMB: Number((usedBytes / (1024 * 1024)).toFixed(2)),
        limitMB: 900,
        isFull: usedBytes >= MAX_STORAGE_BYTES,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
