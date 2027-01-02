import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { sendTelegram, telegramWebhookSecret } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

// Telegram sends bot messages here (set from admin panel → Tools).
export async function POST(request) {
  if (request.headers.get('x-telegram-bot-api-secret-token') !== telegramWebhookSecret()) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const update = await request.json().catch(() => ({}));
    const msg = update?.message;
    const chatId = msg?.chat?.id;
    const text = String(msg?.text || '');
    if (!chatId) return NextResponse.json({ ok: true });

    const match = text.match(/^\/start\s+([a-f0-9]{24})/i);
    if (!match) {
      await sendTelegram(chatId, 'Open Reelmaster m4u → Alerts → "Connect Telegram" to link this chat.');
      return NextResponse.json({ ok: true });
    }

    const supabase = getSupabaseAdmin();
    const { data: link } = await supabase.from('telegram_links').select('*').eq('code', match[1]).maybeSingle();
    if (!link || Date.now() - new Date(link.created_at).getTime() > 30 * 60 * 1000) {
      await sendTelegram(chatId, 'This link has expired. Tap "Connect Telegram" on Reelmaster again.');
      return NextResponse.json({ ok: true });
    }
    await supabase.from('instagram_accounts').update({ telegram_chat_id: String(chatId) }).eq('ig_user_id', link.ig_user_id);
    await supabase.from('telegram_links').delete().eq('code', link.code);
    await sendTelegram(chatId, '✅ Connected! You will get alerts here when your reels are published or fail.');
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
