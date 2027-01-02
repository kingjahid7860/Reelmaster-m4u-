'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Crown,
  Download,
  Film,
  ImagePlus,
  Instagram,
  Loader2,
  Stamp,
  Trash2,
  Wand2,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { api, uploadWithProgress, toLocalInputValue } from '@/lib/client';
import { loadBrand, saveBrand, renderBranded, downloadFile, browserCanBrand } from '@/lib/brandRender';

const MAX_ITEMS = 10;
const POSITIONS = [
  ['top-left', 'Top left'],
  ['top-right', 'Top right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom left'],
  ['bottom-right', 'Bottom right'],
];

function newItem(file) {
  return {
    id: crypto.randomUUID(),
    file,
    name: file.name,
    previewUrl: URL.createObjectURL(file),
    status: 'idle', // idle | uploading | processing | ready | failed
    progress: 0,
    note: '',
    error: '',
    resultUrl: '', // Temp URL from the Logo API
    resultFile: null, // rendered in the browser
    resultPreview: '',
    mp4: true,
    caption: '',
    schedule: false,
    scheduleAt: toLocalInputValue(Date.now() + 60 * 60 * 1000),
    igStatus: '', // '' | sending | queued | failed
    igError: '',
    saved: false,
  };
}

function quotaText(q) {
  if (!q) return '';
  const lim = q.limit === null ? 'Unlimited' : `${q.used}/${q.limit}`;
  return `${lim} logo videos this month${q.watermark ? ' · with watermark' : ' · watermark-free'}`;
}

async function uploadToStorage(file, purpose, onProgress) {
  const ask = () =>
    api('/api/reels/upload-url', { method: 'POST', body: JSON.stringify({ fileName: file.name, fileSize: file.size, purpose }) });
  let signed = await ask();
  if (!signed.ok) throw Object.assign(new Error(signed.data.error || 'Upload URL nahi mila.'), { code: signed.data.code });
  await uploadWithProgress({
    signedUrl: signed.data.signedUrl,
    token: signed.data.token,
    uploadBase: signed.data.uploadBase,
    bucket: signed.data.bucket,
    path: signed.data.path,
    file,
    onProgress,
    getFreshUrl: async () => {
      const again = await ask();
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
  return { path: signed.data.path, publicUrl: signed.data.publicUrl };
}

export default function BrandStudioPage() {
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState(null);
  const [info, setInfo] = useState(null); // { quota, apiConfigured, watermarkText }
  const [brand, setBrand] = useState(null);
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState(null);
  const [running, setRunning] = useState(false);
  const [support, setSupport] = useState({ ok: true, mp4: true });
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const loadInfo = useCallback(async () => {
    const { ok, status, data } = await api('/api/brand');
    setLoading(false);
    if (status === 401) return setFatal('Please login and connect Instagram first.');
    if (!ok) return setFatal(data.error || 'Could not load.');
    setFatal(null);
    setInfo(data);
  }, []);

  useEffect(() => {
    setBrand(loadBrand());
    setSupport(browserCanBrand());
    loadInfo();
    return () => itemsRef.current.forEach((i) => {
      if (i.previewUrl) URL.revokeObjectURL(i.previewUrl);
      if (i.resultPreview) URL.revokeObjectURL(i.resultPreview);
    });
  }, [loadInfo]);

  useEffect(() => {
    if (msg?.type !== 'success') return undefined;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  useEffect(() => {
    if (!running) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const setB = (patch) =>
    setBrand((b) => {
      const next = { ...b, ...patch };
      saveBrand(next);
      return next;
    });
  const patch = (id, p) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...p } : i)));

  function pickLogo(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setMsg({ type: 'error', text: 'Logo PNG / JPG / WEBP honi chahiye (transparent PNG best).' });
    if (f.size > 450 * 1024) return setMsg({ type: 'error', text: 'Logo 450 KB se chhota rakhein.' });
    const reader = new FileReader();
    reader.onload = () => setB({ logo: String(reader.result || '') });
    reader.readAsDataURL(f);
  }

  function pickVideos(e) {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('video/'));
    e.target.value = '';
    const room = MAX_ITEMS - items.length;
    if (files.length > room) setMsg({ type: 'error', text: `Ek baar mein max ${MAX_ITEMS} videos.` });
    setItems((prev) => [...prev, ...files.slice(0, Math.max(0, room)).map(newItem)]);
  }

  function removeItem(id) {
    const it = items.find((i) => i.id === id);
    if (it?.previewUrl) URL.revokeObjectURL(it.previewUrl);
    if (it?.resultPreview) URL.revokeObjectURL(it.resultPreview);
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  async function processViaApi(item) {
    patch(item.id, { status: 'uploading', progress: 0, error: '', note: 'Uploading video…' });
    const up = await uploadToStorage(item.file, 'logo', (p) => patch(item.id, { progress: Math.round(p) }));
    patch(item.id, { status: 'processing', progress: 0, note: 'Logo lag raha hai…' });
    const { ok, data } = await api('/api/brand/process', {
      method: 'POST',
      body: JSON.stringify({
        storagePath: up.path,
        videoUrl: up.publicUrl,
        logo: brand.logo,
        position: brand.position,
        opacity: brand.opacity,
        size: brand.size,
      }),
    });
    if (!ok) throw Object.assign(new Error(data.error), { code: data.code });
    let result = data;
    const started = Date.now();
    while (result.state === 'pending') {
      if (Date.now() - started > 12 * 60 * 1000) throw new Error('Logo API bahut der laga raha hai — thodi der baad try karein.');
      await new Promise((r) => setTimeout(r, 4000));
      const q = new URLSearchParams({ jobId: result.jobId, storagePath: up.path, videoUrl: up.publicUrl });
      const poll = await api(`/api/brand/process?${q.toString()}`);
      if (poll.ok) result = { ...poll.data, jobId: poll.data.jobId || result.jobId };
      patch(item.id, { note: `Processing… ${Math.round((Date.now() - started) / 1000)}s` });
    }
    if (result.state !== 'ready') throw new Error(result.error || 'Processing failed.');
    patch(item.id, { status: 'ready', resultUrl: result.url, resultPreview: '', mp4: true, note: '', progress: 100 });
  }

  async function processInBrowser(item) {
    const claim = await api('/api/brand/claim', { method: 'POST', body: JSON.stringify({}) });
    if (!claim.ok) throw Object.assign(new Error(claim.data.error), { code: claim.data.code });
    patch(item.id, { status: 'processing', progress: 0, error: '', note: 'Logo lag raha hai…' });
    try {
      const { file, mp4 } = await renderBranded(
        item.file,
        { ...brand, watermarkText: claim.data.watermark ? info.watermarkText : '' },
        { onProgress: (p) => patch(item.id, { progress: Math.round(p * 100) }) }
      );
      patch(item.id, { status: 'ready', resultFile: file, resultPreview: URL.createObjectURL(file), mp4, note: '', progress: 100 });
    } catch (err) {
      if (claim.data.usageId) await api('/api/brand/claim', { method: 'POST', body: JSON.stringify({ release: claim.data.usageId }) });
      throw err;
    }
  }

  async function processAll() {
    if (!brand.logo && !brand.text.trim()) return setMsg({ type: 'error', text: 'Pehle logo upload karein (ya brand text likhein).' });
    if (info.apiConfigured && !brand.logo) return setMsg({ type: 'error', text: 'Logo API ke liye logo image zaroori hai.' });
    if (!info.apiConfigured && !support.ok) return setMsg({ type: 'error', text: 'Is browser mein processing nahi ho sakti. Chrome use karein.' });
    const todo = items.filter((i) => i.status === 'idle' || i.status === 'failed');
    if (!todo.length) return setMsg({ type: 'error', text: 'Pehle video chunein.' });

    setRunning(true);
    for (const item of todo) {
      try {
        if (info.apiConfigured) await processViaApi(item);
        else await processInBrowser(item);
      } catch (err) {
        patch(item.id, { status: 'failed', note: '', error: err.message || 'Failed' });
        if (err.code === 'LOGO_LIMIT') {
          setMsg({ type: 'error', text: err.message, upgrade: true });
          break;
        }
      }
    }
    setRunning(false);
    loadInfo();
  }

  async function saveToGallery(item) {
    const base = item.name.replace(/\.[^.]+$/, '');
    if (item.resultFile) {
      downloadFile(item.resultFile, item.resultFile.name);
    } else {
      try {
        const res = await fetch(item.resultUrl);
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        downloadFile(new File([blob], `${base}-logo.mp4`, { type: blob.type || 'video/mp4' }));
      } catch {
        // Cross-site download blocked → open the video; the user saves it from there
        const a = document.createElement('a');
        a.href = item.resultUrl;
        a.target = '_blank';
        a.rel = 'noreferrer';
        a.download = `${base}-logo.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    }
    patch(item.id, { saved: true });
  }

  async function uploadToInstagram(item) {
    const caption = item.caption.trim();
    if (!caption) {
      patch(item.id, { igError: 'Instagram ke liye caption likhein.' });
      return false;
    }
    let scheduledAt = null;
    if (item.schedule) {
      const t = new Date(item.scheduleAt).getTime();
      if (!Number.isFinite(t) || t < Date.now() + 60000) {
        patch(item.id, { igError: 'Schedule ka time kam se kam 1 minute baad ka chunein.' });
        return false;
      }
      scheduledAt = new Date(t).toISOString();
    }
    patch(item.id, { igStatus: 'sending', igError: '' });
    try {
      let videoUrl;
      let storagePath = null;
      let fileSize = 0;
      if (item.resultFile) {
        if (!item.mp4) throw new Error('Yeh browser MP4 nahi bana saka — Instagram WebM nahi leta. Chrome update karke dobara process karein.');
        const up = await uploadToStorage(item.resultFile, 'reel', () => null);
        videoUrl = up.publicUrl;
        storagePath = up.path;
        fileSize = item.resultFile.size;
      } else {
        const imp = await api('/api/brand/import', { method: 'POST', body: JSON.stringify({ url: item.resultUrl }) });
        if (imp.ok && imp.data.copied) {
          videoUrl = imp.data.publicUrl;
          storagePath = imp.data.path;
          fileSize = imp.data.fileSize || 0;
        } else {
          videoUrl = item.resultUrl; // publish straight from the Temp URL
        }
      }
      const { ok, data } = await api('/api/reels/publish', {
        method: 'POST',
        body: JSON.stringify({ items: [{ videoUrl, storagePath, fileSize, caption, scheduledAt }] }),
      });
      if (!ok) throw new Error(data.error);
      patch(item.id, { igStatus: 'queued' });
      api('/api/worker/tick', { method: 'POST' }).catch(() => null);
      return true;
    } catch (err) {
      patch(item.id, { igStatus: 'failed', igError: err.message || 'Instagram upload failed.' });
      return false;
    }
  }

  async function both(item) {
    await saveToGallery(item);
    await uploadToInstagram(item);
  }

  if (!brand) return null;
  const quota = info?.quota;
  const out = quota && quota.remaining !== null && quota.remaining <= 0;
  const idleCount = items.filter((i) => i.status === 'idle' || i.status === 'failed').length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link href="/" aria-label="Back" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-500 to-orange-400">
              <Stamp className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold">Logo Branding Studio</h1>
              {quota && <p className="truncate text-xs text-zinc-400">{quotaText(quota)}</p>}
            </div>
          </div>
        </div>
      </header>

      {msg && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          <div className={`pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-2xl ${msg.type === 'error' ? 'bg-red-600' : 'bg-emerald-600'}`}>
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
        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-16">
            <Loader2 className="h-6 w-6 animate-spin text-pink-400" />
          </div>
        ) : fatal ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-300">{fatal}</p>
            <a href="/api/auth/instagram" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white">
              Connect Instagram
            </a>
          </section>
        ) : (
          <>
            {/* Plan */}
            {quota && (
              <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-pink-500/30 bg-gradient-to-br from-pink-500/10 via-zinc-900/60 to-orange-500/10 p-4 text-xs">
                <span className="rounded-full bg-zinc-900 px-2.5 py-1 font-semibold">{quotaText(quota)}</span>
                {quota.tier !== 'pro' && (
                  <Link href="/premium" className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1 font-bold text-white">
                    <Crown className="h-3 w-3" /> {quota.tier === 'free' ? 'Basic ₹199: 30 watermark-free' : 'Pro ₹399: Unlimited'}
                  </Link>
                )}
                {quota.watermark && <p className="w-full text-zinc-400">Free plan par video mein chhota &quot;{info.watermarkText}&quot; watermark lagega.</p>}
              </section>
            )}

            {/* 1. Logo */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <h2 className="text-sm font-semibold">1. Logo</h2>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {brand.logo ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={brand.logo} alt="Logo" className="h-14 w-14 rounded-lg border border-zinc-700 bg-[conic-gradient(#27272a_25%,#18181b_0_50%,#27272a_0_75%,#18181b_0)] bg-[length:12px_12px] object-contain" />
                    <button type="button" disabled={running} onClick={() => setB({ logo: '' })} className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300">
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  </>
                ) : (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-pink-500/20 px-3 py-2 text-xs font-medium text-pink-300 ring-1 ring-pink-500/40">
                    <ImagePlus className="h-4 w-4" /> Upload logo (PNG)
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pickLogo} />
                  </label>
                )}
                {!info.apiConfigured && (
                  <input
                    value={brand.text}
                    disabled={running}
                    maxLength={40}
                    onChange={(e) => setB({ text: e.target.value })}
                    placeholder="Brand text (optional) e.g. @yourbrand"
                    className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500"
                  />
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold">Position</span>
                  <select value={brand.position} disabled={running} onChange={(e) => setB({ position: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500">
                    {POSITIONS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold">Size</span>
                  <select value={brand.size} disabled={running} onChange={(e) => setB({ size: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500">
                    <option value="small">Small</option>
                    <option value="medium">Medium</option>
                    <option value="large">Large</option>
                  </select>
                </label>
                <label className="col-span-2 block sm:col-span-1">
                  <span className="text-xs font-semibold">Opacity {Math.round(brand.opacity * 100)}%</span>
                  <input type="range" min="0.2" max="1" step="0.05" value={brand.opacity} disabled={running} onChange={(e) => setB({ opacity: Number(e.target.value) })} className="mt-3 w-full accent-pink-500" />
                </label>
              </div>
              {!info.apiConfigured && support.ok && !support.mp4 && (
                <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Yeh browser sirf WebM bana sakta hai — Gallery mein save hoga, Instagram ke liye Chrome update karein.
                </p>
              )}
            </section>

            {/* 2. Videos */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  2. Videos ({items.length}/{MAX_ITEMS})
                </h2>
                <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700 ${running ? 'pointer-events-none opacity-50' : ''}`}>
                  <Film className="h-3.5 w-3.5" /> Select videos
                  <input type="file" accept="video/mp4,video/quicktime,video/*" multiple className="hidden" disabled={running} onChange={pickVideos} />
                </label>
              </div>

              {!items.length ? (
                <p className="mt-3 rounded-xl border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-500">Videos chunein — har video par aapka logo lagega.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {items.map((it) => (
                    <div key={it.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                      <div className="flex gap-3">
                        <video
                          src={it.resultPreview || it.resultUrl || it.previewUrl}
                          className="h-28 w-16 shrink-0 rounded-lg bg-black object-cover"
                          muted
                          playsInline
                          controls={it.status === 'ready'}
                          preload="metadata"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-xs font-semibold">{it.name}</p>
                            {!running && it.status !== 'uploading' && it.status !== 'processing' && (
                              <button type="button" onClick={() => removeItem(it.id)} aria-label="Remove" className="shrink-0 text-zinc-500 hover:text-red-400">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                          {(it.status === 'uploading' || it.status === 'processing') && (
                            <>
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-300">
                                <Loader2 className="h-3 w-3 animate-spin" /> {it.note} {it.progress ? `${it.progress}%` : ''}
                              </p>
                              <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-800">
                                <div className="h-full bg-gradient-to-r from-pink-500 to-orange-400 transition-all" style={{ width: `${it.progress}%` }} />
                              </div>
                            </>
                          )}
                          {it.status === 'idle' && <p className="mt-1 text-[11px] text-zinc-500">Ready to process</p>}
                          {it.status === 'failed' && <p className="mt-1 text-[11px] text-red-400">{it.error}</p>}

                          {it.status === 'ready' && (
                            <div className="mt-2 space-y-2">
                              <p className="flex items-center gap-1 text-[11px] text-emerald-400">
                                <Check className="h-3 w-3" /> Logo lag gaya — ab chunein:
                              </p>
                              <textarea
                                value={it.caption}
                                onChange={(e) => patch(it.id, { caption: e.target.value, igError: '' })}
                                rows={2}
                                maxLength={2200}
                                placeholder="Instagram caption (Instagram / Both ke liye)"
                                disabled={it.igStatus === 'sending' || it.igStatus === 'queued'}
                                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs outline-none focus:border-pink-500"
                              />
                              <label className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                                <input type="checkbox" checked={it.schedule} onChange={(e) => patch(it.id, { schedule: e.target.checked })} className="accent-pink-500" />
                                <CalendarClock className="h-3.5 w-3.5" /> Schedule
                                {it.schedule && (
                                  <input
                                    type="datetime-local"
                                    value={it.scheduleAt}
                                    onChange={(e) => patch(it.id, { scheduleAt: e.target.value })}
                                    className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200"
                                  />
                                )}
                              </label>
                              <div className="grid grid-cols-3 gap-1.5">
                                <button type="button" onClick={() => saveToGallery(it)} className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-[11px] font-semibold hover:bg-zinc-800">
                                  <Download className="h-3.5 w-3.5" /> Save to Gallery
                                </button>
                                <button
                                  type="button"
                                  disabled={it.igStatus === 'sending' || it.igStatus === 'queued'}
                                  onClick={() => uploadToInstagram(it)}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-pink-500 to-orange-400 px-2 py-2 text-[11px] font-semibold text-white disabled:opacity-50"
                                >
                                  <Instagram className="h-3.5 w-3.5" /> Upload to Instagram
                                </button>
                                <button
                                  type="button"
                                  disabled={it.igStatus === 'sending' || it.igStatus === 'queued'}
                                  onClick={() => both(it)}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-pink-500/50 bg-pink-500/10 px-2 py-2 text-[11px] font-semibold text-pink-200 disabled:opacity-50"
                                >
                                  Both
                                </button>
                              </div>
                              <p className="text-[11px] text-zinc-500">
                                {it.saved && '✓ Gallery mein save · '}
                                {it.igStatus === 'sending' && 'Instagram par bhej rahe hain…'}
                                {it.igStatus === 'queued' && (it.schedule ? '✓ Instagram par schedule ho gaya' : '✓ Instagram queue mein — thodi der mein publish')}
                              </p>
                              {it.igError && <p className="text-[11px] text-red-400">{it.igError}</p>}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {items.length > 0 && (
                <button
                  type="button"
                  onClick={processAll}
                  disabled={running || !idleCount || out}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                  {running ? 'Processing…' : out ? 'Monthly limit reached' : `Add logo to ${idleCount} video(s)`}
                </button>
              )}
              {out && (
                <p className="mt-2 text-center text-xs text-amber-300">
                  Is mahine ke logo videos poore.{' '}
                  <Link href="/premium" className="font-semibold underline">
                    Upgrade karein
                  </Link>
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
