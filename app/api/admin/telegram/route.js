import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { telegramApi, telegramConfigured, telegramWebhookSecret, sendTelegram } from '@/lib/telegram';
import { getAppBaseUrl } from '@/lib/meta';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  let webhook = null;
  if (telegramConfigured()) {
    try {
      webhook = await telegramApi('getWebhookInfo', {});
    } catch (err) {
      webhook = { error: err.message };
    }
  }
  const { count } = await supabase
    .from('instagram_accounts')
    .select('id', { count: 'exact', head: true })
    .not('telegram_chat_id', 'is', null);
  return NextResponse.json({
    configured: telegramConfigured(),
    bot: process.env.TELEGRAM_BOT_USERNAME || null,
    webhookUrl: webhook?.url || null,
    webhookError: webhook?.error || webhook?.last_error_message || null,
    connectedUsers: count || 0,
    razorpayWebhook: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
  });
}

// Body: { action: 'setup' } → connects the bot to this website
//       { action: 'broadcast', text } → sends a message to all connected users
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);
    if (!telegramConfigured()) throw new Error('Add TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME on Vercel first, then redeploy.');
    if (body.action === 'broadcast') {
      const text = String(body.text || '').trim().slice(0, 3000);
      if (!text) throw new Error('Message is empty.');
      const { data } = await supabase.from('instagram_accounts').select('telegram_chat_id').not('telegram_chat_id', 'is', null);
      const chats = [...new Set((data || []).map((d) => d.telegram_chat_id))];
      let sent = 0;
      for (const c of chats) {
        if (await sendTelegram(c, text)) sent += 1;
        await new Promise((r) => setTimeout(r, 60));
      }
      await logAdmin(supabase, admin, 'telegram_broadcast', null, { sent, total: chats.length });
      return NextResponse.json({ success: true, sent, total: chats.length });
    }
    const url = `${getAppBaseUrl(request)}/api/telegram/webhook`;
    await telegramApi('setWebhook', { url, secret_token: telegramWebhookSecret(), allowed_updates: ['message'] });
    await logAdmin(supabase, admin, 'telegram_setup', null, { url });
    return NextResponse.json({ success: true, url });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
