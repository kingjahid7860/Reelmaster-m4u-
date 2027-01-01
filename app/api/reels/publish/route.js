import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabaseAdmin } from '@/lib/supabase';
import { publishReelToInstagram } from '@/lib/meta';

const MAX_STORAGE_BYTES = 900 * 1024 * 1024; // 900 MB

async function getBucketUsageBytes() {
  const { data } = await supabaseAdmin.storage
    .from('reels')
    .list('', { limit: 1000 });

  if (!data) return 0;
  return data.reduce((sum, item) => sum + (item.metadata?.size || 0), 0);
}

export async function POST(request) {
  let storagePathToDelete = null;

  try {
    const cookieStore = await cookies();
    const igUserId = cookieStore.get('ig_user_id')?.value;

    if (!igUserId) {
      return NextResponse.json({ error: 'Please connect Instagram first' }, { status: 401 });
    }

    const body = await request.json();
    const { videoUrl, storagePath, caption = '', fileSize = 0 } = body;

    if (!videoUrl || !storagePath) {
      return NextResponse.json({ error: 'videoUrl and storagePath are required' }, { status: 400 });
    }

    storagePathToDelete = storagePath;

    // 900 MB गार्डरेल चेक
    const currentUsed = await getBucketUsageBytes();
    if (currentUsed + fileSize > MAX_STORAGE_BYTES) {
      return NextResponse.json(
        {
          error: 'Storage limit reached (900 MB). Queue paused until space frees up.',
          code: 'STORAGE_FULL',
        },
        { status: 429 }
      );
    }

    // यूज़र का एक्सेस टोकन लाएँ
    const { data: account, error: accErr } = await supabaseAdmin
      .from('instagram_accounts')
      .select('ig_user_id, access_token')
      .eq('ig_user_id', igUserId)
      .single();

    if (accErr || !account?.access_token) {
      return NextResponse.json({ error: 'Instagram account not found' }, { status: 401 });
    }

    // Instagram पर रील पब्लिश करें
    const publishResult = await publishReelToInstagram({
      igUserId: account.ig_user_id,
      accessToken: account.access_token,
      videoUrl,
      caption,
    });

    // 7 दिन बाद की एक्सपायरी तारीख
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // डेटाबेस में सिर्फ लिंक और जरूरी डेटा सेव करें
    const { data: savedPost, error: insertErr } = await supabaseAdmin
      .from('posts')
      .insert({
        ig_user_id: account.ig_user_id,
        caption,
        ig_media_id: publishResult.mediaId || null,
        permalink: publishResult.permalink || null,
        status: 'published',
        expires_at: expiresAt,
      })
      .select('id, caption, ig_media_id, permalink, status, created_at, expires_at')
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    // रील पब्लिश होते ही Supabase Storage से वीडियो तुरंत डिलीट करें
    await supabaseAdmin.storage.from('reels').remove([storagePath]);
    storagePathToDelete = null;

    return NextResponse.json({
      success: true,
      post: savedPost,
    });
  } catch (err) {
    // अगर पब्लिश फेल हो जाए तब भी स्टोरेज साफ रखें ताकि जगह न भरे
    if (storagePathToDelete) {
      await supabaseAdmin.storage.from('reels').remove([storagePathToDelete]);
    }
    return NextResponse.json(
      { error: err.message || 'Failed to publish reel' },
      { status: 500 }
    );
  }
}
