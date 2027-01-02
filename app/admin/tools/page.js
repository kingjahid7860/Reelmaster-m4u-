'use client';

import { useEffect, useState } from 'react';
import { Download, Send, Link2 } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Notice, Loading } from '@/components/admin/ui';

const EXPORTS = [
  ['payments', 'Payments'],
  ['accounts', 'Instagram accounts'],
  ['users', 'Website users'],
  ['reels', 'Reels'],
];

export default function AdminTools() {
  const [tg, setTg] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  const [text, setText] = useState('');

  async function load() {
    const { ok, data } = await adminApi('/api/admin/telegram');
    if (ok) setTg(data);
    else setMsg({ type: 'error', text: data.error });
  }
  useEffect(() => {
    load();
  }, []);

  async function tgAction(body, key) {
    setBusy(key);
    const { ok, data } = await adminApi('/api/admin/telegram', { method: 'POST', body });
    setBusy('');
    if (!ok) return setMsg({ type: 'error', text: data.error });
    setMsg({
      type: 'success',
      text: body.action === 'broadcast' ? `Sent to ${data.sent} of ${data.total} users.` : `Telegram bot connected: ${data.url}`,
    });
    if (body.action === 'broadcast') setText('');
    load();
  }

  return (
    <div className="space-y-5">
      <PageTitle title="Tools & Export" subtitle="Download data, Telegram alerts and webhook status" />
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card title="Download CSV (Excel)">
        <div className="flex flex-wrap gap-2">
          {EXPORTS.map(([type, label]) => (
            <a
              key={type}
              href={`/api/admin/export?type=${type}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-700"
            >
              <Download className="h-3.5 w-3.5" /> {label}
            </a>
          ))}
        </div>
      </Card>

      <Card title="Telegram alerts">
        {!tg ? (
          <Loading />
        ) : !tg.configured ? (
          <p className="text-xs text-zinc-400">
            Not set up. Create a bot with @BotFather on Telegram, then add <code>TELEGRAM_BOT_TOKEN</code> (Secret) and{' '}
            <code>TELEGRAM_BOT_USERNAME</code> on Vercel and redeploy.
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            <p>
              Bot: <strong>@{tg.bot}</strong>
              {tg.realBot && tg.realBot.toLowerCase() !== String(tg.bot || '').toLowerCase() && (
                <span className="text-amber-500"> (token belongs to @{tg.realBot})</span>
              )}{' '}
              · Connected users: <strong>{tg.connectedUsers}</strong>
            </p>
            {(tg.warnings || []).map((w) => (
              <p key={w} className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-500">
                ⚠ {w}
              </p>
            ))}
            <p className={tg.webhookUrl ? 'text-emerald-500' : 'text-amber-500'}>
              {tg.webhookUrl ? `Webhook: ${tg.webhookUrl}` : 'Webhook not connected yet — tap the button once.'}
            </p>
            {tg.webhookError && <p className="text-red-500">Last error: {tg.webhookError}</p>}
            <Btn variant="primary" loading={busy === 'setup'} onClick={() => tgAction({ action: 'setup' }, 'setup')}>
              <Link2 className="h-3.5 w-3.5" /> Connect bot to website
            </Btn>
            <p className="text-zinc-500">
              Tap this once after every change of the bot token or website address. Then users can tap “Connect Telegram” on the
              website and press “Start” in Telegram.
            </p>
            <div className="border-t border-zinc-800 pt-3">
              <p className="mb-1 font-semibold">Message all connected users</p>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
              />
              <Btn className="mt-2" loading={busy === 'broadcast'} disabled={!text.trim()} onClick={() => tgAction({ action: 'broadcast', text }, 'broadcast')}>
                <Send className="h-3.5 w-3.5" /> Send
              </Btn>
            </div>
          </div>
        )}
      </Card>

      <Card title="Razorpay AutoPay webhook">
        {tg && (
          <p className={`text-xs ${tg.razorpayWebhook ? 'text-emerald-500' : 'text-amber-500'}`}>
            {tg.razorpayWebhook
              ? 'RAZORPAY_WEBHOOK_SECRET is set on Vercel.'
              : 'RAZORPAY_WEBHOOK_SECRET missing — monthly AutoPay renewals will not extend premium until you add it.'}
          </p>
        )}
        <p className="mt-2 text-xs text-zinc-400">
          Razorpay Dashboard → Settings → Webhooks → Add: URL <code>/api/billing/webhook</code> on your website, events
          subscription.* (authenticated, activated, charged, pending, halted, cancelled, completed).
        </p>
      </Card>
    </div>
  );
}
