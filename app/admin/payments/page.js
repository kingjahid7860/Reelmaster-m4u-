'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { adminApi, PageTitle, Card, Stat, Btn, Input, Notice, Loading, fmtDate, inr } from '@/components/admin/ui';

export default function AdminPayments() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState({ igUsername: '', amountInr: '', days: 30, note: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { ok, data: d } = await adminApi('/api/admin/payments');
    if (ok) setData(d);
    else setMsg({ type: 'error', text: d.error });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addManual(e) {
    e.preventDefault();
    setSaving(true);
    const { ok, data: d } = await adminApi('/api/admin/payments', { method: 'POST', body: form });
    setSaving(false);
    if (ok) {
      setMsg({ type: 'success', text: `Payment saved. Premium till ${fmtDate(d.premiumUntil)}.` });
      setForm({ igUsername: '', amountInr: '', days: 30, note: '' });
      load();
    } else setMsg({ type: 'error', text: d.error });
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <PageTitle title="Payments" subtitle="Razorpay payments and manual (UPI / cash) payments" />
      <Notice msg={msg} onClose={() => setMsg(null)} />

      {data && (
        <section className="grid grid-cols-2 gap-3">
          <Stat label="Paid payments" value={data.totals.count} />
          <Stat label="Total revenue" value={inr(data.totals.revenueInr)} tone="text-emerald-500" />
        </section>
      )}

      <Card title="Add manual payment (gives premium)">
        <form onSubmit={addManual} className="grid gap-2 sm:grid-cols-5">
          <Input placeholder="@instagram username" value={form.igUsername} onChange={set('igUsername')} className="sm:col-span-2" />
          <Input type="number" min={0} placeholder="Amount ₹" value={form.amountInr} onChange={set('amountInr')} />
          <Input type="number" min={1} placeholder="Days" value={form.days} onChange={set('days')} />
          <Btn type="submit" variant="primary" loading={saving} className="py-2">
            <Plus className="h-3.5 w-3.5" /> Save
          </Btn>
          <Input placeholder="Note (UPI ref, etc.) — optional" value={form.note} onChange={set('note')} className="sm:col-span-5" />
        </form>
      </Card>

      {!data ? (
        <Loading />
      ) : (
        <Card title="All payments">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Instagram</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 pr-3">Days</th>
                  <th className="py-2 pr-3">Reference / note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 text-zinc-400">{fmtDate(p.created_at, true)}</td>
                    <td className="py-2.5 pr-3 text-pink-500">{p.ig_username ? `@${p.ig_username}` : p.ig_user_id}</td>
                    <td className="py-2.5 pr-3 font-semibold text-emerald-500">{inr(Number(p.amount_paise || 0) / 100)}</td>
                    <td className="py-2.5 pr-3 capitalize">{p.method || 'razorpay'}</td>
                    <td className="py-2.5 pr-3">{p.premium_days || '—'}</td>
                    <td className="max-w-[220px] truncate py-2.5 pr-3 text-zinc-400">
                      {p.note || (String(p.razorpay_payment_id || '').startsWith('manual_') ? '—' : p.razorpay_payment_id)}
                    </td>
                  </tr>
                ))}
                {!data.payments.length && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-zinc-500">No payments yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
