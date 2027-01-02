'use client';

import { getAccessToken } from '@/lib/supabaseBrowser';

/** fetch + JSON that never throws "Unexpected token" on HTML error pages. Sends the login token. */
export async function api(url, options = {}) {
  let res;
  const token = await getAccessToken();
  try {
    res = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error('Network error — please check your internet connection and try again.');
  }

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {
      error:
        res.status === 504
          ? 'Server took too long to respond. Please try again.'
          : `Server error (${res.status}). Please try again.`,
    };
  }

  if (!res.ok && !data.error) data.error = `Request failed (${res.status}).`;
  return { ok: res.ok, status: res.status, data };
}

function pickAnonKey(url) {
  // Videos may go to a second (storage) Supabase project – use its public key then.
  const mainUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const storageKey = process.env.NEXT_PUBLIC_STORAGE_SUPABASE_ANON_KEY;
  const toMainProject = mainUrl && String(url).startsWith(mainUrl);
  return storageKey && !toMainProject ? storageKey : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits until the phone / PC is online again (max ~2 minutes). */
async function waitForOnline(onStatus) {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return;
  onStatus?.('Waiting for internet…');
  const started = Date.now();
  while (navigator.onLine === false && Date.now() - started < 120000) await sleep(1500);
}

function sizeError(status, message) {
  return status === 413 || /maximum allowed size|too large|exceeded/i.test(message || '');
}

const SIZE_MSG =
  'Video is bigger than the Supabase upload limit. Compress the video or raise the limit in Supabase → Storage → Settings.';

class FatalUploadError extends Error {}

/** Old simple upload (one request). */
function putUpload({ signedUrl, file, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl, true);
    const anonKey = pickAnonKey(signedUrl);
    if (anonKey) xhr.setRequestHeader('apikey', anonKey);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', 'max-age=3600');
    xhr.setRequestHeader('content-type', file.type || 'video/mp4');
    xhr.timeout = 15 * 60 * 1000;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(true);
      let message = `Upload failed (${xhr.status}).`;
      try {
        const body = JSON.parse(xhr.responseText || '{}');
        message = body.message || body.error || message;
      } catch {
        // keep default
      }
      if (/already exists|duplicate/i.test(message)) return resolve(true); // earlier try already finished
      if (sizeError(xhr.status, message)) return reject(new FatalUploadError(SIZE_MSG));
      if ([400, 401, 403].includes(xhr.status)) return reject(new FatalUploadError(message));
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error('Internet connection dropped during upload.'));
    xhr.ontimeout = () => reject(new Error('Upload timed out.'));
    xhr.send(file);
  });
}

const b64 = (v) => btoa(unescape(encodeURIComponent(String(v))));
const CHUNK = 6 * 1024 * 1024; // Supabase resumable uploads use 6 MB pieces

/**
 * Resumable upload (TUS): the video is sent in 6 MB pieces.
 * If the internet drops, it continues from the last piece instead of starting again.
 */
async function resumableUpload({ uploadBase, token, bucket, path, file, onProgress, onStatus }) {
  const endpoint = `${uploadBase}/storage/v1/upload/resumable/sign`;
  const apikey = pickAnonKey(uploadBase);
  const baseHeaders = {
    'Tus-Resumable': '1.0.0',
    'x-signature': token,
    ...(apikey ? { apikey } : {}),
  };

  const create = await fetch(endpoint, {
    method: 'POST',
    headers: {
      ...baseHeaders,
      'Upload-Length': String(file.size),
      'Upload-Metadata': [
        `bucketName ${b64(bucket)}`,
        `objectName ${b64(path)}`,
        `contentType ${b64(file.type || 'video/mp4')}`,
        `cacheControl ${b64('3600')}`,
      ].join(','),
    },
  });
  if (create.status !== 201) {
    const text = await create.text().catch(() => '');
    if (/already exists|duplicate/i.test(text)) return true; // earlier try already finished
    if (sizeError(create.status, text)) throw new FatalUploadError(SIZE_MSG);
    const err = new Error(`Resumable upload not available (${create.status}).`);
    err.noResumable = true;
    throw err;
  }
  let location = create.headers.get('Location') || create.headers.get('location');
  if (!location) {
    const err = new Error('Resumable upload not available (no location).');
    err.noResumable = true;
    throw err;
  }
  if (location.startsWith('/')) location = new URL(location, uploadBase).toString();

  let offset = 0;
  let failures = 0;
  while (offset < file.size) {
    try {
      const chunk = file.slice(offset, Math.min(offset + CHUNK, file.size));
      const res = await fetch(location, {
        method: 'PATCH',
        headers: {
          ...baseHeaders,
          'Upload-Offset': String(offset),
          'Content-Type': 'application/offset+octet-stream',
        },
        body: chunk,
      });
      if (res.status === 204 || res.status === 200) {
        const next = Number(res.headers.get('Upload-Offset'));
        offset = Number.isFinite(next) && next > offset ? next : offset + chunk.size;
        failures = 0;
        onProgress?.(Math.min(100, Math.round((offset / file.size) * 100)));
        continue;
      }
      const text = await res.text().catch(() => '');
      if (sizeError(res.status, text)) throw new FatalUploadError(SIZE_MSG);
      if (res.status === 404 || res.status === 410) {
        throw new Error('Upload session expired.');
      }
      if (res.status !== 409) throw new Error(`Upload piece failed (${res.status}).`);
      // 409 = offset mismatch → ask the server where to continue
    } catch (err) {
      if (err instanceof FatalUploadError || /expired/.test(err.message)) throw err;
      failures += 1;
      if (failures > 8) throw new Error('Internet kept dropping during upload.');
      onStatus?.(`Connection problem – continuing (try ${failures}/8)…`);
      await waitForOnline(onStatus);
      await sleep(Math.min(20000, 1500 * 2 ** (failures - 1)));
    }
    // Ask the server how much it already has
    try {
      const head = await fetch(location, { method: 'HEAD', headers: baseHeaders });
      const have = Number(head.headers.get('Upload-Offset'));
      if (head.ok && Number.isFinite(have)) offset = have;
      onStatus?.('Uploading…');
    } catch {
      // try again in the loop
    }
  }
  onProgress?.(100);
  return true;
}

/**
 * Uploads one video with progress (0–100).
 * 1) Resumable upload in pieces (continues after internet drops)
 * 2) If that is not possible: simple upload, retried automatically up to 4 times.
 * Pass getFreshUrl() to get a new signed URL for a retry.
 */
export async function uploadWithProgress({ signedUrl, token, uploadBase, bucket, path, file, onProgress, onStatus, getFreshUrl }) {
  let info = { signedUrl, token, uploadBase, bucket, path };
  let useResumable = Boolean(token && uploadBase && bucket && path && typeof fetch !== 'undefined');
  let lastError = null;

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await waitForOnline(onStatus);
      if (attempt > 1) onStatus?.(`Retrying upload (${attempt}/5)…`);
      else onStatus?.('Uploading…');
      if (useResumable) {
        try {
          return await resumableUpload({ ...info, file, onProgress, onStatus });
        } catch (err) {
          if (!err.noResumable) throw err;
          useResumable = false; // fall back to simple upload
        }
      }
      return await putUpload({ signedUrl: info.signedUrl, file, onProgress });
    } catch (err) {
      lastError = err;
      if (err instanceof FatalUploadError) throw err;
      if (attempt === 5) break;
      await sleep(Math.min(30000, 2000 * 2 ** (attempt - 1)));
      // Signed links expire after some time – get a fresh one for the retry
      if (getFreshUrl) {
        try {
          const fresh = await getFreshUrl();
          if (fresh?.signedUrl) info = { ...info, ...fresh };
        } catch {
          // keep old link
        }
      }
    }
  }
  throw new Error(
    `${lastError?.message || 'Upload failed.'} Tried 5 times. Check your internet (keep this screen open) and tap Retry.`
  );
}

/** Keeps the phone screen on while uploading (where the browser supports it). */
export async function keepScreenOn() {
  try {
    if (typeof navigator !== 'undefined' && navigator.wakeLock?.request) {
      return await navigator.wakeLock.request('screen');
    }
  } catch {
    // not allowed – ignore
  }
  return null;
}

/** Parses CSV / TXT captions: one caption per line (first column), header "caption" skipped. */
export function parseCaptionsCsv(text) {
  const rows = [];
  let field = '';
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  const captions = rows.map((r) => (r[0] || '').trim()).filter(Boolean);
  if (captions.length && /^caption(s)?$/i.test(captions[0])) captions.shift();
  return captions.slice(0, 200);
}

export function formatNum(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 10_000) return (v / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return v.toLocaleString();
}

export function toLocalInputValue(date) {
  const d = new Date(date);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}
