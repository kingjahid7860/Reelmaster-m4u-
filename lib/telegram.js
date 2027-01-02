// Telegram alerts (free). Needs TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME on Vercel.
import crypto from 'crypto';

export function telegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME);
}

export function telegramWebhookSecret() {
  const base = process.env.SESSION_SECRET || process.env.TELEGRAM_BOT_TOKEN || '';
  return crypto.createHash('sha256').update(`tg:${base}`).digest('hex').slice(0, 48);
}

export async function telegramApi(method, body) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN is missing on Vercel.');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || 'Telegram request failed.');
  return data.result;
}

/** Sends a message; never throws. */
export async function sendTelegram(chatId, text) {
  if (!chatId || !process.env.TELEGRAM_BOT_TOKEN) return false;
  try {
    await telegramApi('sendMessage', { chat_id: chatId, text: String(text).slice(0, 4000), disable_web_page_preview: true });
    return true;
  } catch {
    return false;
  }
}

/** Sends an alert to the Telegram chat connected to this Instagram account. */
export async function notifyAccount(supabase, igUserId, text) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return;
  try {
    const { data } = await supabase
      .from('instagram_accounts')
      .select('telegram_chat_id')
      .eq('ig_user_id', String(igUserId))
      .maybeSingle();
    if (data?.telegram_chat_id) await sendTelegram(data.telegram_chat_id, text);
  } catch {
    // ignore
  }
}
