'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Crown, Ban, CheckCircle2, ExternalLink, XCircle } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Notice, Loading, StatusBadge, fmtDate, inr } from '@/components/admin/ui';

export default function AdminUserDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [days, setDays] = useState(30);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const { ok, data: d } = await adminApi(`/api/admin/users/${id}`);
    if (ok) setData(d);
    else setMsg({ type: 'error', text: d.error });
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(action, extra = {}) {
    if (action === 'premium_remove' && !confirm('Remove premium?')) return;
    if (action === 'block' && !confirm('Block this user? Their queued reels will be cancelled.')) return;
    setBusy(action + (extra.igUserId || ''));
    const { ok, data: d } = await adminApi('/api/admin/users/action', {
      method: 'POST',
      body: { userId: id, action, days, reason, ...extra },
    });
    setBusy('');
    setMsg(ok ? { type: 'success', text: 'Saved.' } : { type: 'error', text: d.error });
    if (ok) load();
  }

  if (!data) return msg ? <Notice msg={msg} /> : <Loading />;
  const { user, accounts, posts, payments, logs } = data;
  const now = new Date();

  return (
    <>
      <Link href="/admin/users" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:underline">
        <ArrowLeft className="h-3 w-3" /> All users
      </Link>
      <PageTitle title={user.email || 'User'} subtitle={user.name || user.id}>
        {user.blocked ? (
          <Btn variant="success" loading={busy === 'unblock'} onClick={() => act('unblock')}>
            <CheckCircle2 className="h-3.5 w-3.5" /> Unblock user
          </Btn>
        ) : null}
      </PageTitle>
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Profile">
          <dl className="grid grid-cols-2 gap-y-2 text-xs">
            <dt className="text-zinc-400">Login method</dt>
            <dd className="capitalize">{user.providers.join(', ')}</dd>
            <dt className="text-zinc-400">Email confirmed</dt>
            <dd>{user.confirmed ? 'Yes' : 'No'}</dd>
            <dt className="text-zinc-400">Joined</dt>
            <dd>{fmtDate(user.created_at, true)}</dd>
            <dt className="text-zinc-400">Last login</dt>
            <dd>{fmtDate(user.last_sign_in_at, true)}</dd>
            <dt className="text-zinc-400">Status</dt>
            <dd>
              {user.blocked ? (
                <span className="font-semibold text-red-500">
                  Blocked {fmtDate(user.blockedAt)} {user.blockReason ? `— ${user.blockReason}` : ''}
                </span>
              ) : (
                <span className="text-emerald-500">Active</span>
              )}
            </dd>
          </dl>
        </Card>

        <Card title="Controls">
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-xs text-zinc-400">Give premium to all Instagram accounts of this user</p>
              <div className="flex flex-wrap gap-2">
                {[7, 30, 90, 365].map((d) => (
                  <Btn key={d} variant={days === d ? 'primary' : 'default'} onClick={() => setDays(d)}>
                    {d} days
                  </Btn>
                ))}
                <Input
                  type="number"
                  min={1}
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  className="!w-24"
                />
                <Btn variant="success" loading={busy === 'premium_add'} disabled={!accounts.length} onClick={() => act('premium_add')}>
                  <Crown className="h-3.5 w-3.5" /> Give premium
                </Btn>
                <Btn variant="danger" loading={busy === 'premium_remove'} disabled={!accounts.length} onClick={() => act('premium_remove')}>
                  <XCircle className="h-3.5 w-3.5" /> Remove premium
                </Btn>
              </div>
              {!accounts.length && <p className="mt-1 text-[11px] text-amber-500">No Instagram connected yet — premium works per Instagram account.</p>}
            </div>
            {!user.blocked && (
              <div>
                <p className="mb-1.5 text-xs text-zinc-400">Block user (they cannot upload; queued reels are cancelled)</p>
                <div className="flex gap-2">
                  <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" />
                  <Btn variant="danger" loading={busy === 'block'} onClick={() => act('block')}>
                    <Ban className="h-3.5 w-3.5" /> Block
                  </Btn>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card title={`Instagram accounts (${accounts.length})`}>
        <div className="space-y-2">
          {accounts.map((a) => {
            const premium = a.premium_until && new Date(a.premium_until) > now;
            return (
              <div key={a.ig_user_id} className="flex flex-col gap-2 rounded-xl border border-zinc-800 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  {a.profile_picture_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.profile_picture_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                  ) : (
                    <div className="h-9 w-9 rounded-full bg-zinc-800" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-pink-500">@{a.ig_username}</p>
                    <p className="text-[11px] text-zinc-500">
                      {premium ? <span className="text-amber-500">Premium till {fmtDate(a.premium_until)}</span> : 'Free'} · token till {fmtDate(a.token_expires_at)}
                    </p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Btn variant="success" loading={busy === 'premium_add' + a.ig_user_id} onClick={() => act('premium_add', { igUserId: a.ig_user_id })}>
                    +{days}d
                  </Btn>
                  {premium && (
                    <Btn variant="danger" loading={busy === 'premium_remove' + a.ig_user_id} onClick={() => act('premium_remove', { igUserId: a.ig_user_id })}>
                      Remove
                    </Btn>
                  )}
                </div>
              </div>
            );
          })}
          {!accounts.length && <p className="text-xs text-zinc-500">No Instagram accounts connected.</p>}
        </div>
      </Card>

      <Card title={`Reels (${posts.length})`}>
        <div className="space-y-2">
          {posts.map((p) => (
            <div key={p.id} className="flex flex-col gap-1 rounded-xl border border-zinc-800 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium">{p.caption || '(No caption)'}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                  <StatusBadge status={p.status} />
                  {p.ig_username && <span className="text-pink-500">@{p.ig_username}</span>}
                  <span>{fmtDate(p.created_at, true)}</span>
                  <span>👁 {p.views_count || 0}</span>
                  <span>❤ {p.likes_count || 0}</span>
                  <span>💬 {p.comments_count || 0}</span>
                </div>
                {p.status === 'failed' && p.error_message && <p className="mt-1 text-[11px] text-red-500">{p.error_message}</p>}
              </div>
              {p.permalink && (
                <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-pink-500 hover:underline">
                  Open <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ))}
          {!posts.length && <p className="text-xs text-zinc-500">No reels yet.</p>}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Payments (${payments.length})`}>
          <div className="space-y-2 text-xs">
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between rounded-lg border border-zinc-800 px-3 py-2">
                <span>
                  {inr(Number(p.amount_paise || 0) / 100)} · <span className="capitalize">{p.method || 'razorpay'}</span>
                  {p.premium_days ? ` · ${p.premium_days} days` : ''} {p.note ? `· ${p.note}` : ''}
                </span>
                <span className="text-zinc-400">{fmtDate(p.created_at)}</span>
              </div>
            ))}
            {!payments.length && <p className="text-zinc-500">No payments.</p>}
          </div>
        </Card>
        <Card title="Admin history for this user">
          <div className="space-y-2 text-xs">
            {logs.map((l, i) => (
              <div key={i} className="flex justify-between rounded-lg border border-zinc-800 px-3 py-2">
                <span className="capitalize">{l.action.replace(/_/g, ' ')} {l.details?.days ? `(${l.details.days} days)` : ''}</span>
                <span className="text-zinc-400">{fmtDate(l.created_at, true)}</span>
              </div>
            ))}
            {!logs.length && <p className="text-zinc-500">No admin actions yet.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
