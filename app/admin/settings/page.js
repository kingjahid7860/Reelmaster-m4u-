'use client';

import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Notice, Loading } from '@/components/admin/ui';

const FIELDS = [
  { key: 'premium_price_inr', label: 'Backup premium price (₹)', help: 'Used only when no plan exists in Admin → Plans' },
  { key: 'premium_days', label: 'Backup premium days', help: 'Used only when no plan exists in Admin → Plans' },
  { key: 'free_daily_limit', label: 'Free reels per day', help: 'Daily limit for free users' },
  { key: 'free_monthly_reel_limit', label: 'Free reels per month', help: 'Free plan monthly posting limit (e.g. 5)' },
  { key: 'free_automation_limit', label: 'Free Comment-to-DM reels', help: 'Trial: how many reels a free user can turn Comment Automation on for (1–2)' },
  { key: 'free_logo_video_limit', label: 'Free logo videos per month', help: 'Logo Branding videos for free users (with Reelmaster watermark)' },
  { key: 'max_upload_mb', label: 'Max video size (MB)', help: 'Keep within your Supabase Storage upload limit' },
  { key: 'storage_limit_mb', label: 'Total storage limit (MB)', help: 'Uploads stop when this is full' },
  { key: 'referral_reward_days', label: 'Referral reward (days)', help: 'Free premium days for the inviter when a friend pays (0 = off)' },
];

export default function AdminSettings() {
  const [form, setForm] = useState(null);
  const [tableReady, setTableReady] = useState(true);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminApi('/api/admin/settings').then(({ ok, data }) => {
      if (ok) {
        setForm(data.settings);
        setTableReady(data.tableReady);
      } else setMsg({ type: 'error', text: data.error });
    });
  }, []);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    const { ok, data } = await adminApi('/api/admin/settings', { method: 'POST', body: form });
    setSaving(false);
    if (ok) {
      setForm(data.settings);
      setMsg({ type: 'success', text: 'Settings saved. They apply on the website within a few seconds.' });
    } else setMsg({ type: 'error', text: data.error });
  }

  if (!form) return msg ? <Notice msg={msg} /> : <Loading />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form onSubmit={save} className="space-y-5">
      <PageTitle title="Settings" subtitle="Change price and limits without redeploying">
        <Btn type="submit" variant="primary" loading={saving}>
          <Save className="h-3.5 w-3.5" /> Save settings
        </Btn>
      </PageTitle>
      {!tableReady && (
        <Notice msg={{ type: 'error', text: 'Settings table missing: run supabase/admin.sql in the Supabase SQL Editor first.' }} />
      )}
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card title="Plans & limits">
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-semibold">{f.label}</span>
              <Input type="number" value={form[f.key]} onChange={set(f.key)} className="mt-1" />
              <span className="text-[11px] text-zinc-500">{f.help}</span>
            </label>
          ))}
        </div>
      </Card>

      <Card title="Maintenance mode">
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={Boolean(form.maintenance_mode)}
            onChange={(e) => setForm((f) => ({ ...f, maintenance_mode: e.target.checked }))}
            className="h-5 w-5 accent-pink-500"
          />
          <span className="text-sm">
            Turn on maintenance — users see the message below and cannot upload. Admin panel keeps working.
          </span>
        </label>
        <textarea
          value={form.maintenance_message || ''}
          onChange={set('maintenance_message')}
          rows={2}
          maxLength={300}
          className="mt-3 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
        />
        {form.maintenance_mode && <p className="mt-1 text-xs font-semibold text-amber-500">Maintenance is ON after you save.</p>}
      </Card>

      <Card title="Payment type">
        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-3">
            <input
              type="radio"
              name="billing_mode"
              checked={form.billing_mode === 'autopay'}
              onChange={() => setForm((f) => ({ ...f, billing_mode: 'autopay' }))}
              className="mt-1 accent-pink-500"
            />
            <span>
              <strong>AutoPay (monthly renew)</strong> — user approves UPI AutoPay / card once. First payment = intro price
              (e.g. ₹10), then the plan price (e.g. ₹199) is charged automatically every period. Needs Razorpay
              Subscriptions + webhook.
            </span>
          </label>
          <label className="flex items-start gap-3">
            <input
              type="radio"
              name="billing_mode"
              checked={form.billing_mode === 'one_time'}
              onChange={() => setForm((f) => ({ ...f, billing_mode: 'one_time' }))}
              className="mt-1 accent-pink-500"
            />
            <span>
              <strong>One-time payment</strong> — user pays each time manually (no auto renew).
            </span>
          </label>
        </div>
      </Card>

      <Card title="Announcement banner">
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={Boolean(form.announcement_enabled)}
            onChange={(e) => setForm((f) => ({ ...f, announcement_enabled: e.target.checked }))}
            className="h-5 w-5 accent-pink-500"
          />
          <span className="text-sm">Show this message to all users on the website</span>
        </label>
        <textarea
          value={form.announcement_text || ''}
          onChange={set('announcement_text')}
          rows={2}
          maxLength={300}
          placeholder="e.g. 🎉 New Year offer: first month only ₹10! Code NEW50 = 50% off"
          className="mt-3 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
        />
        <select
          value={form.announcement_tone || 'info'}
          onChange={set('announcement_tone')}
          className="mt-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm"
        >
          <option value="info">Blue (info)</option>
          <option value="offer">Green (offer)</option>
          <option value="warning">Yellow (warning)</option>
        </select>
      </Card>
    </form>
  );
}
