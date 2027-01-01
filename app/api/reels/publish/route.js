import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  createReelContainer,
  checkContainerStatus,
  publishReelContainer,
  fetchMediaPermalink,
} from '@/lib/meta';

const MAX_STORAGE_BYTES = 900 * 1024 * 1024; // 900 MB

async function getBucketUsageBytes(supabase) {
  const { data } = await supabase.storage
    .from('reels')
    .list('', { limit: 1000 });

  if (!data) return 0;
  return data.reduce((sum, item) => sum + (item.metadata?.size || 0), 0);
}

async function waitForContainerReady({ creationId, accessToken }) {
  // अधिकतम ~60 सेकंड (20 बार × 3 सेकंड) तक इंतज़ार करें जब तक वीडियो प्रोसेस न हो जाए
  for (let attempt = 0; attempt < 20; attempt++) {
    const statusData = await checkContainerStatus({ creationId, accessToken });
    const code = statusData?.status_code;

    if (code === 'FINISHED') {
      return true;
    }
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(statusData?.status || `Instagram video processing failed (${code}).`);
    }

    await new Promise((r) => setTimeout(r, 3000));
  }

  throw new Error('Instagram video processing timed out. Please try again.');
}

export async function POST(request) {
  let storagePathToDelete = null;
  const supabase = getSupabaseAdmin();

  try {
    const cookieStore = cookies();
    const igUserId = cookieStore.get('rm_ig_user_id')?.value;

    if (!igUserId) {
      return NextResponse.json(
        { error: 'Please connect Instagram first' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { videoUrl, storagePath, caption = '', fileSize = 0 } = body;

    if (!videoUrl) {
      return NextResponse.json(
        { error: 'videoUrl is required' },
        { status: 400 }
      );
    }

    if (storagePath) {
      storagePathToDelete = storagePath;
    }

    // 900 MB स्टोरेज गार्डरेल चेक
    const currentUsed = await getBucketUsageBytes(supabase);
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
    const { data: account, error: accErr } = await supabase
      .from('instagram_accounts')
      .select('ig_user_id, access_token')
      .eq('ig_user_id', igUserId)
      .maybeSingle();

    if (accErr || !account?.access_token) {
      return NextResponse.json(
        { error: 'Instagram account not found' },
        { status: 401 }
      );
    }

    // 1. Instagram Reel कंटेनर बनाएँ
    const creationId = await createReelContainer({
      igUserId: account.ig_user_id,
      accessToken: account.access_token,
      videoUrl,
      caption,
    });

    // 2. वीडियो प्रोसेस होने का इंतज़ार करें
    await waitForContainerReady({
      creationId,
      accessToken: account.access_token,
    });

    // 3. रील को पब्लिश करें
    const mediaId = await publishReelContainer({
      igUserId: account.ig_user_id,
      accessToken: account.access_token,
      creationId,
    });

    // 4. पब्लिश हुई रील का लिंक लाएँ
    const permalink = await fetchMediaPermalink({
      mediaId,
      accessToken: account.access_token,
    });

    // 7 दिन बाद की एक्सपायरी तारीख
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // डेटाबेस में सिर्फ लिंक और जरूरी डेटा सेव करें
    const { data: savedPost, error: insertErr } = await supabase
      .from('posts')
      .insert({
        ig_user_id: account.ig_user_id,
        caption,
        ig_media_id: mediaId || null,
        permalink: permalink || null,
        status: 'published',
        expires_at: expiresAt,
      })
      .select('id, caption, ig_media_id, permalink, status, created_at, expires_at')
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    // रील पब्लिश होते ही Supabase Storage से वीडियो तुरंत डिलीट करें
    if (storagePathToDelete) {
      await supabase.storage.from('reels').remove([storagePathToDelete]);
      storagePathToDelete = null;
    }

    return NextResponse.json({
      success: true,
      status: 'published',
      post: savedPost,
    });
  } catch (err) {
    // अगर पब्लिश फेल हो जाए तब भी स्टोरेज साफ रखें
    if (storagePathToDelete) {
      await supabase.storage.from('reels').remove([storagePathToDelete]);
    }
    return NextResponse.json(
      { error: err.message || 'Failed to publish reel' },
      { status: 500 }
    );
  }
}
