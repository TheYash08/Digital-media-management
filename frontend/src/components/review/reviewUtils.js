import { useCallback, useRef, useSyncExternalStore } from 'react';

// Helpers for the review player.

export const FPS_OPTIONS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];
// Pen colours that show up on any picture.
export const DRAW_COLORS = ['#A78BFA', '#FFFFFF', '#0B0A10', '#FFD23F'];
export const DRAW_COLOR_NAMES = { '#A78BFA': 'Purple', '#FFFFFF': 'White', '#0B0A10': 'Black', '#FFD23F': 'Yellow' };

// 00:00:04:15 style timecode (hours:minutes:seconds:frames).
export const timecode = (ms, fps = 30) => {
  if (ms == null || !Number.isFinite(ms)) return '--:--:--:--';
  const rate = Math.round(fps) || 30;
  const totalFrames = Math.floor((ms / 1000) * fps + 1e-6);
  const frames = totalFrames % rate;
  const totalSeconds = Math.floor(totalFrames / rate);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:${pad(totalSeconds % 60)}:${pad(frames)}`;
};

// 0:04 style, for compact labels.
export const shortTime = (ms) => {
  if (ms == null) return '';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Reads duration and size from a local video file, and checks the browser can
// play it (ProRes and some HEVC files can't be played in Chrome).
export const readVideoMeta = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  const done = (fn) => (arg) => { URL.revokeObjectURL(url); video.removeAttribute('src'); fn(arg); };
  video.onloadedmetadata = done(() => {
    if (!video.videoWidth || !Number.isFinite(video.duration)) {
      reject(new Error("This browser can't play that file, so the client couldn't either. Export the draft as an H.264 MP4."));
      return;
    }
    resolve({ durationMs: Math.round(video.duration * 1000), width: video.videoWidth, height: video.videoHeight });
  });
  video.onerror = done(() => reject(new Error("This browser can't play that file, so the client couldn't either. Export the draft as an H.264 MP4.")));
  video.src = url;
});

// Where the picture actually sits inside a box when it's letterboxed
// (object-fit: contain). Drawings are stored relative to this rectangle.
export const contentRect = (boxW, boxH, videoW, videoH) => {
  if (!boxW || !boxH || !videoW || !videoH) return { x: 0, y: 0, w: boxW, h: boxH };
  const scale = Math.min(boxW / videoW, boxH / videoH);
  const w = videoW * scale;
  const h = videoH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
};

// Paints strokes ({ c, w, t?, p: [[x, y], ...] } in 0..1) onto a canvas.
export const paintStrokes = (ctx, strokes, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const scale = Math.max(w, h) / 900;
  for (const s of strokes || []) {
    if (!s.p?.length) continue;
    ctx.strokeStyle = s.c;
    ctx.fillStyle = s.c;
    ctx.lineWidth = Math.max(2, s.w * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4 * scale;
    const pts = s.p.map(([x, y]) => [x * w, y * h]);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    if (s.t === 'arrow' && pts.length >= 2) {
      const [x1, y1] = pts[pts.length - 2];
      const [x2, y2] = pts[pts.length - 1];
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(12, s.w * scale * 4);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 7), y2 - head * Math.sin(angle - Math.PI / 7));
      ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 7), y2 - head * Math.sin(angle + Math.PI / 7));
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.shadowBlur = 0;
};

// ---------- How times are written ----------
export const TIME_FORMATS = { frames: 'Frames', standard: 'Standard', timecode: 'Timecode' };
// `brief` drops the hours from a timecode while they are zero.
export const formatTime = (ms, fps, format, brief = false) => {
  if (ms == null || !Number.isFinite(ms)) return '';
  if (format === 'frames') return String(Math.floor((ms / 1000) * fps + 1e-6));
  if (format === 'standard') return shortTime(ms);
  const t = timecode(ms, fps);
  return brief ? t.replace(/^00:/, '') : t;
};

// ---------- The playhead ----------
// The time changes 60 times a second while playing. It lives here, outside
// React state, so only the few parts that show it are drawn again.
export const createClock = () => {
  let ms = 0;
  const listeners = new Set();
  return {
    get: () => ms,
    set: (next) => { if (next !== ms) { ms = next; listeners.forEach((fn) => fn()); } },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };
};
// Draws the component again only when pick(ms) gives a different answer.
export const useClock = (clock, pick = (ms) => ms) => useSyncExternalStore(clock.subscribe, () => pick(clock.get()));

// A function that always runs its newest version but never changes identity,
// so passing it down doesn't redraw memoised lists.
export const useEvent = (fn) => {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args) => ref.current(...args), []);
};

// ---------- Keeping comments up to date ----------
// Comments that didn't change keep their object, so their rows aren't redrawn.
export const mergeComments = (old = [], changed = [], removed = []) => {
  const before = new Map(old.map((c) => [c.id, c]));
  const news = changed.filter((c) => before.get(c.id)?.updatedAt !== c.updatedAt);
  const gone = new Set(removed.filter((id) => before.has(id)));
  if (!news.length && !gone.size) return old;
  const next = new Map(old.filter((c) => !gone.has(c.id) && !gone.has(c.parentId)).map((c) => [c.id, c]));
  news.forEach((c) => next.set(c.id, c));
  return [...next.values()];
};
// After loading everything again. Files are taken fresh: their links run out.
export const keepSame = (old = [], next = []) => {
  const before = new Map(old.map((c) => [c.id, c]));
  return next.map((c) => (before.get(c.id)?.updatedAt === c.updatedAt && !c.attachments?.length ? before.get(c.id) : c));
};
export const putComment = (list, c) => (list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c]);
export const withReaction = (c, emoji, on, name) => {
  const list = c.reactions || [];
  const at = list.find((r) => r.emoji === emoji);
  if (!at) return on ? { ...c, reactions: [...list, { emoji, count: 1, names: [name], mine: true }] } : c;
  if (at.mine === on) return c;
  const next = { ...at, mine: on, count: at.count + (on ? 1 : -1), names: on ? [...at.names, name] : at.names.filter((n) => n !== name) };
  return { ...c, reactions: list.map((r) => (r === at ? next : r)).filter((r) => r.count > 0) };
};

// ---------- Hashtags ----------
export const TAG_RE = /#[\p{L}\p{N}_-]{2,40}/gu;
export const tagsIn = (text) => (text.match(TAG_RE) || []).map((t) => t.toLowerCase());

// ---------- Captions (SRT and VTT) ----------
const cueMs = (s) => {
  const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{3})/);
  return m ? ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]) : null;
};
export const parseCaptions = (text) => text.replace(/\r\n?/g, '\n').split(/\n{2,}/).map((block) => {
  const lines = block.split('\n');
  const i = lines.findIndex((l) => l.includes('-->'));
  if (i < 0) return null;
  const [from, to] = lines[i].split('-->').map(cueMs);
  const words = lines.slice(i + 1).join('\n').replace(/<[^>]*>|\{[^}]*\}/g, '').trim();
  return from != null && to != null && words ? { from, to, text: words } : null;
}).filter(Boolean).sort((a, b) => a.from - b.from);
// The line on screen at `ms`, or -1. Halves the list each step.
export const cueAt = (cues, ms) => {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].from <= ms) lo = mid + 1; else hi = mid - 1;
  }
  return hi >= 0 && ms < cues[hi].to ? hi : -1;
};

// ---------- Small helpers ----------
export const remembered = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
export const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private window */ } };
export const saveText = (name, text, type = 'text/plain') => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
// A cell for a spreadsheet file. The quote stops Excel running text that looks like a formula.
export const csvCell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""')}"`;
