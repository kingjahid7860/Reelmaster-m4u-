'use client';

import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Film,
  GripVertical,
  Image as ImageIcon,
  Link2,
  Trash2,
} from 'lucide-react';

const STATUS_STYLE = {
  published: 'bg-emerald-500/15 text-emerald-300',
  failed: 'bg-red-500/15 text-red-300',
  scheduled: 'bg-sky-500/15 text-sky-300',
  idle: 'bg-zinc-800 text-zinc-400',
};

function statusText(item) {
  switch (item.status) {
    case 'uploading':
      return `${item.note || 'Uploading video…'} ${item.progress || 0}%`;
    case 'waiting':
      return 'Waiting for storage space…';
    case 'queued':
      return 'In queue — publishing shortly';
    case 'scheduled':
      return `Scheduled for ${new Date(item.scheduledAt).toLocaleString()}`;
    case 'processing':
      return 'Instagram is processing the video…';
    case 'published':
      return '✓ Uploaded & Published';
    case 'failed':
      return 'Failed';
    default:
      return '';
  }
}

function formatSize(bytes) {
  if (!bytes) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function QueueItem({
  item,
  index,
  total,
  locked,
  captionPlaceholder,
  onChange,
  onRemove,
  onMove,
  dragHandlers,
  isDragOver,
  copied,
  onCopy,
}) {
  const videoRef = useRef(null);
  const [duration, setDuration] = useState(0);
  const editable = !locked && (item.status === 'idle' || (item.status === 'failed' && !item.postId));
  const active = item.status !== 'idle';

  function onCoverChange(value) {
    const sec = Number(value);
    onChange('thumbSec', sec);
    if (videoRef.current && Number.isFinite(sec)) {
      try {
        videoRef.current.currentTime = sec;
      } catch {
        // ignore
      }
    }
  }

  return (
    <div
      draggable={editable}
      {...dragHandlers}
      className={`rounded-xl border bg-zinc-950/80 p-3 transition sm:p-4 ${
        isDragOver ? 'border-pink-500 ring-2 ring-pink-500/30' : 'border-zinc-800'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {editable && (
            <GripVertical className="hidden h-4 w-4 shrink-0 cursor-grab text-zinc-600 sm:block" />
          )}
          <span className="truncate text-xs font-medium text-zinc-300">
            Reel #{index + 1}
            {item.fileName ? ` — ${item.fileName}` : ''}
            {item.fileSize ? (
              <span className="text-zinc-500"> · {formatSize(item.fileSize)}</span>
            ) : null}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {active && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                STATUS_STYLE[item.status] || 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {item.status}
            </span>
          )}
          {editable && (
            <>
              <button
                type="button"
                onClick={() => onMove(-1)}
                disabled={index === 0}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-30"
                aria-label="Move up"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onMove(1)}
                disabled={index === total - 1}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-30"
                aria-label="Move down"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onRemove}
            disabled={locked && ['uploading', 'waiting'].includes(item.status)}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-400 disabled:opacity-40"
            aria-label="Remove"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex gap-3">
        {/* Preview */}
        <div className="relative h-28 w-[63px] shrink-0 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 sm:h-32 sm:w-[72px]">
          {item.previewUrl ? (
            <video
              ref={videoRef}
              src={`${item.previewUrl}#t=0.1`}
              muted
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                setDuration(Number.isFinite(el.duration) ? el.duration : 0);
                if (item.thumbSec > 0) el.currentTime = item.thumbSec;
              }}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {item.file ? (
                <Film className="h-5 w-5 text-pink-400" />
              ) : (
                <Link2 className="h-5 w-5 text-zinc-500" />
              )}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          {!item.file && (
            <input
              type="url"
              value={item.videoUrl}
              disabled={!editable}
              onChange={(e) => onChange('videoUrl', e.target.value)}
              placeholder="https://example.com/reel-video.mp4"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500 disabled:opacity-70"
            />
          )}
          <textarea
            value={item.caption}
            disabled={!editable}
            rows={2}
            onChange={(e) => onChange('caption', e.target.value)}
            placeholder={captionPlaceholder}
            className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500 disabled:opacity-70"
          />

          {/* Cover frame */}
          {editable && (
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-pink-400" />
              <span className="shrink-0">Cover</span>
              {item.previewUrl && duration > 0 ? (
                <>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.1, duration - 0.1)}
                    step={0.1}
                    value={item.thumbSec || 0}
                    onChange={(e) => onCoverChange(e.target.value)}
                    className="min-w-0 flex-1"
                    aria-label="Cover frame time"
                  />
                  <span className="w-10 shrink-0 text-right tabular-nums">
                    {(item.thumbSec || 0).toFixed(1)}s
                  </span>
                </>
              ) : (
                <>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={item.thumbSec || 0}
                    onChange={(e) => onChange('thumbSec', Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs outline-none focus:border-pink-500"
                    aria-label="Cover frame seconds"
                  />
                  <span>sec</span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {item.error && <p className="mt-2 text-xs text-red-400">{item.error}</p>}

      {item.permalink && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-emerald-400">
          <a
            href={item.permalink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-w-0 items-center gap-1 truncate underline"
          >
            <span className="truncate">{item.permalink}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
          <button
            onClick={onCopy}
            className="rounded border border-zinc-700 px-1.5 py-0.5 text-zinc-200 hover:bg-zinc-800"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}

      {active && (
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span
              className={
                item.status === 'published'
                  ? 'font-medium text-emerald-400'
                  : item.status === 'failed'
                  ? 'font-medium text-red-400'
                  : 'text-zinc-400'
              }
            >
              {statusText(item)}
            </span>
            {item.status !== 'failed' && (
              <span className="font-semibold text-zinc-300">{item.progress || 0}%</span>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                item.status === 'published'
                  ? 'bg-emerald-500'
                  : item.status === 'failed'
                  ? 'bg-red-500'
                  : item.status === 'scheduled'
                  ? 'bg-sky-500'
                  : 'bg-gradient-to-r from-pink-500 via-rose-500 to-orange-400'
              }`}
              style={{
                width:
                  item.status === 'published' || item.status === 'failed'
                    ? '100%'
                    : `${Math.max(5, item.progress || 0)}%`,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
```[span_0](start_span)[span_0](end_span)

ये तीनों GitHub में डाल लो, फिर **"next"** लिख देना!
