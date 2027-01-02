'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Select, Notice, Loading, fmtDate } from '@/components/admin/ui';

const EMPTY = { code: '', kind: 'percent', value: 50, max_uses: '', expires_at: '', plan_id: '', note: '' };

export default function AdminCoupons() {
  const [coupons, setCoupons] = useState(null);
  const [plans, setPlans] = useState([]);
  const [tableError, setTableError] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([adminApi('/api/admin/coupons'), adminApi('/api/admin/plans')]);
    if (!c.ok) return setMsg({ type: 'error', text: c.data.error });
    setCoupons(c.data.coupons);
    setTableError(c.data.tableError || null);
    if (p.ok) setPlans(p.data.plans || []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function act(body, key) {
    setBusy(key);
    const { ok, data } = await adminApi('/api/admin/coupons', { method: 'POST', body });
    setBusy('');
    if (!ok) return setMsg({ type: 'error', text: data.error });
    setMsg({ type: 'success', text: 'Done.' });
    if (body.action === 'create') setForm(EMPTY);
    load();
  }

  if (!coupons) return msg ? <Notice msg={msg} /> : <Loading />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const planName = (id) => plans.find((p) => p.id === id)?.name || 'All plans';

  return (
    <div className="space-y-5">
      <PageTitle title="Coupons" subtitle="Discount codes users type before paying (applies to the first payment)" />
      {tableError && <Notice msg={{ type: 'error', text: tableError }} />}
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card title="Create coupon">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            act({ ...form, action: 'create' }, 'create');
          }}
          className="grid gap-3 sm:grid-cols-4"
        >
          <label className="block">
            <span className="text-xs font-semibold">Code</span>
            <Input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="NEW50" className="mt-1" required />
          </label>
          <label className="block">
            <span className="text-xs font-semibold">Type</span>
            <Select value={form.kind} onChange={set('kind')} className="mt-1 w-full">
              <option value="percent">% off</option>
              <option value="flat">₹ off</option>
            </Select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold">{form.kind === 'percent' ? 'Percent' : 'Rupees'}</span>
            <Input type="number" value={form.value} onChange={set('value')} className="mt-1" required />
          </label>
          <label className="block">
            <span className="text-xs font-semibold">Max uses</span>
            <Input type="number" value={form.max_uses} onChange={set('max_uses')} placeholder="empty = unlimited" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold">Expires on</span>
            <Input type="date" value={form.expires_at} onChange={set('expires_at')} className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold">Plan</span>
            <Select value={form.plan_id} onChange={set('plan_id')} className="mt-1 w-full">
              <option value="">All plans</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-semibold">Note (only for you)</span>
            <Input value={form.note} onChange={set('note')} placeholder="e.g. Instagram promo" className="mt-1" />
          </label>
          <div className="sm:col-span-4">
            <Btn type="submit" variant="primary" loading={busy === 'create'}>
              <Plus className="h-3.5 w-3.5" /> Create coupon
            </Btn>
          </div>
        </form>
      </Card>

      <Card title={`All coupons (${coupons.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr>
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Discount</th>
                <th className="py-2 pr-3">Used</th>
                <th className="py-2 pr-3">Expires</th>
                <th className="py-2 pr-3">Plan</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c.code} className="border-t border-zinc-800">
                  <td className="py-2 pr-3 font-mono font-semibold">{c.code}</td>
                  <td className="py-2 pr-3">{c.kind === 'flat' ? `₹${c.value} off` : `${c.value}% off`}</td>
                  <td className="py-2 pr-3">
                    {c.used_count}
                    {c.max_uses ? ` / ${c.max_uses}` : ''}
                  </td>
                  <td className="py-2 pr-3">{c.expires_at ? fmtDate(c.expires_at) : '—'}</td>
                  <td className="py-2 pr-3">{c.plan_id ? planName(c.plan_id) : 'All plans'}</td>
                  <td className="py-2 pr-3">{c.active ? <span className="text-emerald-500">Active</span> : <span className="text-zinc-500">Off</span>}</td>
                  <td className="flex gap-2 py-2">
                    <Btn loading={busy === `t${c.code}`} onClick={() => act({ action: 'toggle', code: c.code, active: !c.active }, `t${c.code}`)}>
                      {c.active ? 'Turn off' : 'Turn on'}
                    </Btn>
                    <Btn variant="danger" loading={busy === `d${c.code}`} onClick={() => confirm(`Delete ${c.code}?`) && act({ action: 'delete', code: c.code }, `d${c.code}`)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!coupons.length && <p className="py-4 text-center text-xs text-zinc-500">No coupons yet.</p>}
        </div>
      </Card>
    </div>
  );
}
