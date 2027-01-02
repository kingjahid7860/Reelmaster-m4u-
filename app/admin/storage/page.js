'use client';

import { useCallback, useEffect, useState } from 'react';
import { HardDrive, RefreshCw, Sparkles, Trash2, Eraser, AlertTriangle } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Notice, Loading, Stat } from '@/components/admin/ui';

const ACTIONS = {
  clean: {
    title: 'Clean storage (safe)',
    text: 'जिन videos की अब ज़रूरत नहीं है (published / cancelled / कहीं use नहीं), वो सब delete। Queue में रुकी reels चलती रहेंगी।',
    confirm: 'Extra videos delete करें? Queue वाली reels पर असर नहीं पड़ेगा।',
    variant: 'primary',
    icon: Sparkles,
  },
  delete_videos: {
    title: 'Delete ALL videos',
    text: 'Storage से हर video delete। जो reels अभी queue में हैं (gallery से upload वाली) वो cancel हो जाएँगी। Published links बने रहेंगे।',
    confirm: 'सारे videos delete करें? Queue में रुकी reels cancel हो जाएँगी।',
    variant: 'danger',
    icon: Trash2,
  },
  clear_history: {
    title: 'Clear reel history',
    text: 'Published, failed और cancelled reels की सारी rows database से delete। Queue वाली reels बनी रहेंगी।',
    confirm: 'Published / failed / cancelled reels की history delete करें?',
    variant: 'danger',
    icon: Eraser,
  },
  delete_all: {
    title: 'Delete EVERYTHING (1 click reset)',
    text: 'सारे videos + reels की सारी rows (queue, published, failed सब) delete। Users, plans, payments नहीं हटेंगे।',
    variant: 'danger',
    icon: AlertTriangle,
  },
};

export default function AdminStorage() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { ok, data: d } = await adminApi('/api/admin/storage');
    setLoading(false);
    if (ok) setData(d);
    else setMsg({ type: 'error', text: d.error });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function run(action) {
    const a = ACTIONS[action];
    const body = { action };
    if (action === 'delete_all') {
      const typed = window.prompt('सब कुछ delete होगा। Confirm करने के लिए DELETE लिखें:', '');
      if (typed === null) return;
      if (typed.trim() !== 'DELETE') {
        setMsg({ type: 'error', text: 'Cancelled – DELETE नहीं लिखा गया।' });
        return;
      }
      body.confirm = 'DELETE';
    } else if (!window.confirm(a.confirm)) {
      return;
    }
    setBusy(action);
    const { ok, data: d } = await adminApi('/api/admin/storage', { method: 'POST', body });
    setBusy('');
    if (!ok) return setMsg({ type: 'error', text: d.error });
    setMsg({ type: 'success', text: `${a.title}: ${d.removedFiles} videos deleted, ${d.rows} reels updated/removed.` });
    load();
  }

  if (!data) {
    return (
      <>
        <PageTitle title="Storage cleanup" subtitle="Videos और reels data एक click में delete करें" />
        <Notice msg={msg} onClose={() => setMsg(null)} />
        {!msg && <Loading />}
      </>
    );
  }

  const c = data.counts || {};
  return (
    <>
      <PageTitle title="Storage cleanup" subtitle="Published reel का सिर्फ Instagram link रहता है, video अपने आप delete होता है">
        <Btn onClick={load} loading={loading}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Btn>
      </PageTitle>
      <Notice msg={msg} onClose={() => setMsg(null)} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Reel rows" value={data.totalRows} icon={HardDrive} />
        <Stat label="In queue" value={(c.queued || 0) + (c.processing || 0) + (c.publishing || 0)} tone="text-sky-500" />
        <Stat label="Published" value={c.published || 0} tone="text-emerald-500" />
        <Stat label="Failed" value={c.failed || 0} tone="text-red-500" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {data.targets.map((t) => (
          <Card key={t.key} title={t.label}>
            {t.error ? (
              <p className="text-xs text-red-500">Could not read storage: {t.error}</p>
            ) : (
              <div className="space-y-1 text-xs">
                <p>
                  Stored videos: <b>{t.files}</b> ({t.usedMB} MB)
                </p>
                <p>
                  Not needed any more: <b className={t.extraFiles ? 'text-amber-500' : ''}>{t.extraFiles}</b> ({t.extraMB} MB)
                </p>
              </div>
            )}
          </Card>
        ))}
      </div>
      <p className="text-xs text-zinc-400">
        Queue / failed reels के लिए ज़रूरी videos: <b>{data.neededFiles}</b> · Website पर दिखने वाला storage: <b>{data.trackedMB} MB</b>
      </p>

      <div className="grid gap-3 lg:grid-cols-2">
        {Object.entries(ACTIONS).map(([key, a]) => {
          const Icon = a.icon;
          return (
            <Card key={key}>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon className={`h-4 w-4 ${a.variant === 'danger' ? 'text-red-500' : 'text-pink-500'}`} /> {a.title}
              </p>
              <p className="mt-1 text-xs text-zinc-400">{a.text}</p>
              <Btn variant={a.variant} loading={busy === key} disabled={Boolean(busy)} onClick={() => run(key)} className="mt-3">
                {a.title}
              </Btn>
            </Card>
          );
        })}
      </div>
    </>
  );
}
