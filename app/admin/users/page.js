'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Crown, Ban, CheckCircle2 } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Select, Notice, Loading, fmtDate } from '@/components/admin/ui';

export default function AdminUsers() {
  const [users, setUsers] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ q, filter });
    const { ok, data } = await adminApi(`/api/admin/users?${params}`);
    if (ok) setUsers(data.users);
    else setMsg({ type: 'error', text: data.error });
  }, [q, filter]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  async function act(user, action, extra = {}) {
    if (action === 'block' && !confirm(`Block ${user.email}? Their queued reels will be cancelled.`)) return;
    let reason;
    if (action === 'block') reason = prompt('Reason (optional):') || '';
    setBusy(user.id + action);
    const { ok, data } = await adminApi('/api/admin/users/action', {
      method: 'POST',
      body: { userId: user.id, action, reason, ...extra },
    });
    setBusy('');
    setMsg(ok ? { type: 'success', text: 'Done.' } : { type: 'error', text: data.error });
    if (ok) load();
  }

  return (
    <>
      <PageTitle title="Users" subtitle="Search, give premium, block or unblock website users" />
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <Card>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email, name or @instagram" className="pl-9" />
          </div>
          <Select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All users</option>
            <option value="premium">Premium</option>
            <option value="free">Free</option>
            <option value="blocked">Blocked</option>
          </Select>
        </div>
      </Card>

      {!users ? (
        <Loading />
      ) : (
        <Card title={`${users.length} user(s)`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Instagram</th>
                  <th className="py-2 pr-3">Reels</th>
                  <th className="py-2 pr-3">Plan</th>
                  <th className="py-2 pr-3">Joined</th>
                  <th className="py-2 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {users.map((u) => (
                  <tr key={u.id} className={u.blocked ? 'opacity-70' : ''}>
                    <td className="py-2.5 pr-3">
                      <Link href={`/admin/users/${u.id}`} className="font-semibold text-zinc-100 hover:text-pink-500 hover:underline">
                        {u.email || '—'}
                      </Link>
                      <div className="text-[10px] capitalize text-zinc-500">
                        {u.providers.join(', ')} {!u.confirmed && <span className="text-amber-500">· not confirmed</span>}
                        {u.blocked && <span className="ml-1 font-semibold text-red-500">· BLOCKED</span>}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-pink-500">
                      {u.instagram.length ? u.instagram.map((n) => `@${n}`).join(', ') : <span className="text-zinc-500">—</span>}
                    </td>
                    <td className="py-2.5 pr-3">{u.reels}</td>
                    <td className="py-2.5 pr-3">
                      {u.premium ? (
                        <span className="text-amber-500">Premium till {fmtDate(u.premiumUntil)}</span>
                      ) : (
                        <span className="text-zinc-500">Free</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-zinc-400">{fmtDate(u.created_at)}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Btn
                          variant="success"
                          loading={busy === u.id + 'premium_add'}
                          disabled={!u.instagram.length}
                          title={u.instagram.length ? '' : 'No Instagram connected'}
                          onClick={() => act(u, 'premium_add', { days: 30 })}
                        >
                          <Crown className="h-3 w-3" /> +30d
                        </Btn>
                        {u.blocked ? (
                          <Btn loading={busy === u.id + 'unblock'} onClick={() => act(u, 'unblock')}>
                            <CheckCircle2 className="h-3 w-3" /> Unblock
                          </Btn>
                        ) : (
                          <Btn variant="danger" loading={busy === u.id + 'block'} onClick={() => act(u, 'block')}>
                            <Ban className="h-3 w-3" /> Block
                          </Btn>
                        )}
                        <Link href={`/admin/users/${u.id}`} className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs hover:bg-zinc-800">
                          Details
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-zinc-500">No users found.</td>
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
