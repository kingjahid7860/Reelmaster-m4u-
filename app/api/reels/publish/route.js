import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { getPlanInfo, POST_RETENTION_DAYS, recordUsage } from '@/lib/plan';

export const dynamic = 'force-dynamic';

// Adds reels to the background publishing queue.
// Body: { items: [{ videoUrl, storagePath, fileSize, caption, firstComment, thumbOffsetMs, scheduledAt }] }
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const body = await readJson(request);
    const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];

    if (!items.length) {
      return NextResponse.json({ error: 'No reels to publish.' }, { status: 400 });
    }

    const plan = await getPlanInfo(supabase, account);
    if (plan.remainingToday !== null && items.length > plan.remainingToday) {
      return NextResponse.json(
        {
          error:
            plan.remainingToday > 0
              ? `${plan.planName} plan: only ${plan.remainingToday} more reel(s) allowed today. Upgrade your plan for more.`
              : `${plan.planName} plan limit reached (${plan.dailyLimit} reels/day). Upgrade your plan for more reels.`,
          code: 'DAILY_LIMIT',
        },
        { status: 402 }
      );
    }

    // Monthly limit: Free 5 · Basic 30 · Pro unlimited
    if (plan.remainingThisMonth !== null && plan.remainingThisMonth !== undefined && items.length > plan.remainingThisMonth) {
      return NextResponse.json(
        {
          error:
            plan.remainingThisMonth > 0
              ? `${plan.planName} plan: is mahine sirf ${plan.remainingThisMonth} aur reel(s) post ho sakti hain. Zyada ke liye plan upgrade karein.`
              : `${plan.planName} plan: is mahine ki ${plan.monthlyReelLimit} reels ki limit poori ho gayi. Upgrade karein.`,
          code: 'MONTHLY_LIMIT',
        },
        { status: 402 }
      );
    }

    const ownPrefix = `${account.ig_user_id}/`;
    const rows = [];

    for (const item of items) {
      const videoUrl = String(item.videoUrl || '').trim();
      const caption = String(item.caption || '').trim();
      const storagePath = item.storagePath ? String(item.storagePath) : null;

      if (!/^https:\/\//i.test(videoUrl)) {
        return NextResponse.json(
          { error: 'Video URL must be a public https:// link.' },
          { status: 400 }
        );
      }
      if (!caption) {
        return NextResponse.json({ error: 'Caption is required.' }, { status: 400 });
      }
      if (caption.length > 2200) {
        return NextResponse.json(
          { error: 'Caption is too long (Instagram allows max 2200 characters).' },
          { status: 400 }
        );
      }
      if (storagePath && !storagePath.startsWith(ownPrefix)) {
        return NextResponse.json({ error: 'Invalid storage path.' }, { status: 400 });
      }

      let scheduledAt = new Date();
      if (item.scheduledAt) {
        const d = new Date(item.scheduledAt);
        if (!Number.isNaN(d.getTime()) && d.getTime() > Date.now()) scheduledAt = d;
      }

      const thumb = Number(item.thumbOffsetMs);
      const firstComment = String(item.firstComment || '').trim().slice(0, 2200);

      rows.push({
        ig_user_id: account.ig_user_id,
        caption,
        video_url: videoUrl,
        storage_path: storagePath,
        file_size: storagePath ? Number(item.fileSize) || 0 : 0,
        storage_deleted: false,
        thumb_offset_ms: Number.isFinite(thumb) && thumb > 0 ? Math.round(thumb) : null,
        ...(firstComment ? { first_comment: firstComment } : {}),
        status: 'queued',
        scheduled_at: scheduledAt.toISOString(),
        expires_at: new Date(
          scheduledAt.getTime() + POST_RETENTION_DAYS * 24 * 60 * 60 * 1000
        ).toISOString(),
        attempts: 0,
      });
    }

    const { data, error } = await supabase
      .from('posts')
      .insert(rows)
      .select('id, caption, status, scheduled_at, created_at');

    if (error) {
      return NextResponse.json(
        {
          error:
            error.message +
            (/first_comment/.test(error.message)
              ? ' (Run supabase/pro.sql in the Supabase SQL Editor.)'
              : ' (Run supabase/schema.sql in Supabase SQL Editor.)'),
        },
        { status: 500 }
      );
    }

    // Count these reels for the monthly limit (kept after the reel rows are cleaned up)
    await recordUsage(
      supabase,
      account.ig_user_id,
      'reel',
      (data || []).map((p) => p.id)
    );

    return NextResponse.json({ success: true, posts: data || [] });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Failed to queue reel' }, { status: 500 });
  }
}
