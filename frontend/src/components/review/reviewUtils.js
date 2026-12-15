// Helpers for the review player.

export const FPS_OPTIONS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];
export const DRAW_COLORS = ['#E5461C', '#FFD23F', '#2C5FD3', '#FFFFFF'];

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
