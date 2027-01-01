'use client';

import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Notice, Loading } from '@/components/admin/ui';

const FIELDS = [
  { key: 'premium_price_inr', label: 'Premium price (₹)', help: 'Price users pay on Razorpay' },
  { key: 'premium_days', label: 'Premium duration (days)', help: 'Days of premium per payment' },
  { key: 'free_daily_limit', label: 'Free reels per day', help: 'Daily limit for free users' },
  { key: 'max_upload_mb', label: 'Max video size (MB)', help: 'Keep within your Supabase Storage upload limit' },
  { key: 'storage_limit_mb', label: 'Total storage limit (MB)', help: 'Uploads stop when this is full' },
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
    </form>
  );
}
