'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Notice, Loading, inr } from '@/components/admin/ui';

const lim = (v) => (v === null || v === undefined || v === '' ? 'Unlimited' : `${v}/month`);

const EMPTY = {
  name: '',
  price_inr: 199,
  days: 30,
  daily_limit: '',
  intro_price_inr: 10,
  intro_days: 30,
  sort: 0,
  active: true,
  tier: 'basic',
  monthly_reel_limit: 30,
  automation_limit: 50,
  logo_video_limit: 30,
};

function PlanForm({ value, onSave, saving, submitLabel }) {
  const [f, setF] = useState(value);
  useEffect(() => setF(value), [value]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(f);
      }}
      className="grid gap-3 sm:grid-cols-4"
    >
      <label className="block sm:col-span-2">
        <span className="text-xs font-semibold">Plan name</span>
        <Input value={f.name} onChange={set('name')} placeholder="Basic / Pro / Premium" className="mt-1" required />
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Price (₹)</span>
        <Input type="number" value={f.price_inr} onChange={set('price_inr')} className="mt-1" required />
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Every (days)</span>
        <Input type="number" value={f.days} onChange={set('days')} className="mt-1" required />
        <span className="text-[11px] text-zinc-500">30 = monthly, 365 = yearly</span>
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Reels per day</span>
        <Input type="number" value={f.daily_limit ?? ''} onChange={set('daily_limit')} placeholder="empty = unlimited" className="mt-1" />
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Intro price (₹)</span>
        <Input type="number" value={f.intro_price_inr ?? ''} onChange={set('intro_price_inr')} placeholder="e.g. 10 (empty = off)" className="mt-1" />
        <span className="text-[11px] text-zinc-500">First time only, per account</span>
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Intro period (days)</span>
        <Input type="number" value={f.intro_days ?? ''} onChange={set('intro_days')} className="mt-1" />
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Plan type</span>
        <select
          value={f.tier || 'pro'}
          onChange={set('tier')}
          className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
        >
          <option value="basic">Basic</option>
          <option value="pro">Pro</option>
        </select>
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Reels / month</span>
        <Input type="number" value={f.monthly_reel_limit ?? ''} onChange={set('monthly_reel_limit')} placeholder="empty = unlimited" className="mt-1" />
        <span className="text-[11px] text-zinc-500">Basic 30 · Pro empty</span>
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Comment-DM reels / month</span>
        <Input type="number" value={f.automation_limit ?? ''} onChange={set('automation_limit')} placeholder="empty = unlimited" className="mt-1" />
        <span className="text-[11px] text-zinc-500">Basic 50 · Pro empty</span>
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Logo videos / month (no watermark)</span>
        <Input type="number" value={f.logo_video_limit ?? ''} onChange={set('logo_video_limit')} placeholder="empty = unlimited" className="mt-1" />
        <span className="text-[11px] text-zinc-500">Basic 30 · Pro empty</span>
      </label>
      <label className="block">
        <span className="text-xs font-semibold">Order</span>
        <Input type="number" value={f.sort ?? 0} onChange={set('sort')} className="mt-1" />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={f.active !== false} onChange={(e) => setF((x) => ({ ...x, active: e.target.checked }))} className="accent-pink-500" />
        Show this plan on the website
      </label>

      <div className="flex items-end sm:col-span-2 sm:justify-end">
        <Btn type="submit" variant="primary" loading={saving}>
          <Save className="h-3.5 w-3.5" /> {submitLabel}
        </Btn>
      </div>
    </form>
  );
}

export default function AdminPlans() {
  const [plans, setPlans] = useState(null);
  const [tableError, setTableError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState('');
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    const { ok, data } = await adminApi('/api/admin/plans');
    if (!ok) return setMsg({ type: 'error', text: data.error });
    setPlans(data.plans);
    setTableError(data.tableError || null);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function save(body, key) {
    setSaving(key);
    const { ok, data } = await adminApi('/api/admin/plans', { method: 'POST', body });
    setSaving('');
    if (!ok) return setMsg({ type: 'error', text: data.error });
    setMsg({ type: 'success', text: 'Plan saved. Website shows it in a few seconds.' });
    setEditing(null);
    load();
  }

  if (!plans) return msg ? <Notice msg={msg} /> : <Loading />;

  return (
    <div className="space-y-5">
      <PageTitle title="Plans" subtitle="Price, days, reels limit and first-time intro offer (e.g. ₹10 first month, then ₹199)" />
      {tableError && <Notice msg={{ type: 'error', text: tableError }} />}
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card title="Add new plan">
        <PlanForm value={EMPTY} saving={saving === 'new'} submitLabel="Add plan" onSave={(f) => save({ ...f, action: 'create' }, 'new')} />
      </Card>

      {plans.map((p) => (
        <Card
          key={p.id}
          title={`${p.name}${p.active ? '' : ' (hidden)'}`}
          right={
            <div className="flex gap-2">
              <Btn onClick={() => setEditing(editing === p.id ? null : p.id)}>{editing === p.id ? 'Close' : 'Edit'}</Btn>
              {p.active && (
                <Btn variant="danger" loading={saving === `del${p.id}`} onClick={() => confirm('Hide this plan from the website?') && save({ action: 'delete', id: p.id }, `del${p.id}`)}>
                  <Trash2 className="h-3.5 w-3.5" /> Hide
                </Btn>
              )}
            </div>
          }
        >
          <p className="text-sm text-zinc-300">
            {inr(p.price_inr)} every {p.days} days · {p.daily_limit ? `${p.daily_limit} reels/day` : 'Unlimited reels'}
            {p.intro_price_inr ? ` · Intro ${inr(p.intro_price_inr)} for ${p.intro_days} days` : ''}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            <span className="font-semibold uppercase">{p.tier || 'pro'}</span> · Reels: {lim(p.monthly_reel_limit)} · Comment-DM:{' '}
            {lim(p.automation_limit)} · Logo videos: {lim(p.logo_video_limit)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Active members: {p.members}</p>
          {editing === p.id && (
            <div className="mt-4 border-t border-zinc-800 pt-4">
              <PlanForm value={p} saving={saving === p.id} submitLabel="Save changes" onSave={(f) => save({ ...f, action: 'update', id: p.id }, p.id)} />
              <p className="mt-2 text-[11px] text-zinc-500">
                Price change: new AutoPay users get the new price. Old AutoPay users stay on their old price until they cancel and join again.
              </p>
            </div>
          )}
        </Card>
      ))}
      {!plans.length && !tableError && (
        <p className="text-xs text-zinc-500">
          <Plus className="mr-1 inline h-3 w-3" /> No plans yet — the website uses the backup price from Settings.
        </p>
      )}
    </div>
  );
}
