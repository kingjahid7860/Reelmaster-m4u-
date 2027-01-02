'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bot,
  Check,
  Crown,
  Loader2,
  MessageCircle,
  Pencil,
  Power,
  RefreshCw,
  Send,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/client';

const EMPTY_FORM = { keyword: '', matchMode: 'contains', dmMessage: '', replyEnabled: true, replyMessage: 'DM check karo 📩' };

function timeAgo(d) {
  if (!d) return '';
  const s = Math.max(1, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function limitText(l) {
  if (!l) return '';
  if (l.limit === null) return `${l.planName}: Unlimited reels`;
  if (l.period === 'total') return `Free: ${l.used}/${l.limit} reels active`;
  return `${l.planName}: ${l.used}/${l.limit} reels this month`;
}

export default function CommentAutomationPage() {
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState(null);
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [editor, setEditor] = useState(null); // { id?, media, form }
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    const { ok, status, data: d } = await api('/api/automation');
    setLoading(false);
    if (status === 401) {
      setFatal(d.error || 'Please login and connect Instagram first.');
      return;
    }
    if (!ok) {
      setFatal(d.error || 'Could not load automations.');
      return;
    }
    setFatal(null);
    setData(d);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (msg?.type !== 'success') return undefined;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  const automations = data?.automations || [];
  const byMedia = new Map(automations.map((a) => [a.media_id, a]));
  const limits = data?.limits;
  const atLimit = limits && limits.remaining !== null && limits.remaining <= 0;

  function openNew(media) {
    setEditor({ media, form: { ...EMPTY_FORM } });
  }

  function openEdit(a) {
    setEditor({
      id: a.id,
      media: { id: a.media_id, caption: a.media_caption, thumbnail: a.media_thumbnail, permalink: a.media_permalink },
      form: {
        keyword: a.keyword || '',
        matchMode: a.match_mode || 'contains',
        dmMessage: a.dm_message || '',
        replyEnabled: Boolean(a.reply_enabled),
        replyMessage: a.reply_message || '',
      },
    });
  }

  async function save(e) {
    e.preventDefault();
    if (!editor) return;
    setSaving(true);
    const body = editor.id
      ? { action: 'update', id: editor.id, ...editor.form }
      : {
          action: 'create',
          mediaId: editor.media.id,
          mediaCaption: editor.media.caption,
          permalink: editor.media.permalink,
          thumbnail: editor.media.thumbnail,
          ...editor.form,
        };
    const { ok, data: d } = await api('/api/automation', { method: 'POST', body: JSON.stringify(body) });
    setSaving(false);
    if (!ok) {
      setMsg({ type: 'error', text: d.error, upgrade: d.code === 'AUTOMATION_LIMIT' });
      return;
    }
    setEditor(null);
    setMsg({ type: 'success', text: editor.id ? 'Automation updated.' : 'Automation on! Matching comments get a DM automatically.' });
    load();
  }

  async function act(body, id, okText) {
    setBusyId(id);
    const { ok, data: d } = await api('/api/automation', { method: 'POST', body: JSON.stringify(body) });
    setBusyId('');
    if (!ok) {
      setMsg({ type: 'error', text: d.error, upgrade: d.code === 'AUTOMATION_LIMIT' });
      return;
    }
    setMsg({ type: 'success', text: okText });
    load();
  }

  const setForm = (k, v) => setEditor((x) => ({ ...x, form: { ...x.form, [k]: v } }));

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link
            href="/"
            aria-label="Back"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-500 to-orange-400">
              <Bot className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold">Comment-to-DM</h1>
              {limits && <p className="truncate text-xs text-zinc-400">{limitText(limits)}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              load();
            }}
            aria-label="Refresh"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {msg && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          <div
            role={msg.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-2xl ${
              msg.type === 'error' ? 'bg-red-600' : 'bg-emerald-600'
            }`}
          >
            {msg.type === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span className="min-w-0 flex-1 break-words">
              {msg.text}
              {msg.upgrade && (
                <Link href="/premium" className="ml-1 font-bold underline">
                  Upgrade
                </Link>
              )}
            </span>
            <button onClick={() => setMsg(null)} aria-label="Close" className="shrink-0 text-white/80">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {loading && !data ? (
          <div className="flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-16">
            <Loader2 className="h-6 w-6 animate-spin text-pink-400" />
          </div>
        ) : fatal ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-300">{fatal}</p>
            <a
              href="/api/auth/instagram"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Connect Instagram
            </a>
          </section>
        ) : (
          <>
            {/* How it works + plan */}
            <section className="rounded-2xl border border-pink-500/30 bg-gradient-to-br from-pink-500/10 via-zinc-900/60 to-orange-500/10 p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Zap className="h-4 w-4 text-amber-300" /> Koi comment kare "LINK" → usko turant DM
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Reel chunein, trigger keyword aur DM message likhein. Matching comment aate hi DM (aur chaho to public reply) apne aap
                jayega. Fail hua to Auto-Retry Queue dobara bhejegi.
              </p>
              {limits && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-zinc-900 px-2.5 py-1 font-semibold">{limitText(limits)}</span>
                  {limits.tier !== 'pro' && (
                    <Link
                      href="/premium"
                      className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1 font-bold text-white"
                    >
                      <Crown className="h-3 w-3" /> {limits.tier === 'free' ? 'Basic ₹199: 50 reels/month' : 'Pro ₹399: Unlimited'}
                    </Link>
                  )}
                </div>
              )}
              {!data.pageConnected && (
                <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  DM bhejne ke liye Instagram account ek Facebook Page se linked hona chahiye.{' '}
                  <a href="/api/auth/instagram" className="font-semibold underline">
                    Reconnect Instagram
                  </a>{' '}
                  karke Page allow karein.
                </p>
              )}
            </section>

            {/* Active automations */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <h2 className="text-sm font-semibold">Your automations ({automations.length})</h2>
              {!automations.length ? (
                <p className="mt-2 text-xs text-zinc-500">Abhi koi automation nahi. Neeche se ek Reel chunein.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {automations.map((a) => (
                    <div key={a.id} className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                      {a.media_thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={a.media_thumbnail} alt="" className="h-16 w-12 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <div className="h-16 w-12 shrink-0 rounded-lg bg-zinc-800" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              a.active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-700/40 text-zinc-400'
                            }`}
                          >
                            {a.active ? 'ON' : 'OFF'}
                          </span>
                          <span className="truncate text-xs font-semibold">
                            {a.match_mode === 'any' ? 'Any comment' : `${a.match_mode === 'exact' ? 'Exactly' : 'Contains'} "${a.keyword}"`}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{a.dm_message}</p>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          <Send className="mr-0.5 inline h-3 w-3" /> {a.stats.sent} sent
                          {a.stats.retrying ? ` · ${a.stats.retrying} retrying` : ''}
                          {a.stats.failed ? ` · ${a.stats.failed} failed` : ''} · 30 days
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        <button
                          type="button"
                          title={a.active ? 'Turn off' : 'Turn on'}
                          disabled={busyId === a.id}
                          onClick={() =>
                            act({ action: 'toggle', id: a.id, active: !a.active }, a.id, a.active ? 'Automation off.' : 'Automation on.')
                          }
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                            a.active ? 'border-emerald-500/40 text-emerald-400' : 'border-zinc-700 text-zinc-400'
                          }`}
                        >
                          {busyId === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => openEdit(a)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 text-zinc-300"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => confirm('Delete this automation?') && act({ action: 'delete', id: a.id }, a.id, 'Automation deleted.')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/40 text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Reels to pick */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <h2 className="text-sm font-semibold">Reel chunein</h2>
              {data.mediaError && <p className="mt-1 text-[11px] text-amber-300">Instagram se list nahi aayi ({data.mediaError}) — app ke reels dikha rahe hain.</p>}
              {!data.media.length ? (
                <p className="mt-2 text-xs text-zinc-500">Koi reel nahi mila. Pehle ek reel publish karein.</p>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {data.media.map((m) => {
                    const has = byMedia.get(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => (has ? openEdit(has) : openNew(m))}
                        disabled={!has && atLimit}
                        className="group relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 text-left disabled:opacity-50"
                      >
                        {m.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.thumbnail} alt="" className="aspect-[9/16] w-full object-cover" />
                        ) : (
                          <div className="aspect-[9/16] w-full bg-zinc-800" />
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-1.5">
                          <p className="line-clamp-2 text-[10px] text-zinc-200">{m.caption || 'No caption'}</p>
                          <p className="text-[10px] text-zinc-400">
                            <MessageCircle className="mr-0.5 inline h-3 w-3" />
                            {m.comments}
                          </p>
                        </div>
                        {has && (
                          <span className="absolute right-1 top-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            {has.active ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {atLimit && (
                <p className="mt-3 text-xs text-amber-300">
                  Limit poori ho gayi.{' '}
                  <Link href="/premium" className="font-semibold underline">
                    Upgrade karein
                  </Link>{' '}
                  ya koi automation off karein.
                </p>
              )}
            </section>

            {/* Recent DMs */}
            {Boolean(data.recentLog?.length) && (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <h2 className="text-sm font-semibold">Recent DMs</h2>
                <div className="mt-2 divide-y divide-zinc-800">
                  {data.recentLog.map((l, i) => (
                    <div key={i} className="flex items-start gap-2 py-2 text-xs">
                      {l.status === 'sent' ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : l.status === 'failed' ? (
                        <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                      ) : (
                        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate">
                          <span className="font-semibold">@{l.commenter_username || 'user'}</span>{' '}
                          <span className="text-zinc-400">"{l.comment_text}"</span>
                        </p>
                        {l.error && l.status !== 'sent' && <p className="truncate text-[11px] text-red-400">{l.error}</p>}
                      </div>
                      <span className="shrink-0 text-[10px] text-zinc-500">{timeAgo(l.created_at)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Editor sheet */}
      {editor && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={() => !saving && setEditor(null)}>
          <form
            onSubmit={save}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl border border-zinc-800 bg-zinc-900 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:rounded-2xl"
          >
            <div className="flex items-center gap-3">
              {editor.media.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={editor.media.thumbnail} alt="" className="h-14 w-10 shrink-0 rounded-md object-cover" />
              ) : (
                <div className="h-14 w-10 shrink-0 rounded-md bg-zinc-800" />
              )}
              <p className="line-clamp-2 flex-1 text-xs text-zinc-400">{editor.media.caption || 'Reel'}</p>
              <button type="button" onClick={() => setEditor(null)} aria-label="Close" className="text-zinc-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <p className="text-xs font-semibold">Kab DM bhejein?</p>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {[
                  ['contains', 'Keyword hai'],
                  ['exact', 'Exactly keyword'],
                  ['any', 'Har comment'],
                ].map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setForm('matchMode', v)}
                    className={`rounded-lg border px-2 py-1.5 text-xs ${
                      editor.form.matchMode === v ? 'border-pink-500 bg-pink-500/10 text-pink-300' : 'border-zinc-700 text-zinc-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {editor.form.matchMode !== 'any' && (
              <label className="block">
                <span className="text-xs font-semibold">Trigger keyword(s)</span>
                <input
                  value={editor.form.keyword}
                  onChange={(e) => setForm('keyword', e.target.value)}
                  placeholder="LINK, price, info"
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
                />
                <span className="text-[11px] text-zinc-500">Comma se kai keywords. Capital/small letter farak nahi padta.</span>
              </label>
            )}

            <label className="block">
              <span className="text-xs font-semibold">DM message</span>
              <textarea
                value={editor.form.dmMessage}
                onChange={(e) => setForm('dmMessage', e.target.value)}
                rows={4}
                maxLength={1000}
                placeholder="Hi {username}! Yeh raha aapka link: https://..."
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
              />
              <span className="text-[11px] text-zinc-500">{'{username}'} likhne par commenter ka naam aa jayega.</span>
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editor.form.replyEnabled}
                onChange={(e) => setForm('replyEnabled', e.target.checked)}
                className="h-4 w-4 accent-pink-500"
              />
              Comment par public reply bhi karein
            </label>
            {editor.form.replyEnabled && (
              <input
                value={editor.form.replyMessage}
                onChange={(e) => setForm('replyMessage', e.target.value)}
                maxLength={300}
                placeholder="DM check karo 📩"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
              />
            )}

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              {editor.id ? 'Save changes' : 'Turn on automation'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
