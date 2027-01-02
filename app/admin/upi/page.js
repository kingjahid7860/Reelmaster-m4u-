'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ImagePlus, QrCode, Trash2, X } from 'lucide-react';
import { adminApi, PageTitle, Card, Btn, Input, Notice, Loading, fmtDate, inr } from '@/components/admin/ui';

const TABS = [
  ['pending', 'Pending'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['all', 'All'],
];

const TONE = {
  pending: 'bg-amber-500/15 text-amber-600',
  approved: 'bg-emerald-500/15 text-emerald-600',
  rejected: 'bg-red-500/15 text-red-500',
};

/** Reads an image from the gallery and makes it smaller (max 900px) so it saves fast. */
function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Please choose an image file.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This image could not be opened. Try another one.'));
      img.onload = () => {
        const max = 900;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = canvas.toDataURL('image/png');
        if (out.length > 600000) out = canvas.toDataURL('image/jpeg', 0.9);
        if (out.length > 850000) out = canvas.toDataURL('image/jpeg', 0.75);
        resolve(out);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function AdminUpi() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState('pending');
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');
  const [qr, setQr] = useState(undefined); // undefined = unchanged
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [copied, setCopied] = useState('');
  const fileRef = useRef(null);

  const load = useCallback(
    async (keepForm = false) => {
      const { ok, data: d } = await adminApi(`/api/admin/upi?status=${tab}`);
      if (!ok) return setMsg({ type: 'error', text: d.error });
      setData(d);
      if (!keepForm) {
        setUpiId(d.upiId || '');
        setUpiName(d.upiName || '');
        setQr(undefined);
      }
    },
    [tab]
  );

  useEffect(() => {
    load(Boolean(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  async function pickQr(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setQr(await readImage(file));
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function save() {
    setSaving(true);
    const body = { action: 'save', upiId: upiId.trim(), upiName: upiName.trim() };
    if (qr !== undefined) body.qr = qr || '';
    const { ok, data: d } = await adminApi('/api/admin/upi', { method: 'POST', body });
    setSaving(false);
    if (!ok) return setMsg({ type: 'error', text: d.error });
    setMsg({ type: 'success', text: 'UPI details saved. Users can now pay with QR / UPI.' });
    load();
  }

  async function review(row, action) {
    let reason = '';
    if (action === 'reject') {
      const r = window.prompt(`Reject UTR ${row.utr}? Reason (optional):`, '');
      if (r === null) return;
      reason = r;
    } else if (!window.confirm(`Approve ${inr(row.amount_inr)} from @${row.ig_username || row.ig_user_id}?\nUTR: ${row.utr}\n\nCheck your bank / UPI app first.`)) {
      return;
    }
    setBusyId(row.id);
    const { ok, data: d } = await adminApi('/api/admin/upi', { method: 'POST', body: { action, id: row.id, reason } });
    setBusyId('');
    if (!ok) return setMsg({ type: 'error', text: d.error });
    setMsg({
      type: 'success',
      text: action === 'approve' ? `Approved. Premium active till ${fmtDate(d.premiumUntil)}.` : 'Payment rejected.',
    });
    load(true);
  }

  async function copy(text) {
    await navigator.clipboard.writeText(text).catch(() => null);
    setCopied(text);
    setTimeout(() => setCopied(''), 1200);
  }

  if (!data) {
    return (
      <>
        <PageTitle title="UPI / QR payments" subtitle="QR code, UPI ID and UTR approvals" />
        <Notice msg={msg} onClose={() => setMsg(null)} />
        <Loading />
      </>
    );
  }

  const shownQr = qr === undefined ? data.qr : qr;

  return (
    <>
      <PageTitle title="UPI / QR payments" subtitle="Users pay with your QR / UPI ID, send the UTR, and you approve it here" />
      <Notice msg={msg} onClose={() => setMsg(null)} />

      {!data.tableReady && (
        <Notice
          msg={{
            type: 'error',
            text: `UPI table is missing. Supabase → SQL Editor → run supabase/upi.sql. (${data.tableError || ''})`,
          }}
        />
      )}

      <Card title="Your UPI details">
        <p className="mb-3 text-xs text-zinc-400">
          {data.razorpay
            ? 'Razorpay is set up, so users will pay with Razorpay. This QR is used only if Razorpay is removed.'
            : 'Razorpay is not set up, so users will see this QR code and UPI ID when they buy Premium.'}
        </p>
        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <div className="space-y-2">
            <div className="flex aspect-square w-full max-w-[220px] items-center justify-center overflow-hidden rounded-xl border border-dashed border-zinc-700 bg-white">
              {shownQr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shownQr} alt="UPI QR code" className="h-full w-full object-contain" />
              ) : (
                <div className="p-4 text-center text-xs text-zinc-500">
                  <QrCode className="mx-auto mb-1 h-8 w-8" />
                  No QR code yet
                </div>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickQr} />
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => fileRef.current?.click()}>
                <ImagePlus className="h-3.5 w-3.5" /> {shownQr ? 'Change QR' : 'Upload QR from gallery'}
              </Btn>
              {shownQr && (
                <Btn variant="danger" onClick={() => setQr('')}>
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </Btn>
              )}
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            <label className="block text-xs">
              <span className="mb-1 block font-semibold">UPI ID</span>
              <Input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@okaxis" />
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-semibold">Name shown in UPI apps (optional)</span>
              <Input value={upiName} onChange={(e) => setUpiName(e.target.value)} placeholder="Reelmaster m4u" />
            </label>
            {qr !== undefined && <p className="text-xs text-amber-500">QR changed. Tap “Save” to keep it.</p>}
            <Btn variant="primary" loading={saving} onClick={save}>
              <Check className="h-3.5 w-3.5" /> Save
            </Btn>
          </div>
        </div>
      </Card>

      <Card
        title={`Payment requests${data.pendingCount ? ` · ${data.pendingCount} pending` : ''}`}
        right={
          <Btn onClick={() => load(true)} className="shrink-0">
            Refresh
          </Btn>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                tab === key ? 'bg-gradient-to-r from-pink-500 to-orange-400 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {data.requests.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-500">No payment requests here.</p>
        ) : (
          <div className="space-y-2">
            {data.requests.map((r) => (
              <div key={r.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {inr(r.amount_inr)} <span className="font-normal text-zinc-400">· {r.days} days · {r.plan_name || 'Premium'}</span>
                    </p>
                    <p className="truncate text-zinc-400">@{r.ig_username || r.ig_user_id}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-zinc-500">UTR:</span>
                      <code className="break-all rounded bg-zinc-800 px-1.5 py-0.5 font-semibold">{r.utr}</code>
                      <button onClick={() => copy(r.utr)} className="rounded p-1 text-zinc-400 hover:bg-zinc-800" aria-label="Copy UTR">
                        {copied === r.utr ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </p>
                    <p className="mt-1 text-zinc-500">
                      {fmtDate(r.created_at, true)}
                      {r.coupon_code ? ` · Coupon ${r.coupon_code}` : ''}
                      {r.reviewed_at ? ` · Reviewed ${fmtDate(r.reviewed_at, true)}` : ''}
                    </p>
                    {r.note && <p className="mt-1 break-words text-red-500">Reason: {r.note}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${TONE[r.status] || ''}`}>
                    {r.status}
                  </span>
                </div>
                {r.status === 'pending' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Btn variant="success" loading={busyId === r.id} onClick={() => review(r, 'approve')}>
                      <Check className="h-3.5 w-3.5" /> Approve & give Premium
                    </Btn>
                    <Btn variant="danger" disabled={busyId === r.id} onClick={() => review(r, 'reject')}>
                      <X className="h-3.5 w-3.5" /> Reject
                    </Btn>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
