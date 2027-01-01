'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ExternalLink, RotateCcw, XCircle, Trash2, Search } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Select, Notice, Loading, StatusBadge, fmtDate } from '@/components/admin/ui';

function ReelsInner() {
  const params = useSearchParams();
  const [status, setStatus] = useState(params.get('status') || 'all');
  const [q, setQ] = useState('');
  const [posts, setPosts] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const { ok, data } = await adminApi(`/api/admin/reels?${new URLSearchParams({ status, q })}`);
    if (ok) {
      setPosts(data.posts);
      setSelected(new Set());
    } else setMsg({ type: 'error', text: data.error });
  }, [status, q]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  async function act(action, ids) {
    if (!ids.length) return;
    if (action === 'delete' && !confirm(`Delete ${ids.length} reel(s) permanently?`)) return;
    setBusy(action);
    const { ok, data } = await adminApi('/api/admin/reels/action', { method: 'POST', body: { action, ids } });
    setBusy('');
    setMsg(
      ok
        ? { type: 'success', text: `${data.done} reel(s) updated${data.skipped ? `, ${data.skipped} skipped (not allowed in their status or video already removed)` : ''}.` }
        : { type: 'error', text: data.error }
    );
    if (ok) load();
  }

  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const ids = [...selected];

  return (
    <>
      <PageTitle title="Reels" subtitle="All reels of all users — retry failed, cancel queued, delete" />
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by @instagram username" className="pl-9" />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All status</option>
            <option value="queued">Queued</option>
            <option value="processing">Processing</option>
            <option value="published">Published</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
        {ids.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-zinc-400">{ids.length} selected:</span>
            <Btn variant="success" loading={busy === 'retry'} onClick={() => act('retry', ids)}>
              <RotateCcw className="h-3 w-3" /> Retry
            </Btn>
            <Btn loading={busy === 'cancel'} onClick={() => act('cancel', ids)}>
              <XCircle className="h-3 w-3" /> Cancel
            </Btn>
            <Btn variant="danger" loading={busy === 'delete'} onClick={() => act('delete', ids)}>
              <Trash2 className="h-3 w-3" /> Delete
            </Btn>
          </div>
        )}
      </Card>

      {!posts ? (
        <Loading />
      ) : (
        <Card
          title={`${posts.length} reel(s)`}
          right={
            posts.length > 0 && (
              <button
                className="text-xs text-pink-500 hover:underline"
                onClick={() => setSelected(selected.size === posts.length ? new Set() : new Set(posts.map((p) => p.id)))}
              >
                {selected.size === posts.length ? 'Clear selection' : 'Select all'}
              </button>
            )
          }
        >
          <div className="space-y-2">
            {posts.map((p) => (
              <div key={p.id} className="flex items-start gap-3 rounded-xl border border-zinc-800 p-3">
                <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} className="mt-1 h-4 w-4 accent-pink-500" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{p.caption || '(No caption)'}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    <StatusBadge status={p.status} />
                    {p.ig_username && <span className="text-pink-500">@{p.ig_username}</span>}
                    <span>Created {fmtDate(p.created_at, true)}</span>
                    {p.status === 'queued' && <span>Scheduled {fmtDate(p.scheduled_at, true)}</span>}
                    <span>👁 {p.views_count || 0}</span>
                    <span>❤ {p.likes_count || 0}</span>
                    <span>💬 {p.comments_count || 0}</span>
                    {p.attempts ? <span>Attempts {p.attempts}</span> : null}
                  </div>
                  {p.error_message && p.status !== 'published' && <p className="mt-1 text-[11px] text-red-500">{p.error_message}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  {p.permalink && (
                    <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-pink-500 hover:underline">
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {p.status === 'failed' && (
                    <Btn variant="success" onClick={() => act('retry', [p.id])}>
                      Retry
                    </Btn>
                  )}
                  {p.status === 'queued' && <Btn onClick={() => act('cancel', [p.id])}>Cancel</Btn>}
                </div>
              </div>
            ))}
            {!posts.length && <p className="py-6 text-center text-xs text-zinc-500">No reels found.</p>}
          </div>
        </Card>
      )}
    </>
  );
}

export default function AdminReels() {
  return (
    <Suspense fallback={<Loading />}>
      <ReelsInner />
    </Suspense>
  );
}
