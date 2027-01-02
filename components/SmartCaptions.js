'use client';

import { useEffect, useState } from 'react';
import { Sparkles, Loader2, Copy, Check } from 'lucide-react';
import { api } from '@/lib/client';
import { CATEGORIES, generateCaptions, HASHTAGS_PER_CAPTION } from '@/lib/smartCaptions';

// Smart caption generator – works without any AI key. Every caption gets 5 hashtags.
export default function SmartCaptions({ reelCount = 0, disabled, onUseMany, onUseOne, onMessage }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('motivation');
  const [lang, setLang] = useState('hinglish');
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(10);
  const [emojis, setEmojis] = useState(true);
  const [cta, setCta] = useState(true);
  const [extra, setExtra] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [results, setResults] = useState([]);
  const [copied, setCopied] = useState(-1);

  useEffect(() => {
    if (!open || loaded) return;
    api('/api/captions')
      .then(({ ok, data }) => ok && setExtra(data.items || []))
      .finally(() => setLoaded(true));
  }, [open, loaded]);

  useEffect(() => {
    if (reelCount > 0) setCount(Math.min(100, Math.max(1, reelCount)));
  }, [reelCount]);

  function generate() {
    const list = generateCaptions({ category, lang, topic, count, emojis, cta, extra });
    setResults(list);
  }

  return (
    <div className="mt-3 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/5 p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 text-sm font-semibold text-fuchsia-300"
      >
        <Sparkles className="h-4 w-4" /> Smart Caption Generator {open ? '▲' : '▼'}
      </button>
      <p className="mt-1 text-[11px] text-zinc-500">
        बिना किसी key के – category चुनो, captions अपने आप बनेंगे (हर caption में {HASHTAGS_PER_CAPTION} hashtags)।
      </p>

      {open && (
        <div className="mt-3 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200"
            >
              {Object.entries(CATEGORIES).map(([k, c]) => (
                <option key={k} value={k}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200"
            >
              <option value="hinglish">Hinglish</option>
              <option value="hindi">हिंदी</option>
              <option value="english">English</option>
              <option value="mix">Mix (तीनों)</option>
            </select>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value.slice(0, 40))}
              placeholder="Topic (optional) e.g. Gym, Mumbai, Shayari"
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200"
            />
            <label className="flex items-center gap-2 text-xs text-zinc-400">
              Kitne captions:
              <input
                type="number"
                min={1}
                max={100}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                className="w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-200"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-zinc-400">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={emojis} onChange={(e) => setEmojis(e.target.checked)} /> Emojis
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={cta} onChange={(e) => setCta(e.target.checked)} /> Follow / Share line
            </label>
          </div>
          <button
            type="button"
            onClick={generate}
            disabled={disabled || !loaded}
            className="inline-flex items-center gap-2 rounded-lg bg-fuchsia-600 px-4 py-2 text-sm font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
          >
            {!loaded ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate {count} Captions
          </button>

          {results.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onUseMany(results);
                  onMessage?.({ type: 'success', text: `${results.length} captions लगा दिए (Multiple Captions – हर reel पर अलग)।` });
                }}
                className="w-full rounded-lg border border-fuchsia-500/50 px-3 py-2 text-sm font-semibold text-fuchsia-200 hover:bg-fuchsia-500/10 disabled:opacity-50"
              >
                ✅ Use all {results.length} (हर reel पर अलग caption)
              </button>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {results.map((c, i) => (
                  <div key={i} className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                    <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-200">{c}</pre>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onUseOne(c)}
                        className="rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                      >
                        Use this
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(c).catch(() => null);
                          setCopied(i);
                          setTimeout(() => setCopied(-1), 1200);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                      >
                        {copied === i ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
