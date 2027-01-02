import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import {
  telegramApi,
  telegramConfigured,
  telegramWebhookSecret,
  telegramBotUsername,
  telegramUsernameLooksWrong,
  sendTelegram,
} from '@/lib/telegram';
import { getAppBaseUrl } from '@/lib/meta';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  let webhook = null;
  let realBot = null;
  let tokenError = null;
  if (telegramConfigured()) {
    try {
      const me = await telegramApi('getMe', {});
      realBot = me?.username || null;
    } catch (err) {
      tokenError = err.message;
    }
    if (!tokenError) {
      try {
        webhook = await telegramApi('getWebhookInfo', {});
      } catch (err) {
        webhook = { error: err.message };
      }
    }
  }
  const bot = telegramBotUsername() || null;
  const warnings = [];
  if (tokenError) warnings.push(tokenError);
  if (bot && telegramUsernameLooksWrong()) {
    warnings.push(
      `TELEGRAM_BOT_USERNAME "${bot}" does not look like a bot username. Use the username from @BotFather (it ends with "bot"), without "@". Do not use the bot ID number.`
    );
  }
  if (bot && realBot && bot.toLowerCase() !== realBot.toLowerCase()) {
    warnings.push(`Your token belongs to @${realBot}, but TELEGRAM_BOT_USERNAME is "${bot}". Set TELEGRAM_BOT_USERNAME to ${realBot} and redeploy.`);
  }

  let connectedUsers = 0;
  let tableReady = true;
  try {
    const { count, error } = await supabase
      .from('instagram_accounts')
      .select('id', { count: 'exact', head: true })
      .not('telegram_chat_id', 'is', null);
    if (error) tableReady = false;
    connectedUsers = count || 0;
  } catch {
    tableReady = false;
  }
  const { error: linkErr } = await supabase.from('telegram_links').select('code').limit(1);
  if (linkErr) tableReady = false;
  if (!tableReady) warnings.push('Telegram tables are missing. Run the SQL setup in Supabase → SQL Editor.');

  return NextResponse.json({
    configured: telegramConfigured(),
    bot,
    realBot,
    warnings,
    webhookUrl: webhook?.url || null,
    webhookError: webhook?.error || webhook?.last_error_message || null,
    connectedUsers,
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
    // Checks the token first so a wrong token gives a clear message
    await telegramApi('getMe', {});
    const url = `${getAppBaseUrl(request)}/api/telegram/webhook`;
    await telegramApi('setWebhook', { url, secret_token: telegramWebhookSecret(), allowed_updates: ['message'] });
    await logAdmin(supabase, admin, 'telegram_setup', null, { url });
    return NextResponse.json({ success: true, url });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
