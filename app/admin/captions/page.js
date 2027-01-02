'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Select, Notice, Loading } from '@/components/admin/ui';
import { CATEGORIES } from '@/lib/smartCaptions';

export default function AdminCaptions() {
  const [items, setItems] = useState(null);
  const [tableError, setTableError] = useState(null);
  const [form, setForm] = useState({ category: 'motivation', lang: 'hinglish', kind: 'line', lines: '' });
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const { ok, data } = await adminApi('/api/admin/captions');
    if (!ok) return setMsg({ type: 'error', text: data.error });
    setItems(data.items);
    setTableError(data.tableError || null);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => (items || []).filter((i) => filter === 'all' || i.category === filter), [items, filter]);

  async function add(e) {
    e.preventDefault();
    setBusy('add');
    const { ok, data } = await adminApi('/api/admin/captions', { method: 'POST', body: { ...form, action: 'add' } });
    setBusy('');
    if (!ok) return setMsg({ type: 'error', text: data.error });
    setMsg({ type: 'success', text: `${data.added} added. Users' Smart Caption Generator will use them.` });
    setForm((f) => ({ ...f, lines: '' }));
    load();
  }

  async function remove(id) {
    setBusy(id);
    await adminApi('/api/admin/captions', { method: 'POST', body: { action: 'delete', id } });
    setBusy('');
    load();
  }

  if (!items) return msg ? <Notice msg={msg} /> : <Loading />;

  return (
    <div className="space-y-5">
      <PageTitle title="Smart Captions" subtitle="Add your own caption lines and hashtags (no AI key needed). Every caption still gets 5 hashtags." />
      {tableError && <Notice msg={{ type: 'error', text: tableError }} />}
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card title="Add lines / hashtags">
        <form onSubmit={add} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
              {form.kind === 'hashtag' && <option value="all">All categories</option>}
              {Object.entries(CATEGORIES).map(([k, c]) => (
                <option key={k} value={k}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Select value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
              <option value="line">Caption lines</option>
              <option value="hashtag">Hashtags</option>
            </Select>
            {form.kind === 'line' && (
              <Select value={form.lang} onChange={(e) => setForm((f) => ({ ...f, lang: e.target.value }))}>
                <option value="hinglish">Hinglish</option>
                <option value="hindi">Hindi</option>
                <option value="english">English</option>
                <option value="all">All languages</option>
              </Select>
            )}
          </div>
          <textarea
            value={form.lines}
            onChange={(e) => setForm((f) => ({ ...f, lines: e.target.value }))}
            rows={5}
            placeholder={form.kind === 'hashtag' ? '#gymlover #fitnessgirl #homeworkout' : 'One caption line per row'}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
          />
          <Btn type="submit" variant="primary" loading={busy === 'add'}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Btn>
        </form>
      </Card>

      <Card
        title={`Your library (${shown.length})`}
        right={
          <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All</option>
            {Object.entries(CATEGORIES).map(([k, c]) => (
              <option key={k} value={k}>
                {c.label}
              </option>
            ))}
          </Select>
        }
      >
        <div className="space-y-1.5">
          {shown.map((i) => (
            <div key={i.id} className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800 px-3 py-2 text-xs">
              <span>
                <span className="mr-2 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {i.category} · {i.kind === 'hashtag' ? '#' : i.lang}
                </span>
                {i.text}
              </span>
              <Btn variant="danger" loading={busy === i.id} onClick={() => remove(i.id)}>
                <Trash2 className="h-3 w-3" />
              </Btn>
            </div>
          ))}
          {!shown.length && <p className="text-xs text-zinc-500">Nothing added yet — built-in lines are still used.</p>}
        </div>
      </Card>
    </div>
  );
}
