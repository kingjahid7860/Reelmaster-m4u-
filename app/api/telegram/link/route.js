import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';
import { telegramConfigured, sendTelegram } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

// GET → status. POST { action: 'connect' | 'disconnect' | 'test' }
export async function GET() {
  const { account, errorResponse } = await requireAccount();
  if (errorResponse) return errorResponse;
  return NextResponse.json({
    available: telegramConfigured(),
    connected: Boolean(account.telegram_chat_id),
    bot: process.env.TELEGRAM_BOT_USERNAME || null,
  });
}

export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    if (!telegramConfigured()) {
      return NextResponse.json({ error: 'Telegram alerts are not set up by the admin yet.' }, { status: 400 });
    }
    const { action } = await readJson(request);

    if (action === 'disconnect') {
      await supabase.from('instagram_accounts').update({ telegram_chat_id: null }).eq('ig_user_id', account.ig_user_id);
      return NextResponse.json({ success: true, connected: false });
    }
    if (action === 'test') {
      const ok = await sendTelegram(account.telegram_chat_id, '🔔 Test alert from Reelmaster m4u. Alerts are working!');
      return ok
        ? NextResponse.json({ success: true })
        : NextResponse.json({ error: 'Could not send. Connect Telegram again.' }, { status: 400 });
    }

    // connect
    const code = crypto.randomBytes(12).toString('hex');
    await supabase.from('telegram_links').delete().eq('ig_user_id', account.ig_user_id);
    const { error } = await supabase.from('telegram_links').insert({ code, ig_user_id: account.ig_user_id });
    if (error) return NextResponse.json({ error: `${error.message} (Run supabase/pro.sql.)` }, { status: 500 });
    return NextResponse.json({ url: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${code}` });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
