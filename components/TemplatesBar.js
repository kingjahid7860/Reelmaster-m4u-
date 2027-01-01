'use client';

import { useEffect, useState } from 'react';
import { BookmarkPlus, Hash, Loader2, Trash2, X, FileText } from 'lucide-react';
import { api } from '@/lib/client';

export default function TemplatesBar({ currentText, onUse, disabled, onMessage }) {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [kind, setKind] = useState('caption');
  const [manage, setManage] = useState(false);

  async function load() {
    setLoading(true);
    const { ok, data } = await api('/api/templates');
    if (ok) setTemplates(data.templates || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function openForm(selectedKind) {
    setKind(selectedKind);
    setText(selectedKind === 'caption' ? currentText || '' : '');
    setName('');
    setShowForm(true);
  }

  async function save() {
    if (!name.trim() || !text.trim()) {
      onMessage?.({ type: 'error', text: 'Template name और text दोनों भरें।' });
      return;
    }
    setSaving(true);
    const { ok, data } = await api('/api/templates', {
      method: 'POST',
      body: JSON.stringify({ name, text, kind }),
    });
    setSaving(false);
    if (!ok) {
      onMessage?.({ type: 'error', text: data.error });
      return;
    }
    setTemplates((prev) => [data.template, ...prev]);
    setShowForm(false);
  }

  async function remove(id) {
    const { ok, data } = await api(`/api/templates?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!ok) {
      onMessage?.({ type: 'error', text: data.error });
      return;
    }
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  }

  return (
    <div className="mt-3 rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          Saved templates & hashtag sets
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => openForm('caption')}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-800 disabled:opacity-50"
          >
            <BookmarkPlus className="h-3 w-3" /> Save caption
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => openForm('hashtags')}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-800 disabled:opacity-50"
          >
            <Hash className="h-3 w-3" /> New hashtag set
          </button>
          {templates.length > 0 && (
            <button
              type="button"
              onClick={() => setManage((v) => !v)}
              className="rounded-md px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              {manage ? 'Done' : 'Manage'}
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <div className="mb-3 animate-fade-in space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold">
              {kind === 'caption' ? 'Save caption template' : 'New hashtag set'}
            </p>
            <button onClick={() => setShowForm(false)} className="text-zinc-500" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g. Movie promo)"
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder={kind === 'caption' ? 'Caption text…' : '#reels #viral #trending'}
            className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
          />
          <button
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-orange-400 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-zinc-500">Loading…</p>
      ) : templates.length === 0 ? (
        <p className="text-xs text-zinc-500">
          अभी कोई template नहीं है। Caption लिखकर <strong>Save caption</strong> दबाएँ।
        </p>
      ) : (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          {templates.map((t) => (
            <div key={t.id} className="flex shrink-0 items-center">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onUse(t)}
                title={t.text}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 ${
                  t.kind === 'hashtags'
                    ? 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                    : 'bg-pink-500/15 text-pink-300 hover:bg-pink-500/25'
                }`}
              >
                {t.kind === 'hashtags' ? <Hash className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                {t.name}
              </button>
              {manage && (
                <button
                  type="button"
                  onClick={() => remove(t.id)}
                  className="ml-0.5 text-zinc-500 hover:text-red-400"
                  aria-label={`Delete ${t.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
