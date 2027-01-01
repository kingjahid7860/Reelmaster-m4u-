import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  createReelContainer,
  checkContainerStatus,
  publishReelContainer,
  fetchMediaPermalink,
} from '@/lib/meta';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(req) {
  const supabase = getSupabaseAdmin();

  try {
    const cookieStore = cookies();
    const igUserId = cookieStore.get('rm_ig_user_id')?.value;

    if (!igUserId) {
      return NextResponse.json(
        { error: 'Please connect your Instagram account first.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const videoUrl = (body.videoUrl || '').trim();
    const caption = (body.caption || '').trim();

    if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) {
      return NextResponse.json(
        { error: 'Please provide a valid public HTTPS video URL.' },
        { status: 400 }
      );
    }

    const { data: account, error: accErr } = await supabase
      .from('instagram_accounts')
      .select('id, ig_user_id, access_token')
      .eq('ig_user_id', igUserId)
      .maybeSingle();

    if (accErr || !account) {
      return NextResponse.json(
        { error: 'Connected Instagram account not found. Please reconnect.' },
        { status: 401 }
      );
    }

    // 1. Create Reel container on Instagram
    const creationId = await createReelContainer({
      igUserId: account.ig_user_id,
      accessToken: account.access_token,
      videoUrl,
      caption,
    });

    // 2. Save initial row in Supabase
    const { data: postRow, error: insertErr } = await supabase
      .from('posts')
      .insert({
        user_id: account.ig_user_id,
        ig_account_id: account.id,
        creation_id: creationId,
        caption,
        video_url: videoUrl,
        status: 'processing',
      })
      .select()
      .single();

    if (insertErr) {
      throw new Error(insertErr.message);
    }

    // 3. Poll status (up to ~40 seconds)
    let ready = false;
    let lastStatus = 'IN_PROGRESS';

    for (let attempt = 0; attempt < 8; attempt++) {
      await sleep(5000);
      const statusData = await checkContainerStatus({
        creationId,
        accessToken: account.access_token,
      });
      lastStatus = statusData.status_code || lastStatus;

      if (lastStatus === 'FINISHED') {
        ready = true;
        break;
      }

      if (lastStatus === 'ERROR' || lastStatus === 'EXPIRED') {
        const msg = statusData.status || `Instagram processing failed (${lastStatus}).`;
        await supabase
          .from('posts')
          .update({ status: 'failed', error_message: msg })
          .eq('id', postRow.id);

        return NextResponse.json({ error: msg, postId: postRow.id }, { status: 400 });
      }
    }

    if (!ready) {
      return NextResponse.json({
        status: 'processing',
        message: 'Video is still processing on Instagram. Refresh in a moment.',
        post: postRow,
      });
    }

    // 4. Publish the Reel
    const mediaId = await publishReelContainer({
      igUserId: account.ig_user_id,
      accessToken: account.access_token,
      creationId,
    });

    // 5. Fetch live Reel permalink
    const permalink = await fetchMediaPermalink({
      mediaId,
      accessToken: account.access_token,
    });

    // 6. Update Supabase row
    const { data: updatedPost, error: updateErr } = await supabase
      .from('posts')
      .update({
        media_id: mediaId,
        permalink,
        status: 'published',
        error_message: null,
        last_synced_at: new Date().toISOString(),
      })
      .eq('id', postRow.id)
      .select()
      .single();

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    return NextResponse.json({
      status: 'published',
      post: updatedPost,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
