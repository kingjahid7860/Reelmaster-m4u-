'use client';

import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
  X,
  Film,
} from 'lucide-react';
import { api, formatNum } from '@/lib/client';

const FILTERS = [
  ['all', 'All'],
  ['scheduled', 'Scheduled'],
  ['processing', 'In progress'],
  ['published', 'Published'],
  ['failed', 'Failed'],
];

function groupOf(post) {
  if (post.status === 'published') return 'published';
  if (post.status === 'failed') return 'failed';
  if (post.status === 'queued' && post.scheduled_at && new Date(post.scheduled_at) > new Date())
    return 'scheduled';
  return 'processing';
}

const BADGE = {
  published: 'bg-emerald-500/15 text-emerald-300',
  failed: 'bg-red-500/15 text-red-300',
  scheduled: 'bg-sky-500/15 text-sky-300',
  processing: 'bg-amber-500/15 text-amber-300',
};

const LABEL = {
  published: 'published',
  failed: 'failed',
  scheduled: 'scheduled',
  processing: 'publishing…',
};

export default function PostsList({ posts, syncing, onRefresh, onChanged, onMessage }) {
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState([]);
  const [copiedKey, setCopiedKey] = useState('');
  const [busyId, setBusyId] = useState('');

  const counts = useMemo(() => {
    const c = { all: posts.length, scheduled: 0, processing: 0, published: 0, failed: 0 };
    posts.forEach((p) => c[groupOf(p)]++);
    return c;
  }, [posts]);

  const visible = filter === 'all' ? posts : posts.filter((p) => groupOf(p) === filter);
  // Selectable rows: reels with a link, plus finished rows that can be deleted from history
  const selectable = (p) => Boolean(p.permalink) || ['published', 'failed', 'cancelled'].includes(p.status);
  const linkPosts = visible.filter(selectable);
  const deletableSelected = posts.filter((p) => selected.includes(p.id) && ['published', 'failed', 'cancelled'].includes(p.status));
  const selectedLinks = posts
    .filter((p) => selected.includes(p.id) && p.permalink)
    .map((p, i) => `${i + 1}. ${p.permalink}`)
    .join('\n');

  async function copy(key, text) {
    if (!text) return;
    await navigator.clipboard.writeText(text).catch(() => null);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1600);
  }

  function toggle(id) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAll() {
    const allSelected = linkPosts.length > 0 && linkPosts.every((p) => selected.includes(p.id));
    setSelected(allSelected ? [] : linkPosts.map((p) => p.id));
  }

  async function share() {
    if (!selectedLinks) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Reelmaster m4u Links', text: selectedLinks });
        return;
      } catch {
        return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(selectedLinks)}`, '_blank');
  }

  async function retry(ids) {
    setBusyId(ids.length === 1 ? ids[0] : 'all');
    const { ok, data } = await api('/api/reels/retry', {
      method: 'POST',
      body: JSON.stringify(ids.length ? { ids } : { all: true }),
    });
    setBusyId('');
    if (!ok) onMessage({ type: 'error', text: data.error });
    else onMessage({ type: 'success', text: `${data.retried} reel(s) queue में वापस डाल दी गईं।` });
    onChanged();
  }

  async function deleteSelected() {
    if (!deletableSelected.length) return;
    const n = deletableSelected.length;
    if (!confirm(`${n} reel(s) history se delete karein? (Instagram par reel rahegi, sirf yahan se link hatega)`)) return;
    setBusyId('delete');
    const { ok, data } = await api('/api/reels/delete', {
      method: 'POST',
      body: JSON.stringify({ ids: deletableSelected.map((p) => p.id) }),
    });
    setBusyId('');
    if (!ok) {
      onMessage({ type: 'error', text: data.error });
      return;
    }
    setSelected([]);
    onMessage({ type: 'success', text: `${data.deleted} reel(s) history se delete ho gayi.` });
    onChanged();
  }

  async function cancel(id) {
    setBusyId(id);
    const { ok, data } = await api('/api/reels/cancel', { method: 'POST', body: JSON.stringify({ id }) });
    setBusyId('');
    if (!ok) onMessage({ type: 'error', text: data.error });
    onChanged();
  }

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">App-Uploaded Reels & Links (7 Days)</h2>
          <p className="text-xs text-zinc-400">
            Links auto-delete after 7 days. Tick items to copy, share on WhatsApp or delete from history.
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing stats…' : 'Refresh stats'}
        </button>
      </div>

      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
              filter === key
                ? 'bg-gradient-to-r from-pink-500 to-orange-400 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {label} {counts[key] > 0 && <span className="opacity-80">({counts[key]})</span>}
          </button>
        ))}
      </div>

      {(linkPosts.length > 0 || counts.failed > 0) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {linkPosts.length > 0 && (
            <>
              <button
                onClick={toggleAll}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700"
              >
                {linkPosts.every((p) => selected.includes(p.id)) ? 'Unselect All' : 'Select All'}
              </button>
              <button
                onClick={() => copy('selected', selectedLinks)}
                disabled={!selectedLinks}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                {copiedKey === 'selected' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy ({selected.length})
              </button>
              <button
                onClick={share}
                disabled={!selectedLinks}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share / WhatsApp
              </button>
              <button
                onClick={deleteSelected}
                disabled={!deletableSelected.length || busyId === 'delete'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-40"
              >
                <Trash2 className={`h-3.5 w-3.5 ${busyId === 'delete' ? 'animate-pulse' : ''}`} />
                Delete ({deletableSelected.length})
              </button>
            </>
          )}
          {counts.failed > 0 && (
            <button
              onClick={() => retry([])}
              disabled={busyId === 'all'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${busyId === 'all' ? 'animate-spin' : ''}`} />
              Retry all failed ({counts.failed})
            </button>
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-sm text-zinc-500">
          {filter === 'all' ? 'No Reels published from Reelmaster m4u yet.' : 'Nothing here.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {visible.map((post, index) => {
            const group = groupOf(post);
            return (
              <div
                key={post.id}
                className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 sm:flex-row sm:items-center sm:p-4"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selected.includes(post.id)}
                    disabled={!selectable(post)}
                    onChange={() => toggle(post.id)}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-pink-500 disabled:opacity-30"
                    aria-label="Select reel"
                  />
                  <div className="relative h-16 w-10 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                    {post.thumbnail_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={post.thumbnail_url}
                        alt=""
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Film className="h-4 w-4 text-zinc-600" />
                      </div>
                    )}
                    <span className="absolute left-0.5 top-0.5 rounded bg-black/60 px-1 text-[9px] font-bold text-white">
                      {index + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${BADGE[group]}`}>
                        {LABEL[group]}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        {group === 'scheduled' ? (
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="h-3 w-3" />
                            {new Date(post.scheduled_at).toLocaleString()}
                          </span>
                        ) : (
                          new Date(post.published_at || post.created_at).toLocaleString()
                        )}
                      </span>
                    </div>
                    <p className="line-clamp-2 break-words text-sm text-zinc-200">
                      {post.caption || '(No caption)'}
                    </p>
                    {post.status === 'failed' && post.error_message && (
                      <p className="mt-1 text-xs text-red-400">{post.error_message}</p>
                    )}
                    {post.permalink && (
                      <div className="mt-1.5 flex min-w-0 items-center gap-2">
                        <a
                          href={post.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-w-0 items-center gap-1 text-xs text-pink-400 hover:underline"
                        >
                          <span className="truncate">{post.permalink}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                        <button
                          onClick={() => copy(`p-${post.id}`, post.permalink)}
                          className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                        >
                          {copiedKey === `p-${post.id}` ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-3 pl-7 text-xs text-zinc-300 sm:pl-0">
                  {group === 'published' && (
                    <>
                      <span className="inline-flex items-center gap-1" title="Views">
                        <Eye className="h-3.5 w-3.5 text-zinc-400" />
                        {formatNum(post.views_count)}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Likes">
                        <Heart className="h-3.5 w-3.5 text-pink-400" />
                        {formatNum(post.likes_count)}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Comments">
                        <MessageCircle className="h-3.5 w-3.5 text-sky-400" />
                        {formatNum(post.comments_count)}
                      </span>
                    </>
                  )}
                  {group === 'failed' && post.can_retry && (
                    <button
                      onClick={() => retry([post.id])}
                      disabled={busyId === post.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 text-xs hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <RotateCcw className={`h-3.5 w-3.5 ${busyId === post.id ? 'animate-spin' : ''}`} />
                      Retry
                    </button>
                  )}
                  {(group === 'scheduled' || group === 'failed' || (post.status === 'queued' && group === 'processing')) && (
                    <button
                      onClick={() => cancel(post.id)}
                      disabled={busyId === post.id}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-500 hover:text-red-400 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      {group === 'failed' ? 'Remove' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
