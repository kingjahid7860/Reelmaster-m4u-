'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Notice, Loading, fmtDate } from '@/components/admin/ui';

export default function AdminSystem() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { ok, data: d } = await adminApi('/api/admin/system');
    setLoading(false);
    if (ok) setData(d);
    else setMsg({ type: 'error', text: d.error });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return msg ? <Notice msg={msg} /> : <Loading />;
  const pct = Math.min(100, Math.round((data.storage.usedMB / Math.max(1, data.storage.limitMB)) * 100));
  const run = data.workerLastRun;
  const minsAgo = run?.at ? Math.round((Date.now() - new Date(run.at).getTime()) / 60000) : null;

  return (
    <>
      <PageTitle title="System & Logs" subtitle="Health of storage, worker, Instagram logins and setup">
        <Btn onClick={load} loading={loading}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Btn>
      </PageTitle>
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Storage">
          <div className="h-3 overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full ${pct >= 85 ? 'bg-red-500' : 'bg-gradient-to-r from-pink-500 to-orange-400'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-zinc-400">
            {data.storage.usedMB} MB of {data.storage.limitMB} MB used ({pct}%). Published videos are removed automatically.
          </p>
        </Card>

        <Card title="Background worker (cron)">
          {run?.at ? (
            <p className="text-xs">
              Last run <b>{fmtDate(run.at, true)}</b> ({minsAgo} min ago) — published {run.published || 0}, failed {run.failed || 0}, synced {run.synced || 0}
            </p>
          ) : (
            <p className="text-xs text-amber-500">No cron run recorded yet. Check your cron-job.org job calls /api/cron/process?key=CRON_SECRET.</p>
          )}
          {minsAgo !== null && minsAgo > 30 && <p className="mt-1 text-xs text-amber-500">Worker has not run for over 30 minutes.</p>}
          <p className="mt-2 text-xs text-zinc-400">Reels stuck in processing for 30+ min: <b>{data.stuckReels}</b></p>
        </Card>

        <Card title="Setup check (Vercel variables)">
          <div className="grid grid-cols-2 gap-2 text-xs">
            {Object.entries(data.env).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5">
                {v ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <XCircle className="h-3.5 w-3.5 text-red-500" />}
                {k.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        </Card>

        <Card title={`Instagram logins expiring (${data.expiringTokens.length})`}>
          <div className="space-y-1.5 text-xs">
            {data.expiringTokens.map((t) => (
              <div key={t.ig_user_id} className="flex justify-between">
                <span className="text-pink-500">@{t.ig_username || t.ig_user_id}</span>
                <span className={t.expired ? 'font-semibold text-red-500' : 'text-amber-500'}>
                  {t.expired ? 'Expired' : 'Expires'} {fmtDate(t.token_expires_at)}
                </span>
              </div>
            ))}
            {!data.expiringTokens.length && <p className="text-zinc-500">All Instagram logins are fine.</p>}
          </div>
        </Card>
      </div>

      <Card title="Why reels failed (grouped)">
        <div className="space-y-1.5 text-xs">
          {data.failedReasons.map((r) => (
            <div key={r.reason} className="flex justify-between gap-3 rounded-lg border border-zinc-800 px-3 py-2">
              <span className="text-red-500">{r.reason}</span>
              <span className="shrink-0 font-semibold">{r.count}×</span>
            </div>
          ))}
          {!data.failedReasons.length && <p className="text-zinc-500">No failed reels. 🎉</p>}
        </div>
      </Card>

      <Card title="Admin activity log (last 100)">
        {!data.logsReady && <p className="mb-2 text-xs text-amber-500">Run supabase/admin.sql to turn on the activity log.</p>}
        <div className="space-y-1.5 text-xs">
          {data.logs.map((l, i) => (
            <div key={i} className="flex flex-col justify-between gap-1 rounded-lg border border-zinc-800 px-3 py-2 sm:flex-row">
              <span>
                <b className="capitalize">{l.action.replace(/_/g, ' ')}</b>
                {l.target ? <span className="text-zinc-400"> · {l.target}</span> : null}
                {l.details ? <span className="text-zinc-500"> · {JSON.stringify(l.details).slice(0, 120)}</span> : null}
              </span>
              <span className="shrink-0 text-zinc-400">{fmtDate(l.created_at, true)}</span>
            </div>
          ))}
          {data.logsReady && !data.logs.length && <p className="text-zinc-500">No activity yet.</p>}
        </div>
      </Card>
    </>
  );
}
