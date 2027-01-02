// Logo Branding Video API (your separate service that puts the logo on the video).
//
// Vercel environment variables:
//   LOGO_API_URL          POST endpoint that starts a job            (required to use the API)
//   LOGO_API_KEY          sent as "Authorization: Bearer <key>" and "x-api-key" (optional)
//   LOGO_API_STATUS_URL   GET endpoint for job status, "{id}" is replaced with the job id (optional;
//                         default: LOGO_API_URL + "/" + id)
//
// Request sent (JSON):
//   { video_url, logo_url, position, opacity, size, watermark, watermark_text }
// Accepted responses (any of these field names work):
//   ready   → { url | temp_url | tempUrl | output_url | outputUrl | result_url | processed_url | video_url }
//   pending → { job_id | jobId | id | task_id, status: "queued" | "processing" | ... }
//   failed  → { status: "failed" | "error", error | message }
// Nested under "data" or "result" is fine too.

const URL_KEYS = ['temp_url', 'tempUrl', 'output_url', 'outputUrl', 'result_url', 'resultUrl', 'processed_url', 'processedUrl', 'url', 'video_url', 'videoUrl', 'download_url'];
const ID_KEYS = ['job_id', 'jobId', 'task_id', 'taskId', 'id'];
const FAIL = ['failed', 'error', 'errored', 'cancelled', 'canceled'];

export const WATERMARK_TEXT = 'Made with Reelmaster';

export function logoApiConfigured() {
  return Boolean(process.env.LOGO_API_URL);
}

function headers() {
  const key = process.env.LOGO_API_KEY;
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(key ? { Authorization: `Bearer ${key}`, 'x-api-key': key } : {}),
  };
}

function layers(json) {
  const out = [json];
  for (const k of ['data', 'result', 'output', 'job']) if (json && typeof json[k] === 'object' && json[k]) out.push(json[k]);
  return out;
}

/** Normalises any response shape to { state: 'ready'|'pending'|'failed', url?, jobId?, error? } */
export function parseLogoResponse(json, { videoUrl } = {}) {
  let url = null;
  let jobId = null;
  let status = '';
  let error = '';
  for (const o of layers(json)) {
    if (!o || typeof o !== 'object') continue;
    for (const k of URL_KEYS) {
      const v = o[k];
      // never take back the input video as the result
      if (!url && typeof v === 'string' && /^https?:\/\//i.test(v) && v !== videoUrl) url = v;
    }
    for (const k of ID_KEYS) if (!jobId && (typeof o[k] === 'string' || typeof o[k] === 'number')) jobId = String(o[k]);
    if (!status && typeof (o.status || o.state) === 'string') status = String(o.status || o.state).toLowerCase();
    if (!error && (o.error || o.message)) error = String(typeof o.error === 'object' ? o.error.message || JSON.stringify(o.error) : o.error || o.message);
  }
  if (FAIL.includes(status)) return { state: 'failed', error: error || 'Logo API could not process this video.' };
  if (url && (!status || ['done', 'completed', 'complete', 'success', 'succeeded', 'finished', 'ready'].includes(status))) {
    return { state: 'ready', url };
  }
  if (jobId) return { state: 'pending', jobId, status };
  if (url) return { state: 'ready', url };
  return { state: 'failed', error: error || 'Logo API gave no video URL.' };
}

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { error: text.slice(0, 200) || `HTTP ${res.status}` };
  }
}

/** Starts processing. */
export async function startLogoJob({ videoUrl, logoUrl, position, opacity, size, watermark }) {
  const res = await fetch(process.env.LOGO_API_URL, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      video_url: videoUrl,
      logo_url: logoUrl,
      position,
      opacity,
      size,
      watermark: Boolean(watermark),
      watermark_text: watermark ? WATERMARK_TEXT : null,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(50000),
  });
  const json = await readJson(res);
  if (!res.ok) return { state: 'failed', error: parseLogoResponse(json).error || `Logo API error (HTTP ${res.status}).` };
  return parseLogoResponse(json, { videoUrl });
}

/** Checks a running job. */
export async function checkLogoJob(jobId, { videoUrl } = {}) {
  const tpl = process.env.LOGO_API_STATUS_URL;
  const url = tpl
    ? tpl.replace('{id}', encodeURIComponent(jobId))
    : `${String(process.env.LOGO_API_URL).replace(/\/+$/, '')}/${encodeURIComponent(jobId)}`;
  const res = await fetch(url, { headers: headers(), cache: 'no-store', signal: AbortSignal.timeout(20000) });
  const json = await readJson(res);
  if (res.status === 404) return { state: 'failed', error: 'Logo job not found.' };
  if (!res.ok) return { state: 'pending', jobId, status: `http_${res.status}` }; // temporary problem → keep polling
  const parsed = parseLogoResponse(json, { videoUrl });
  if (parsed.state === 'pending' && !parsed.jobId) parsed.jobId = jobId;
  return parsed;
}
