import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { fetchRecentMedia, subscribePageToWebhooks } from '@/lib/meta';
import { withToken } from '@/lib/tokenPool';
import { AUTOMATIONS, DM_LOG, getAutomationLimits, friendlySetupError } from '@/lib/automation';
import { startOfMonthIST } from '@/lib/plan';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MATCH_MODES = ['any', 'contains', 'exact'];

function nowIso() {
  return new Date().toISOString();
}

function limitError(limits) {
  if (limits.period === 'total') {
    return `Free plan: Comment-to-DM sirf ${limits.limit} reel(s) par on ho sakta hai. Zyada reels ke liye Premium lein.`;
  }
  return `${limits.planName} plan: is mahine ${limits.limit} reels ki limit poori ho gayi. Unlimited ke liye Pro plan lein.`;
}

function cleanFields(body) {
  const matchMode = MATCH_MODES.includes(body.matchMode) ? body.matchMode : 'contains';
  const keyword = String(body.keyword || '').trim().slice(0, 200);
  const dmMessage = String(body.dmMessage || '').trim().slice(0, 1000);
  const replyEnabled = Boolean(body.replyEnabled);
  const replyMessage = String(body.replyMessage || '').trim().slice(0, 300);
  if (matchMode !== 'any' && !keyword) throw new Error('Trigger keyword likhein (jaise LINK), ya "Any comment" chunein.');
  if (!dmMessage) throw new Error('DM message likhna zaroori hai.');
  if (replyEnabled && !replyMessage) throw new Error('Public reply on hai — reply message bhi likhein.');
  return {
    keyword: matchMode === 'any' ? '' : keyword,
    match_mode: matchMode,
    dm_message: dmMessage,
    reply_enabled: replyEnabled,
    reply_message: replyEnabled ? replyMessage : null,
  };
}

/** GET → automations + stats, the account's recent reels and plan limits */
export async function GET() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const { data: rows, error } = await supabase
      .from(AUTOMATIONS)
      .select('*')
      .eq('ig_user_id', account.ig_user_id)
      .eq('deleted', false)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ error: friendlySetupError(error) }, { status: 500 });

    // DM stats for the last 30 days
    const { data: logs } = await supabase
      .from(DM_LOG)
      .select('automation_id, status, commenter_username, comment_text, error, created_at')
      .eq('ig_user_id', account.ig_user_id)
      .gte('created_at', new Date(Date.now() - 30 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(3000);
    const stats = {};
    for (const l of logs || []) {
      const s = (stats[l.automation_id] ||= { sent: 0, failed: 0, retrying: 0 });
      if (l.status === 'sent') s.sent++;
      else if (l.status === 'retrying' || l.status === 'processing') s.retrying++;
      else s.failed++;
    }

    let media = [];
    let mediaError = null;
    try {
      media = await withToken(supabase, account.ig_user_id, (token) =>
        fetchRecentMedia({ igUserId: account.ig_user_id, accessToken: token, limit: 40 })
      );
    } catch (err) {
      mediaError = err.message;
      // Fallback: reels published through Reelmaster
      const { data: posts } = await supabase
        .from('posts')
        .select('ig_media_id, caption, permalink, thumbnail_url, published_at')
        .eq('ig_user_id', account.ig_user_id)
        .eq('status', 'published')
        .not('ig_media_id', 'is', null)
        .order('published_at', { ascending: false })
        .limit(40);
      media = (posts || []).map((p) => ({
        id: p.ig_media_id,
        caption: p.caption,
        permalink: p.permalink,
        thumbnail_url: p.thumbnail_url,
        timestamp: p.published_at,
        media_product_type: 'REELS',
      }));
    }

    const limits = await getAutomationLimits(supabase, account);

    return NextResponse.json({
      automations: (rows || []).map((a) => ({ ...a, stats: stats[a.id] || { sent: 0, failed: 0, retrying: 0 } })),
      recentLog: (logs || []).slice(0, 30),
      media: media.map((m) => ({
        id: String(m.id),
        caption: m.caption || '',
        permalink: m.permalink || null,
        thumbnail: m.thumbnail_url || (m.media_type === 'IMAGE' ? m.media_url : null) || null,
        timestamp: m.timestamp || null,
        type: m.media_product_type || m.media_type || '',
        comments: Number(m.comments_count || 0),
      })),
      mediaError,
      limits,
      pageConnected: Boolean(account.page_id),
      webhookReady: Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

/**
 * POST body:
 *  { action: 'create', mediaId, mediaCaption, permalink, thumbnail, keyword, matchMode, dmMessage, replyEnabled, replyMessage }
 *  { action: 'update', id, ...same fields }
 *  { action: 'toggle', id, active }
 *  { action: 'delete', id }
 */
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const body = await readJson(request);
    const action = body.action || 'create';

    if (action === 'delete') {
      const { error } = await supabase
        .from(AUTOMATIONS)
        .update({ deleted: true, active: false, updated_at: nowIso() })
        .eq('id', body.id)
        .eq('ig_user_id', account.ig_user_id);
      if (error) throw new Error(friendlySetupError(error));
      return NextResponse.json({ success: true });
    }

    if (action === 'update') {
      const fields = cleanFields(body);
      const { data, error } = await supabase
        .from(AUTOMATIONS)
        .update({ ...fields, updated_at: nowIso() })
        .eq('id', body.id)
        .eq('ig_user_id', account.ig_user_id)
        .select()
        .single();
      if (error) throw new Error(friendlySetupError(error));
      return NextResponse.json({ success: true, automation: data });
    }

    if (action === 'toggle') {
      const { data: row } = await supabase
        .from(AUTOMATIONS)
        .select('*')
        .eq('id', body.id)
        .eq('ig_user_id', account.ig_user_id)
        .maybeSingle();
      if (!row || row.deleted) return NextResponse.json({ error: 'Automation not found.' }, { status: 404 });

      const turnOn = Boolean(body.active);
      const patch = { active: turnOn, updated_at: nowIso() };
      if (turnOn && !row.active) {
        const limits = await getAutomationLimits(supabase, account);
        const countsAgain = limits.period === 'total' || !row.activated_at || new Date(row.activated_at) < new Date(startOfMonthIST());
        if (countsAgain && limits.remaining !== null && limits.remaining <= 0) {
          return NextResponse.json({ error: limitError(limits), code: 'AUTOMATION_LIMIT' }, { status: 402 });
        }
        if (countsAgain) patch.activated_at = nowIso();
      }
      const { data, error } = await supabase.from(AUTOMATIONS).update(patch).eq('id', row.id).select().single();
      if (error) throw new Error(friendlySetupError(error));
      return NextResponse.json({ success: true, automation: data });
    }

    // ---- create ----
    const mediaId = String(body.mediaId || '').trim();
    if (!/^\d{5,}$/.test(mediaId)) return NextResponse.json({ error: 'Pehle ek Reel chunein.' }, { status: 400 });
    const fields = cleanFields(body);

    const { data: existing } = await supabase
      .from(AUTOMATIONS)
      .select('*')
      .eq('ig_user_id', account.ig_user_id)
      .eq('media_id', mediaId)
      .maybeSingle();
    if (existing && !existing.deleted) {
      return NextResponse.json({ error: 'Is Reel par automation pehle se bana hai — use Edit karein.' }, { status: 409 });
    }

    const limits = await getAutomationLimits(supabase, account);
    const countsAgain = limits.period === 'total' || !existing?.activated_at || new Date(existing.activated_at) < new Date(startOfMonthIST());
    if (countsAgain && limits.remaining !== null && limits.remaining <= 0) {
      return NextResponse.json({ error: limitError(limits), code: 'AUTOMATION_LIMIT' }, { status: 402 });
    }

    const row = {
      ig_user_id: account.ig_user_id,
      media_id: mediaId,
      media_caption: String(body.mediaCaption || '').slice(0, 300),
      media_permalink: body.permalink ? String(body.permalink).slice(0, 500) : null,
      media_thumbnail: body.thumbnail ? String(body.thumbnail).slice(0, 1000) : null,
      ...fields,
      active: true,
      deleted: false,
      last_polled_at: null,
      updated_at: nowIso(),
      ...(countsAgain ? { activated_at: nowIso() } : {}),
    };

    let result;
    if (existing) {
      result = await supabase.from(AUTOMATIONS).update(row).eq('id', existing.id).select().single();
    } else {
      result = await supabase.from(AUTOMATIONS).insert(row).select().single();
    }
    if (result.error) throw new Error(friendlySetupError(result.error));

    // Make sure comment webhooks reach us for this account's Page
    if (account.page_id && account.page_access_token) {
      await subscribePageToWebhooks({ pageId: account.page_id, pageAccessToken: account.page_access_token });
    }

    return NextResponse.json({ success: true, automation: result.data });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 400 });
  }
}
