'use client';

import { Loader2 } from 'lucide-react';

/** fetch for admin pages: JSON in, JSON out, never throws. */
export async function adminApi(url, options = {}) {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: `Server error (${res.status}).` };
    }
    if (!res.ok && !data.error) data.error = `Request failed (${res.status}).`;
    if (res.status === 401 && data.adminLoginRequired && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('rm-admin-logout'));
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'Network error. Check your internet and try again.' } };
  }
}

export function fmtDate(d, withTime = false) {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return withTime ? date.toLocaleString('en-IN') : date.toLocaleDateString('en-IN');
}

export function inr(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}

export function PageTitle({ title, subtitle, children }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-xl font-bold">{title}</h2>
        {subtitle && <p className="text-xs text-zinc-400">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, children, className = '', right }) {
  return (
    <section className={`rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h3 className="text-sm font-semibold">{title}</h3>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, tone = '', icon: Icon }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <p className="flex items-center gap-1.5 text-xs text-zinc-400">
        {Icon && <Icon className="h-3.5 w-3.5" />} {label}
      </p>
      <p className={`mt-1 text-xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

const BTN = {
  primary: 'bg-gradient-to-r from-pink-500 to-orange-400 text-white hover:opacity-95',
  default: 'border border-zinc-700 bg-zinc-800 hover:bg-zinc-700',
  danger: 'border border-red-500/40 bg-red-500/10 text-red-500 hover:bg-red-500/20',
  success: 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20',
};

export function Btn({ children, variant = 'default', loading = false, className = '', ...props }) {
  return (
    <button
      {...props}
      disabled={loading || props.disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60 ${BTN[variant]} ${className}`}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Input(props) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500 ${props.className || ''}`}
    />
  );
}

export function Select({ children, ...props }) {
  return (
    <select
      {...props}
      className={`rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-pink-500 ${props.className || ''}`}
    >
      {children}
    </select>
  );
}

export function Notice({ msg, onClose }) {
  if (!msg) return null;
  const tone =
    msg.type === 'error'
      ? 'border-red-500/40 bg-red-500/10 text-red-500'
      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600';
  return (
    <div className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${tone}`}>
      <span>{msg.text}</span>
      {onClose && (
        <button onClick={onClose} className="text-xs opacity-70 hover:opacity-100">
          ✕
        </button>
      )}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-16 text-zinc-400">
      <Loader2 className="h-5 w-5 animate-spin" />
    </div>
  );
}

const STATUS_TONE = {
  published: 'bg-emerald-500/15 text-emerald-600',
  queued: 'bg-sky-500/15 text-sky-600',
  processing: 'bg-amber-500/15 text-amber-600',
  publishing: 'bg-amber-500/15 text-amber-600',
  failed: 'bg-red-500/15 text-red-500',
  cancelled: 'bg-zinc-500/15 text-zinc-400',
};

export function StatusBadge({ status }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_TONE[status] || 'bg-zinc-500/15 text-zinc-400'}`}>
      {status}
    </span>
  );
}

/** Simple bar chart without any library. data: [{ label, value }] */
export function BarChart({ data, color = 'from-pink-500 to-orange-400', format = (v) => v }) {
  const max = Math.max(1, ...data.map((d) => Number(d.value || 0)));
  return (
    <div className="flex h-40 items-end gap-1">
      {data.map((d) => (
        <div key={d.label} className="group relative flex flex-1 flex-col items-center justify-end">
          <span className="pointer-events-none absolute -top-5 hidden whitespace-nowrap rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] group-hover:block">
            {format(d.value)}
          </span>
          <div
            className={`w-full rounded-t bg-gradient-to-t ${color}`}
            style={{ height: `${Math.max(2, (Number(d.value || 0) / max) * 100)}%` }}
          />
          <span className="mt-1 text-[9px] text-zinc-500">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
