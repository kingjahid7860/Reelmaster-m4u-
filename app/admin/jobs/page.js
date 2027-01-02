'use client';

import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Play, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Select, Notice, Loading, fmtDate, Stat } from '@/components/admin/ui';

const JOB_TONE = {
  pending: 'bg-sky-500/15 text-sky-500',
  retrying: 'bg-amber-500/15 text-amber-500',
  failed_permanently: 'bg-red-500/15 text-red-500',
};
const TOKEN_TONE = {
  active: 'bg-emerald-500/15 text-emerald-500',
  cooldown: 'bg-amber-500/15 text-amber-500',
  invalid: 'bg-red-500/15 text-red-500',
};

function Badge({ text, tone }) {
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone || 'bg-zinc-500/15 text-zinc-400'}`}>{text}</span>;
}

export default function AdminJobs() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState({ status: '', type: '' });
  const [tokenForm, setTokenForm] = useState({ igUserId: '', token: '', label: '', kind: 'extra' });

  const load = useCallback(async () => {
    const q = new URLSearchParams(filter).toString();
    const { ok, data: d } = await adminApi(`/api/admin/jobs?${q}`);
    if (!ok) return setMsg({ type: 'error', text: d.error });
    setData(d);
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(body, key, okText) {
    setBusy(key);
    const { ok, data: d } = await adminApi('/api/admin/jobs', { method: 'POST', body });
    setBusy('');
    if (!ok) return setMsg({ type: 'error', text: d.error });
    setMsg({ type: 'success', text: okText + (d.summary ? ` ${JSON.stringify(d.summary)}` : '') });
    load();
  }

  if (!data) return msg ? <Notice msg={msg} /> : <Loading />;
  const counts = data.counts || {};
  const tokens = data.pool?.tokens || [];

  return (
    <div className="space-y-5">
      <PageTitle title="Jobs & Tokens" subtitle="Failed jobs (separate Supabase project) · Auto-Retry Queue · Token Rotation Pool">
        <Btn onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Btn>
        <Btn variant="primary" loading={busy === 'run'} onClick={() => act({ action: 'run_now' }, 'run', 'Auto-Retry Queue ran.')}>
          <Play className="h-3.5 w-3.5" /> Run retry queue now
        </Btn>
      </PageTitle>
      <Notice msg={msg} onClose={() => setMsg(null)} />

      {!data.failedJobsEnabled && (
        <Notice
          msg={{
            type: 'error',
            text: 'Failed Jobs database is not set. Add FAILED_JOBS_SUPABASE_URL and FAILED_JOBS_SUPABASE_SERVICE_ROLE_KEY on Vercel and run supabase/failed-jobs.sql in that (3rd) Supabase project. Until then failed reels retry inside the main database (old way).',
          }}
        />
      )}
      {data.tableError && <Notice msg={{ type: 'error', text: data.tableError }} />}

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Pending retry" value={counts.pending ?? 0} />
        <Stat label="Retrying now" value={counts.retrying ?? 0} />
        <Stat label="Failed permanently" value={counts.failed_permanently ?? 0} />
      </div>

      <Card
        title="Failed jobs"
        right={
          <div className="flex flex-wrap gap-2">
            <Select value={filter.type} onChange={(e) => setFilter((f) => ({ ...f, type: e.target.value }))}>
              <option value="">All types</option>
              <option value="reel_upload">Reel upload</option>
              <option value="comment_dm">Comment DM</option>
            </Select>
            <Select value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))}>
              <option value="">All status</option>
              <option value="pending">Pending</option>
              <option value="retrying">Retrying</option>
              <option value="failed_permanently">Failed permanently</option>
            </Select>
            <Btn
              variant="danger"
              loading={busy === 'clear'}
              onClick={() =>
                confirm('Delete all permanently failed jobs?') &&
                act({ action: 'clear', status: 'failed_permanently' }, 'clear', 'Permanently failed jobs deleted.')
              }
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear failed
            </Btn>
          </div>
        }
      >
        {!(data.jobs || []).length ? (
          <p className="text-sm text-zinc-500">No failed jobs. 🎉</p>
        ) : (
          <div className="space-y-2">
            {data.jobs.map((j) => (
              <div key={j.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge text={j.job_type} tone="bg-zinc-500/15 text-zinc-300" />
                  <Badge text={j.status} tone={JOB_TONE[j.status]} />
                  <span className="text-zinc-400">
                    try {j.retry_count}/{j.max_retries}
                  </span>
                  <span className="text-zinc-500">account {j.user_id}</span>
                  <span className="ml-auto text-zinc-500">
                    {j.next_retry_at ? `next: ${fmtDate(j.next_retry_at, true)}` : `updated: ${fmtDate(j.updated_at, true)}`}
                  </span>
                </div>
                <p className="mt-1.5 break-words text-red-400 [overflow-wrap:anywhere]">{j.error_message}</p>
                {j.payload?.caption && <p className="mt-1 truncate text-zinc-500">{j.payload.caption}</p>}
                {j.payload?.commenter_username && <p className="mt-1 text-zinc-500">to @{j.payload.commenter_username}</p>}
                <div className="mt-2 flex gap-2">
                  <Btn loading={busy === `r${j.id}`} onClick={() => act({ action: 'retry', id: j.id }, `r${j.id}`, 'Job will retry on the next worker run.')}>
                    <RotateCcw className="h-3.5 w-3.5" /> Retry now
                  </Btn>
                  <Btn variant="danger" loading={busy === `d${j.id}`} onClick={() => act({ action: 'delete', id: j.id }, `d${j.id}`, 'Job deleted.')}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Btn>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Token Rotation Pool"
        right={
          <Btn loading={busy === 'refresh'} onClick={() => act({ action: 'refresh_tokens' }, 'refresh', 'Tokens refreshed.')}>
            <RefreshCw className="h-3.5 w-3.5" /> Generate fresh Page tokens
          </Btn>
        }
      >
        {data.pool?.tableError && <Notice msg={{ type: 'error', text: data.pool.tableError }} />}
        <p className="mb-3 text-xs text-zinc-500">
          Every Instagram login adds its tokens here automatically. On a rate limit (429 / code 4, 17, 32, 613) the token cools down and the
          next active token continues the same job.
        </p>
        {!tokens.length ? (
          <p className="text-sm text-zinc-500">No tokens in the pool yet — they are added on the next Instagram login or API call.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-2">Account</th>
                  <th>Type</th>
                  <th>Token</th>
                  <th>Status</th>
                  <th>Used</th>
                  <th>Last used</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => (
                  <tr key={t.id} className="border-t border-zinc-800 align-top">
                    <td className="py-2">{t.ig_user_id}</td>
                    <td>
                      {t.token_kind}
                      {t.label ? <div className="text-zinc-500">{t.label}</div> : null}
                    </td>
                    <td className="font-mono">{t.preview}</td>
                    <td>
                      <Badge text={t.status} tone={TOKEN_TONE[t.status]} />
                      {t.status === 'cooldown' && t.cooldown_until && <div className="text-zinc-500">till {fmtDate(t.cooldown_until, true)}</div>}
                      {t.last_error && <div className="max-w-[220px] truncate text-red-400" title={t.last_error}>{t.last_error}</div>}
                    </td>
                    <td>{t.use_count || 0}</td>
                    <td>{fmtDate(t.last_used_at, true)}</td>
                    <td className="space-x-1 whitespace-nowrap text-right">
                      {t.status !== 'active' ? (
                        <Btn onClick={() => act({ action: 'token_status', id: t.id, status: 'active' }, `a${t.id}`, 'Token activated.')}>Activate</Btn>
                      ) : (
                        <Btn onClick={() => act({ action: 'token_status', id: t.id, status: 'invalid' }, `a${t.id}`, 'Token disabled.')}>Disable</Btn>
                      )}
                      <Btn variant="danger" onClick={() => confirm('Remove this token?') && act({ action: 'token_delete', id: t.id }, `x${t.id}`, 'Token removed.')}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Btn>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            act({ action: 'add_token', ...tokenForm }, 'add', 'Token added to the pool.').then(() =>
              setTokenForm((f) => ({ ...f, token: '', label: '' }))
            );
          }}
          className="mt-4 grid gap-2 border-t border-zinc-800 pt-4 sm:grid-cols-5"
        >
          <Input placeholder="Instagram account ID" value={tokenForm.igUserId} onChange={(e) => setTokenForm((f) => ({ ...f, igUserId: e.target.value }))} required />
          <Input
            placeholder="Access token"
            value={tokenForm.token}
            onChange={(e) => setTokenForm((f) => ({ ...f, token: e.target.value }))}
            className="sm:col-span-2"
            required
          />
          <Select value={tokenForm.kind} onChange={(e) => setTokenForm((f) => ({ ...f, kind: e.target.value }))}>
            <option value="extra">User / system token</option>
            <option value="page">Page token (DMs)</option>
          </Select>
          <Btn type="submit" variant="primary" loading={busy === 'add'}>
            <KeyRound className="h-3.5 w-3.5" /> Add token
          </Btn>
        </form>
      </Card>
    </div>
  );
}
