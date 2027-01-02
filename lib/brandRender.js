'use client';

/**
 * Brand Studio renderer (runs in the browser, no server cost).
 * Draws the video on a canvas with a watermark text and/or logo,
 * records it with MediaRecorder (keeps the audio) and returns a new File.
 *
 * MP4 output needs a browser with MP4 MediaRecorder support (Chrome / Edge 126+, Safari 14.1+).
 * Instagram accepts MP4 only, so `canPublish` tells the uploader whether the result can go to IG.
 */

const STORAGE_KEY = 'rm_brand_studio_v1';

export const DEFAULT_BRAND = {
  enabled: false,
  text: '',
  logo: '', // data URL
  position: 'bottom-right', // top-left | top-right | bottom-left | bottom-right | center
  opacity: 0.85,
  size: 'medium', // small | medium | large
  output: 'instagram', // gallery | instagram | both
};

export function loadBrand() {
  if (typeof window === 'undefined') return { ...DEFAULT_BRAND };
  try {
    return { ...DEFAULT_BRAND, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}) };
  } catch {
    return { ...DEFAULT_BRAND };
  }
}

export function saveBrand(brand) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(brand));
  } catch {
    // Logo too big for localStorage → keep the rest
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...brand, logo: '' }));
    } catch {
      // ignore
    }
  }
}

export function brandHasMark(brand) {
  return Boolean(brand?.text?.trim() || brand?.logo);
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickMime() {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  return MIME_CANDIDATES.find((m) => {
    try {
      return MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  }) || null;
}

export function browserCanBrand() {
  if (typeof window === 'undefined') return { ok: false, mp4: false };
  const mime = pickMime();
  const canvasStream = typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  return { ok: Boolean(mime && canvasStream), mp4: Boolean(mime && mime.startsWith('video/mp4')) };
}

export function downloadFile(file, name) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || file.name || 'reel.mp4';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let audioCtx = null;
function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') audioCtx = new Ctx();
  return audioCtx;
}

function drawMark(ctx, w, h, brand, logo) {
  const scale = { small: 0.028, medium: 0.04, large: 0.055 }[brand.size] || 0.04;
  const pad = Math.round(Math.min(w, h) * 0.04);
  const fontPx = Math.max(14, Math.round(h * scale));
  const text = (brand.text || '').trim();

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.1, Number(brand.opacity) || 0.85));
  ctx.font = `700 ${fontPx}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  const textW = text ? ctx.measureText(text).width : 0;
  const logoH = logo ? Math.round(fontPx * 1.8) : 0;
  const logoW = logo ? Math.round((logo.width / logo.height) * logoH) : 0;
  const gap = logo && text ? Math.round(fontPx * 0.4) : 0;
  const boxW = logoW + gap + textW;
  const boxH = Math.max(logoH, text ? fontPx * 1.2 : 0);

  let x = pad;
  let y = pad;
  if (brand.position.includes('right')) x = w - pad - boxW;
  if (brand.position.includes('bottom')) y = h - pad - boxH - Math.round(h * 0.08); // above IG caption area
  if (brand.position === 'center') {
    x = (w - boxW) / 2;
    y = (h - boxH) / 2;
  }

  if (logo) ctx.drawImage(logo, x, y + (boxH - logoH) / 2, logoW, logoH);
  if (text) {
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = Math.round(fontPx * 0.25);
    ctx.lineWidth = Math.max(2, Math.round(fontPx * 0.08));
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(text, x + logoW + gap, y + boxH / 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x + logoW + gap, y + boxH / 2);
  }
  ctx.restore();

  // Free plan: small "Made with Reelmaster" watermark
  if (brand.watermarkText) {
    const wm = Math.max(12, Math.round(h * 0.022));
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.font = `600 ${wm}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 4;
    const tw = ctx.measureText(brand.watermarkText).width;
    const x = brand.position === 'top-left' ? w - pad - tw : pad;
    const y = brand.position.startsWith('top') || brand.position === 'center' ? h - pad - Math.round(h * 0.08) : pad + wm;
    ctx.fillText(brand.watermarkText, x, y);
    ctx.restore();
  }
}

/**
 * @returns {Promise<{ file: File, mp4: boolean }>}
 */
export async function renderBranded(file, brand, { onProgress } = {}) {
  const mime = pickMime();
  if (!mime) throw new Error('Is browser mein Brand Studio nahi chal sakta. Chrome ka latest version use karein.');

  const logo = await loadImage(brand.logo);
  const srcUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = srcUrl;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';

  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('Video open nahi hua (format support nahi).'));
    });

    const w = video.videoWidth || 1080;
    const h = video.videoHeight || 1920;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const stream = canvas.captureStream(30);

    // Audio through Web Audio so it is recorded but not played on the speaker
    const ac = getAudioContext();
    let audioNode = null;
    if (ac) {
      try {
        if (ac.state === 'suspended') await ac.resume();
        const source = ac.createMediaElementSource(video);
        const dest = ac.createMediaStreamDestination();
        source.connect(dest);
        audioNode = source;
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      } catch {
        video.muted = true; // no audio capture possible → silent video rather than failure
      }
    } else {
      video.muted = true;
    }

    const bitrate = Math.min(12_000_000, Math.max(4_000_000, Math.round(w * h * 30 * 0.12)));
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 128000 });
    const chunks = [];
    recorder.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve;
    });

    let raf = 0;
    const draw = () => {
      ctx.drawImage(video, 0, 0, w, h);
      drawMark(ctx, w, h, brand, logo);
      if (duration) onProgress?.(Math.min(0.99, video.currentTime / duration));
      if (!video.ended && !video.paused) raf = requestAnimationFrame(draw);
    };

    recorder.start(1000);
    await video.play();
    draw();

    await new Promise((resolve, reject) => {
      video.onended = resolve;
      video.onerror = () => reject(new Error('Video render ke beech ruk gaya.'));
      // Tab in background pauses rAF → keep drawing with a timer too
      const keep = setInterval(() => {
        if (video.ended) {
          clearInterval(keep);
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        drawMark(ctx, w, h, brand, logo);
      }, 100);
      video.addEventListener('ended', () => clearInterval(keep), { once: true });
    });

    cancelAnimationFrame(raf);
    ctx.drawImage(video, 0, 0, w, h);
    drawMark(ctx, w, h, brand, logo);
    await new Promise((r) => setTimeout(r, 150));
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    try {
      audioNode?.disconnect();
    } catch {
      // ignore
    }

    const mp4 = mime.startsWith('video/mp4');
    const type = mp4 ? 'video/mp4' : 'video/webm';
    const base = (file.name || 'reel').replace(/\.[^.]+$/, '');
    const out = new File(chunks, `${base}-branded.${mp4 ? 'mp4' : 'webm'}`, { type });
    if (!out.size) throw new Error('Branded video khaali bana — dobara try karein.');
    onProgress?.(1);
    return { file: out, mp4 };
  } finally {
    URL.revokeObjectURL(srcUrl);
    video.removeAttribute('src');
    video.load();
  }
}
