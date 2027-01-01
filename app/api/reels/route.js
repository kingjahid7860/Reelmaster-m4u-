import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';
import {
  checkContainerStatus,
  publishReelContainer,
  fetchMediaPermalink,
  fetchMediaStats,
} from '@/lib/meta';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  try {
    const cookieStore = cookies();
    const igUserId = cookieStore.get('rm_ig_user_id')?.value;

    if (!igUserId) {
      return NextResponse.json({ posts: [] });
    }

    const { searchParams } = new URL(req.url);
    const shouldSync = searchParams.get('sync') === '1';

    const supabase = getSupabaseAdmin();
    const { data: account } = await supabase
      .from('instagram_accounts')
      .select('id, ig_user_id, access_token')
      .eq('ig_user_id', igUserId)
      .maybeSingle();

    if (!account) {
      return NextResponse.json({ posts: [] });
    }

    const { data: posts, error } = await supabase
      .from('posts')
      .select('*')
      .eq('user_id', igUserId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    if (!shouldSync || !posts?.length) {
      return NextResponse.json({ posts: posts || [] });
    }

    const updatedPosts = [];

    for (const post of posts) {
      if (post.status === 'processing' && post.creation_id) {
        try {
          const statusData = await checkContainerStatus({
            creationId: post.creation_id,
            accessToken: account.access_token,
          });

          if (statusData.status_code === 'FINISHED') {
            const mediaId = await publishReelContainer({
              igUserId: account.ig_user_id,
              accessToken: account.access_token,
              creationId: post.creation_id,
            });
            const permalink = await fetchMediaPermalink({
              mediaId,
              accessToken: account.access_token,
            });
            const stats = await fetchMediaStats({
              mediaId,
              accessToken: account.access_token,
            });

            const { data: updated } = await supabase
              .from('posts')
              .update({
                media_id: mediaId,
                permalink,
                status: 'published',
                views_count: stats.views,
                likes_count: stats.likes,
                comments_count: stats.comments,
                last_synced_at: new Date().toISOString(),
              })
              .eq('id', post.id)
              .select()
              .single();

            updatedPosts.push(updated || post);
            continue;
          }
        } catch {
          // Keep existing row if retry fails
        }
      }

      if (post.status === 'published' && post.media_id) {
        try {
          const stats = await fetchMediaStats({
            mediaId: post.media_id,
            accessToken: account.access_token,
          });

          const { data: updated } = await supabase
            .from('posts')
            .update({
              views_count: stats.views,
              likes_count: stats.likes,
              comments_count: stats.comments,
              last_synced_at: new Date().toISOString(),
            })
            .eq('id', post.id)
            .select()
            .single();

          updatedPosts.push(updated || post);
          continue;
        } catch {
          // Keep existing row on transient error
        }
      }

      updatedPosts.push(post);
    }

    return NextResponse.json({ posts: updatedPosts });
  } catch (err) {
    return NextResponse.json({ error: err.message, posts: [] }, { status: 500 });
  }
}
