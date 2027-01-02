'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  FileSpreadsheet,
  Film,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import QueueItem from '@/components/QueueItem';
import TemplatesBar from '@/components/TemplatesBar';
import SmartCaptions from '@/components/SmartCaptions';
import { api, uploadWithProgress, keepScreenOn, parseCaptionsCsv, toLocalInputValue } from '@/lib/client';

const MAX_BATCH_SIZE = 50;

function newItem(file = null) {
  return {
    id: crypto.randomUUID(),
    file,
    previewUrl: file ? URL.createObjectURL(file) : '',
    fileName: file?.name || '',
    fileSize: file?.size || 0,
    storagePath: '',
    videoUrl: '',
    caption: '',
    thumbSec: 0,
    status: 'idle',
    progress: 0,
    error: '',
    postId: null,
    scheduledAt: null,
    permalink: '',
  };
}

function mapServerStatus(post) {
  if (!post) return null;
  if (post.status === 'published') return { status: 'published', progress: 100 };
  if (post.status === 'failed') return { status: 'failed', progress: 0, error: post.error_message || 'Publish failed.' };
  if (post.status === 'processing' || post.status === 'publishing')
    return { status: 'processing', progress: 85 };
  if (post.status === 'queued') {
    const future = post.scheduled_at && new Date(post.scheduled_at).getTime() > Date.now() + 5000;
    return future
      ? { status: 'scheduled', progress: 70, scheduledAt: post.scheduled_at }
      : { status: 'queued', progress: 70 };
  }
  return null;
}

export default function Uploader({ plan, storage, maxUploadMB, posts, onQueued, onMessage, onWorkerKick }) {
  const [queue, setQueue] = useState([]);
  const [running, setRunning] = useState(false);

  const [captionMode, setCaptionMode] = useState('single');
  const [singleCaption, setSingleCaption] = useState('');
  const [multipleCaptions, setMultipleCaptions] = useState(['', '', '']);
  const [bulkCaption, setBulkCaption] = useState('');
  const [firstComment, setFirstComment] = useState('');

  const [timing, setTiming] = useState('now'); // 'now' | 'schedule'
  const [scheduleAt, setScheduleAt] = useState(() => toLocalInputValue(Date.now() + 60 * 60 * 1000));
  const [gapMinutes, setGapMinutes] = useState(0);

  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const [copiedId, setCopiedId] = useState('');

  const csvInputRef = useRef(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;

  // Free object URLs when leaving the page
  useEffect(() => {
    return () => {
      queueRef.current.forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl));
    };
  }, []);

  // Follow server-side progress of queued reels
  useEffect(() => {
    if (!posts?.length) return;
    const byId = new Map(posts.map((p) => [p.id, p]));
    setQueue((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (!item.postId) return item;
        const post = byId.get(item.postId);
        const mapped = mapServerStatus(post);
        if (!mapped) return item;
        const permalink = post.permalink || item.permalink;
        if (
          mapped.status === item.status &&
          permalink === item.permalink &&
          (mapped.error || '') === (item.error || '')
        )
          return item;
        changed = true;
        return { ...item, ...mapped, error: mapped.error || '', permalink };
      });
      return changed ? next : prev;
    });
  }, [posts]);

  // Warn before closing / reloading the page while videos are uploading
  useEffect(() => {
    if (!running) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  function patchItem(id, patch) {
    setQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }

  function handleGallerySelect(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    const remaining = MAX_BATCH_SIZE - queue.length;
    if (remaining <= 0) {
      onMessage({ type: 'error', text: `एक बार में अधिकतम ${MAX_BATCH_SIZE} रील्स ही जोड़ सकते हैं।` });
      return;
    }

    const allowed = files.slice(0, remaining);
    if (files.length > remaining) {
      onMessage({
        type: 'error',
        text: `लिमिट ${MAX_BATCH_SIZE} रील्स की है, इसलिए सिर्फ पहले ${remaining} वीडियो जोड़े गए हैं।`,
      });
    }

    const tooBig = allowed.filter((f) => f.size > maxUploadMB * 1024 * 1024);
    const items = allowed.map((f) => {
      const item = newItem(f);
      if (f.size > maxUploadMB * 1024 * 1024) {
        item.status = 'failed';
        item.tooBig = true;
        item.error = `Video ${(f.size / 1024 / 1024).toFixed(1)} MB है — max ${maxUploadMB} MB allowed. Compress करके दोबारा चुनें।`;
      }
      return item;
    });
    if (tooBig.length) {
      onMessage({
        type: 'error',
        text: `${tooBig.length} video(s) ${maxUploadMB} MB से बड़ी हैं, वो upload नहीं होंगी।`,
      });
    }
    setQueue((prev) => [...prev, ...items]);
  }

  function addUrlRow() {
    if (queue.length >= MAX_BATCH_SIZE) {
      onMessage({ type: 'error', text: `एक बार में अधिकतम ${MAX_BATCH_SIZE} रील्स ही जोड़ सकते हैं।` });
      return;
    }
    setQueue((prev) => [...prev, newItem()]);
  }

  function removeRow(id) {
    setQueue((prev) => {
      const item = prev.find((i) => i.id === id);
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  }

  function moveRow(index, dir) {
    setQueue((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function dropRow(from, to) {
    if (from === null || to === null || from === to) return;
    setQueue((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  function clearFinished() {
    setQueue((prev) => {
      prev
        .filter((i) => ['published', 'scheduled', 'queued', 'processing'].includes(i.status))
        .forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl));
      return prev.filter((i) => !['published', 'scheduled', 'queued', 'processing'].includes(i.status));
    });
  }

  function clearAll() {
    queue.forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl));
    setQueue([]);
  }

  function applyBulkCaption() {
    const text = bulkCaption.trim();
    if (!text) return;
    setQueue((prev) =>
      prev.map((i) => (i.status === 'idle' || (i.status === 'failed' && !i.postId) ? { ...i, caption: text } : i))
    );
    onMessage({ type: 'success', text: 'Caption सभी रील्स पर लगा दिया गया।' });
  }

  function useTemplate(t) {
    if (t.kind === 'hashtags') {
      if (captionMode === 'single') {
        setSingleCaption((c) => (c.trim() ? `${c.trim()}\n\n${t.text}` : t.text));
      } else {
        setMultipleCaptions((prev) => prev.map((c) => (c.trim() ? `${c.trim()}\n\n${t.text}` : c)));
      }
    } else if (captionMode === 'single') {
      setSingleCaption(t.text);
    } else {
      setMultipleCaptions((prev) => {
        const emptyIndex = prev.findIndex((c) => !c.trim());
        if (emptyIndex >= 0) return prev.map((c, i) => (i === emptyIndex ? t.text : c));
        return [...prev, t.text];
      });
    }
  }

  async function handleCsv(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const captions = parseCaptionsCsv(text);
    if (!captions.length) {
      onMessage({ type: 'error', text: 'File में कोई caption नहीं मिला। हर line में एक caption लिखें।' });
      return;
    }
    setCaptionMode('multiple');
    setMultipleCaptions(captions.length >= 2 ? captions : [...captions, '']);
    onMessage({ type: 'success', text: `${captions.length} captions import हो गए (Multiple Captions mode)।` });
  }

  function resolveCaption(item, index, cleanMulti) {
    const own = item.caption.trim();
    if (own) return own;
    if (captionMode === 'single') return singleCaption.trim();
    if (cleanMulti.length) return cleanMulti[index % cleanMulti.length];
    return '';
  }

  async function waitForStorageSpace(size) {
    for (let attempt = 0; attempt < 40; attempt++) {
      await new Promise((r) => setTimeout(r, 5000));
      onWorkerKick?.();
      const { ok, data } = await api('/api/reels');
      if (ok && data.storage && data.storage.usedBytes + size <= data.storage.limitBytes) return true;
    }
    return false;
  }

  async function publishAll() {
    const failedOnServer = queue.filter((i) => i.status === 'failed' && i.postId);
    const targets = queue.filter(
      (i) => (i.file || i.videoUrl.trim()) && (i.status === 'idle' || (i.status === 'failed' && !i.postId))
    ).filter((i) => !i.tooBig);

    if (!targets.length && !failedOnServer.length) {
      onMessage({ type: 'error', text: 'पहले Gallery से video चुनें या video URL डालें।' });
      return;
    }

    const cleanMulti = multipleCaptions.map((c) => c.trim()).filter(Boolean);
    if (targets.some((item, i) => !resolveCaption(item, i, cleanMulti))) {
      onMessage({
        type: 'error',
        text:
          captionMode === 'single'
            ? 'कृपया पहले Single Caption बॉक्स में कैप्शन डालें (बिना कैप्शन अपलोड नहीं होगा)।'
            : 'कृपया Multiple Captions में कम से कम 1 कैप्शन डालें (बिना कैप्शन अपलोड नहीं होगा)।',
      });
      return;
    }

    if (targets.some((i) => !i.file && !/^https:\/\//i.test(i.videoUrl.trim()))) {
      onMessage({ type: 'error', text: 'Video URL https:// से शुरू होना चाहिए।' });
      return;
    }

    let baseTime = Date.now();
    if (timing === 'schedule') {
      const t = new Date(scheduleAt).getTime();
      if (!Number.isFinite(t) || t < Date.now() + 60 * 1000) {
        onMessage({ type: 'error', text: 'Schedule का समय अभी से कम से कम 1 मिनट बाद का चुनें।' });
        return;
      }
      baseTime = t;
    }

    if (plan && plan.remainingToday !== null && plan.remainingToday !== undefined && targets.length > plan.remainingToday) {
      onMessage({
        type: 'error',
        text: `${plan.planName || 'Free'} plan में आज सिर्फ ${plan.remainingToday} और reel(s) बची हैं। Plan upgrade करें या कम रील्स चुनें।`,
      });
      return;
    }

    if (plan && plan.remainingThisMonth !== null && plan.remainingThisMonth !== undefined && targets.length > plan.remainingThisMonth) {
      onMessage({
        type: 'error',
        text:
          plan.remainingThisMonth > 0
            ? `${plan.planName || 'Free'} plan में इस महीने सिर्फ ${plan.remainingThisMonth} और reel(s) बची हैं। Plan upgrade करें या कम रील्स चुनें।`
            : `${plan.planName || 'Free'} plan की इस महीने की ${plan.monthlyReelLimit} reels की limit पूरी हो गई। Premium लें।`,
      });
      return;
    }

    setRunning(true);
    onMessage(null);
    let wakeLock = await keepScreenOn();
    const relock = async () => {
      if (document.visibilityState === 'visible' && (!wakeLock || wakeLock.released)) wakeLock = await keepScreenOn();
    };
    document.addEventListener('visibilitychange', relock);

    // Server-side failures → one click retry
    if (failedOnServer.length) {
      const { ok, data } = await api('/api/reels/retry', {
        method: 'POST',
        body: JSON.stringify({ ids: failedOnServer.map((i) => i.postId) }),
      });
      if (ok) {
        failedOnServer.forEach((i) => patchItem(i.id, { status: 'queued', progress: 70, error: '' }));
      } else {
        onMessage({ type: 'error', text: data.error });
      }
    }

    const gapMs = Math.max(0, Number(gapMinutes) || 0) * 60 * 1000;

    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      const caption = resolveCaption(item, i, cleanMulti);
      const when = baseTime + i * gapMs;
      const scheduledAt = when > Date.now() + 5000 ? new Date(when).toISOString() : null;

      if (!item.caption.trim()) patchItem(item.id, { caption });

      try {
        let videoUrl = item.videoUrl.trim();
        let storagePath = item.storagePath || '';

        if (item.file && !storagePath) {
          patchItem(item.id, { status: 'uploading', progress: 0, error: '' });

          let signed = await api('/api/reels/upload-url', {
            method: 'POST',
            body: JSON.stringify({ fileName: item.file.name, fileSize: item.file.size }),
          });

          if (!signed.ok && signed.data.code === 'STORAGE_FULL') {
            patchItem(item.id, { status: 'waiting', progress: 5 });
            const freed = await waitForStorageSpace(item.file.size);
            if (!freed) throw new Error('Storage is still full (900 MB). Try again in a few minutes.');
            signed = await api('/api/reels/upload-url', {
              method: 'POST',
              body: JSON.stringify({ fileName: item.file.name, fileSize: item.file.size }),
            });
          }
          if (!signed.ok) throw new Error(signed.data.error);

          patchItem(item.id, { status: 'uploading', progress: 0, note: '' });
          await uploadWithProgress({
            signedUrl: signed.data.signedUrl,
            token: signed.data.token,
            uploadBase: signed.data.uploadBase,
            bucket: signed.data.bucket,
            path: signed.data.path,
            file: item.file,
            onProgress: (p) => patchItem(item.id, { progress: Math.round(p * 0.65) }),
            onStatus: (note) => patchItem(item.id, { note }),
            getFreshUrl: async () => {
              const again = await api('/api/reels/upload-url', {
                method: 'POST',
                body: JSON.stringify({ fileName: item.file.name, fileSize: item.file.size }),
              });
              if (!again.ok) return null;
              signed = again;
              return {
                signedUrl: again.data.signedUrl,
                token: again.data.token,
                uploadBase: again.data.uploadBase,
                bucket: again.data.bucket,
                path: again.data.path,
              };
            },
          });

          videoUrl = signed.data.publicUrl;
          storagePath = signed.data.path;
          patchItem(item.id, { videoUrl, storagePath, progress: 65 });
        }

        // Save the reel in the queue (auto-retry if the internet drops)
        const body = JSON.stringify({
          items: [
            {
              videoUrl,
              storagePath: storagePath || null,
              fileSize: item.fileSize || 0,
              caption,
              firstComment: firstComment.trim() || undefined,
              thumbOffsetMs: Math.round((item.thumbSec || 0) * 1000),
              scheduledAt,
            },
          ],
        });
        let res = null;
        for (let t = 1; t <= 4; t++) {
          try {
            res = await api('/api/reels/publish', { method: 'POST', body });
            if (res.ok || (res.status >= 400 && res.status < 500)) break;
          } catch (e) {
            res = { ok: false, data: { error: e.message } };
          }
          patchItem(item.id, { note: `Saving reel… retry ${t}/3` });
          await new Promise((r) => setTimeout(r, 2000 * t));
        }
        const { ok, data } = res;
        if (!ok) throw new Error(data.error);

        const post = data.posts?.[0];
        const mapped = mapServerStatus(post) || { status: 'queued', progress: 70 };
        patchItem(item.id, { postId: post?.id || null, ...mapped, error: '', note: '' });
        onWorkerKick?.();
      } catch (err) {
        patchItem(item.id, { status: 'failed', progress: 0, note: '', error: err.message || 'Upload failed.' });
      }
    }

    document.removeEventListener('visibilitychange', relock);
    try {
      await wakeLock?.release();
    } catch {
      // ignore
    }
    setRunning(false);
    onQueued?.();
  }

  const pendingCount = queue.filter(
    (i) => !i.tooBig && (i.file || i.videoUrl.trim()) && (i.status === 'idle' || i.status === 'failed')
  ).length;
  const failedCount = queue.filter((i) => i.status === 'failed' && !i.tooBig).length;
  const finishedCount = queue.filter((i) =>
    ['published', 'scheduled', 'queued', 'processing'].includes(i.status)
  ).length;
  const storagePct = storage?.limitMB ? Math.min(100, (storage.usedMB / storage.limitMB) * 100) : 0;
  const placeholder =
    captionMode === 'single'
      ? 'Optional override (empty = uses Single Caption)'
      : 'Optional override (empty = uses rotating captions)';

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">
            Bulk Reels Uploader ({queue.length}/{MAX_BATCH_SIZE})
          </h2>
          <p className="text-xs text-zinc-400">
            Storage: {storage?.usedMB ?? 0} MB / {storage?.limitMB ?? 900} MB
            {storage?.isFull ? ' — Full (queue waits)' : ' — videos auto-delete after publish'} · max{' '}
            {maxUploadMB} MB per video
          </p>
          <div className="mt-1.5 h-1 w-48 overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full ${storagePct > 85 ? 'bg-red-500' : 'bg-pink-500'}`}
              style={{ width: `${storagePct}%` }}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-pink-500/20 px-3 py-1.5 text-xs font-medium text-pink-300 ring-1 ring-pink-500/40 hover:bg-pink-500/30 ${
              running ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Select From Gallery
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/*"
              multiple
              disabled={running}
              onChange={handleGallerySelect}
              className="hidden"
            />
          </label>
          <button
            onClick={addUrlRow}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add URL
          </button>
          <button
            onClick={() => csvInputRef.current?.click()}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Import Captions (CSV)
          </button>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            onChange={handleCsv}
            className="hidden"
          />
        </div>
      </div>

      {/* Caption mode */}
      <div className="mb-4 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {[
            ['single', 'Single Caption (सब पर एक ही)'],
            ['multiple', 'Multiple Captions (बदल-बदल के)'],
          ].map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              disabled={running}
              onClick={() => setCaptionMode(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                captionMode === mode
                  ? 'bg-gradient-to-r from-pink-500 to-orange-400 text-white'
                  : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {captionMode === 'single' ? (
          <div>
            <textarea
              rows={2}
              disabled={running}
              value={singleCaption}
              onChange={(e) => setSingleCaption(e.target.value)}
              placeholder="Write one caption & #hashtags for all reels (required)..."
              className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
              <span>यह कैप्शन उन सभी रील्स पर अपने-आप लग जाएगा जिनका अलग कैप्शन खाली है।</span>
              <span className={singleCaption.length > 2200 ? 'text-red-400' : ''}>
                {singleCaption.length}/2200
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {multipleCaptions.map((cap, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="mt-2 w-6 text-xs font-semibold text-pink-400">{i + 1}.</span>
                <textarea
                  rows={1}
                  disabled={running}
                  value={cap}
                  onChange={(e) =>
                    setMultipleCaptions((prev) => prev.map((c, idx) => (idx === i ? e.target.value : c)))
                  }
                  placeholder={`Caption #${i + 1} & #hashtags...`}
                  className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
                />
                {multipleCaptions.length > 2 && (
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => setMultipleCaptions((prev) => prev.filter((_, idx) => idx !== i))}
                    className="mt-2 text-zinc-500 hover:text-red-400 disabled:opacity-50"
                    aria-label="Remove caption"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-zinc-500">
                रील्स अपलोड होते समय ये कैप्शन बारी-बारी (रोटेशन) से लगेंगे।
              </p>
              <button
                type="button"
                disabled={running}
                onClick={() => setMultipleCaptions((prev) => [...prev, ''])}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Caption
              </button>
            </div>
          </div>
        )}

        <SmartCaptions
          reelCount={queue.filter((i) => i.status === 'idle').length}
          disabled={running}
          onMessage={onMessage}
          onUseMany={(list) => {
            setCaptionMode('multiple');
            setMultipleCaptions(list.length >= 2 ? list : [...list, '']);
          }}
          onUseOne={(c) => {
            if (captionMode === 'single') setSingleCaption(c);
            else setMultipleCaptions((prev) => [c, ...prev.filter((x) => x.trim())].slice(0, 200));
          }}
        />

        <div className="mt-3">
          <label className="mb-1 block text-xs font-medium text-zinc-400">
            Auto first comment (optional) – publish होते ही यह comment अपने आप होगा
          </label>
          <textarea
            value={firstComment}
            onChange={(e) => setFirstComment(e.target.value.slice(0, 2200))}
            disabled={running}
            rows={2}
            placeholder="e.g. More hashtags / link in bio / Follow @yourpage"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200"
          />
        </div>

        <TemplatesBar
          currentText={captionMode === 'single' ? singleCaption : multipleCaptions.find((c) => c.trim()) || ''}
          onUse={useTemplate}
          disabled={running}
          onMessage={onMessage}
        />
      </div>

      {/* When to publish */}
      <div className="mb-4 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={() => setTiming('now')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              timing === 'now'
                ? 'bg-zinc-100 text-zinc-900'
                : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Send className="h-3.5 w-3.5" /> Publish now
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => setTiming('schedule')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              timing === 'schedule'
                ? 'bg-zinc-100 text-zinc-900'
                : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" /> Schedule
          </button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {timing === 'schedule' && (
            <label className="block text-[11px] text-zinc-400">
              First reel at
              <input
                type="datetime-local"
                value={scheduleAt}
                min={toLocalInputValue(Date.now() + 60 * 1000)}
                disabled={running}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-pink-500"
              />
            </label>
          )}
          <label className="block text-[11px] text-zinc-400">
            Gap between reels
            <select
              value={gapMinutes}
              disabled={running}
              onChange={(e) => setGapMinutes(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-pink-500"
            >
              <option value={0}>No gap (one after another)</option>
              <option value={5}>5 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
              <option value={240}>4 hours</option>
              <option value={1440}>1 day</option>
            </select>
          </label>
        </div>
        {(timing === 'schedule' || gapMinutes > 0) && (
          <p className="mt-2 text-[11px] text-zinc-500">
            Scheduled reels page बंद होने पर भी server से publish होंगी (cron चालू होना चाहिए)।
          </p>
        )}
      </div>

      {/* Bulk caption edit */}
      {queue.length > 1 && (
        <div className="mb-3 flex flex-col gap-2 rounded-xl border border-dashed border-zinc-800 p-3 sm:flex-row sm:items-center">
          <input
            value={bulkCaption}
            disabled={running}
            onChange={(e) => setBulkCaption(e.target.value)}
            placeholder="Bulk edit: एक caption सभी rows में डालें…"
            className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
          />
          <div className="flex gap-2">
            <button
              onClick={applyBulkCaption}
              disabled={running || !bulkCaption.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5" /> Apply to all
            </button>
            <button
              onClick={() =>
                setQueue((prev) =>
                  prev.map((i) => (i.status === 'idle' || (i.status === 'failed' && !i.postId) ? { ...i, caption: '' } : i))
                )
              }
              disabled={running}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-50"
            >
              Clear row captions
            </button>
          </div>
        </div>
      )}

      {queue.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-xs text-zinc-500">
          Tap <strong>Select From Gallery</strong> to choose up to {MAX_BATCH_SIZE} Reel videos at once.
          <br />
          <span className="text-[11px]">Best: MP4, 9:16, 3–90 seconds, under {maxUploadMB} MB.</span>
        </div>
      ) : (
        <div className="space-y-3">
          {queue.map((item, idx) => (
            <QueueItem
              key={item.id}
              item={item}
              index={idx}
              total={queue.length}
              locked={running}
              captionPlaceholder={placeholder}
              onChange={(field, value) => patchItem(item.id, { [field]: value })}
              onRemove={() => removeRow(item.id)}
              onMove={(dir) => moveRow(idx, dir)}
              isDragOver={overIndex === idx && dragIndex !== idx}
              copied={copiedId === item.id}
              onCopy={async () => {
                await navigator.clipboard.writeText(item.permalink).catch(() => null);
                setCopiedId(item.id);
                setTimeout(() => setCopiedId(''), 1500);
              }}
              dragHandlers={{
                onDragStart: () => setDragIndex(idx),
                onDragOver: (e) => {
                  e.preventDefault();
                  setOverIndex(idx);
                },
                onDrop: (e) => {
                  e.preventDefault();
                  dropRow(dragIndex, idx);
                  setDragIndex(null);
                  setOverIndex(null);
                },
                onDragEnd: () => {
                  setDragIndex(null);
                  setOverIndex(null);
                },
              }}
            />
          ))}
        </div>
      )}

      {queue.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            onClick={publishAll}
            disabled={running || (pendingCount === 0 && failedCount === 0)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95 disabled:opacity-60"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : timing === 'schedule' ? <CalendarClock className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
            {running
              ? 'Uploading…'
              : failedCount > 0 && pendingCount === failedCount
              ? `Retry Failed (${failedCount})`
              : timing === 'schedule'
              ? 'Schedule All Reels'
              : 'Publish All Reels'}
          </button>
          {finishedCount > 0 && !running && (
            <button
              onClick={clearFinished}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 px-3 py-2.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Clear sent ({finishedCount})
            </button>
          )}
          {!running && (
            <button
              onClick={clearAll}
              className="rounded-xl px-3 py-2.5 text-xs text-zinc-500 hover:text-red-400"
            >
              Clear all
            </button>
          )}
        </div>
      )}
      {queue.some((i) => ['queued', 'processing'].includes(i.status)) && (
        <p className="mt-3 text-[11px] text-zinc-500">
          ✅ Upload complete. Publishing Instagram पर background में हो रहा है — इस page को खुला रखने पर
          जल्दी होगा।
        </p>
      )}
      {running && (
        <p className="mt-3 text-[11px] text-amber-300">
          ⏳ Upload चल रहा है — screen on रखें और यह page बंद न करें। Internet जाने पर upload अपने आप वहीं से आगे बढ़ेगा।
        </p>
      )}
    </section>
  );
}
