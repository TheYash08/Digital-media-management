import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  Play, Pause, Captions, ChevronDown, ChevronLeft, ChevronRight, Volume2, VolumeX, Maximize, PenLine, MoveUpRight, Undo2,
  Download, X, Repeat, SlidersHorizontal
} from 'lucide-react';
import {
  contentRect, createClock, formatTime, paintStrokes, parseCaptions, remember, remembered, useClock, useEvent,
  DRAW_COLORS, DRAW_COLOR_NAMES, TIME_FORMATS
} from './reviewUtils';
import { mentionIds } from './mentions';
import { stopVoice } from './VoiceNote';
import { Timeline } from './Timeline';
import { CommentsPanel } from './CommentsPanel';
import { CaptionLine, DetailsPanel, TranscriptPanel } from './DetailsPanel';
import { formatFileSize } from '../../services/fileService';
import { DropMenu } from '../ui/menu';
import SlideTabs from '../ui/tabs';

// Sliders and ticks only need the arrow keys; the other shortcuts still work.
const isTyping = (el, key) => {
  if (el?.tagName === 'INPUT' && (el.type === 'range' || el.type === 'checkbox')) return key.startsWith('Arrow') || (key === ' ' && el.type === 'checkbox');
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

const KEYS = [['Space', 'Play or pause'], ['J K L', 'Back, stop, forward. Press again to go faster'], ['← →', 'One frame'], ['Shift ← →', 'One second'], ['C', 'Write a comment'], ['D', 'Draw on the frame'], ['M', 'Sound on or off'], ['R', 'Repeat the video'], ['Esc', 'Cancel']];

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const NO_CUES = [];

const Readout = ({ clock, fps, format, durationMs }) => {
  const now = useClock(clock, (ms) => formatTime(ms, fps, format));
  return <>{now}<span className="max-sm:hidden side:max-lg:hidden text-mute-dark"> / {formatTime(durationMs, fps, format)}</span></>;
};

// The review screen: the video, its timeline with comment markers, drawing
// tools and the comments. Used by the team page and the client's share link.
// It fills the space it is given; the page around it brings the top bar.
//
// viewer: { kind: 'team' | 'guest', id, name, canResolve, allowInternal, canDelete(comment) }; keep it the same object between renders
export const ReviewPlayer = ({
  assets, activeAssetId, onSelectAsset, comments, viewer, onPost, onResolve, onDelete, onReact,
  attach,       // (assetId, file, meta, onProgress) => id; leave out when files can't be stored
  seenAt, onSeen, // comments after this moment are new
  loadCaptions, onSetCaptions, onRemoveCaptions,
  title,
  asideTop,     // what sits above the comments
  details,      // what sits on top of the Details tab
  footer,       // stays at the bottom on phones (the client's decision)
  timeRef,      // kept at the current moment, for opening Compare there
  overlay,      // covers the picture for a moment (approval)
  panelOpen = true, onPanel, // the side panel on wide screens
  people = []   // team members who can be @mentioned (team view only)
}) => {
  const asset = assets.find((a) => a.id === activeAssetId) || assets[assets.length - 1];
  const fps = asset?.fps || 30;
  const frameMs = 1000 / fps;

  const videoRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const fullRef = useRef(null);
  const composerRef = useRef(null);
  const draftText = useRef('');
  const srcCache = useRef(new Map());

  const [clock] = useState(createClock);
  const setTimeMs = clock.set;
  const [durationMs, setDurationMs] = useState(asset?.durationMs || 0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);
  const [format, setFormat] = useState(() => { const f = remembered('velnox_time_format', 'timecode'); return TIME_FORMATS[f] ? f : 'timecode'; });
  const [tab, setTab] = useState('comments');
  const [cues, setCues] = useState(NO_CUES);
  const [showCaptions, setShowCaptions] = useState(() => remembered('velnox_captions', 'on') === 'on');
  const [shuttle, setShuttle] = useState(0); // J/L speed: -4 to 4, 0 when not shuttling
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [videoError, setVideoError] = useState('');

  const [drawMode, setDrawMode] = useState(false);
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(DRAW_COLORS[0]);
  const [draft, setDraft] = useState([]);
  const drawingRef = useRef(null);

  const [activeId, setActiveId] = useState(null);
  const [showKeys, setShowKeys] = useState(false);
  const [waiting, setWaiting] = useState([]); // comments on their way to the server
  const [reveal, setReveal] = useState(0);    // counts comments sent, to clear filters that would hide one
  const jump = useRef(null);                  // a comment to open once its version is on screen

  // Until someone plays or seeks, show a still from inside the video: films
  // often open on black, which looks like a broken player.
  const stillRef = useRef(null);
  const posing = useRef(null);
  const [touched, setTouched] = useState(false);
  const [still, setStill] = useState(false);

  // Playback quality: the original, or a smaller copy made by the worker
  // (smoother on slow connections). Falls back to the original.
  const [quality, setQuality] = useState('original');
  const readyCopies = (asset?.renditions || []).filter((r) => r.status === 'ready' && r.playbackUrl);
  const current = quality === 'original' ? null : readyCopies.find((r) => r.kind === quality);
  const freshUrl = current ? current.playbackUrl : asset?.playbackUrl;
  const cacheKey = `${asset?.id}:${current ? quality : 'original'}`;
  const resumeAt = useRef(null);

  // Keep the first signed URL for each version/quality so polling (which
  // hands out fresh URLs) doesn't reload the video mid-review.
  const src = useMemo(() => {
    if (!freshUrl) return null;
    if (!srcCache.current.has(cacheKey)) srcCache.current.set(cacheKey, freshUrl);
    return srcCache.current.get(cacheKey);
  }, [cacheKey, freshUrl]);

  const changeQuality = (q) => {
    const v = videoRef.current;
    resumeAt.current = v ? { t: v.currentTime, play: !v.paused } : null;
    setQuality(q);
  };

  // Reset when switching versions.
  useEffect(() => {
    setQuality('original');
    setShuttle(0);
    setTouched(false);
    setStill(false);
    posing.current = null;
    setTimeMs(0);
    setPlaying(false);
    setActiveId(null);
    setDraft([]);
    setDrawMode(false);
    setVideoError('');
    setDurationMs(asset?.durationMs || 0);
    const c = jump.current;
    jump.current = null;
    if (c && c.assetId === asset?.id) {
      setActiveId(c.id);
      if (c.timeMs != null) { setTouched(true); setTimeMs(c.timeMs + 1); resumeAt.current = { t: (c.timeMs + 1) / 1000, play: false }; }
    }
  }, [asset?.id, asset?.durationMs, setTimeMs]);

  // Captions for this version, if it has any.
  const getCaptions = useEvent(loadCaptions || (() => Promise.resolve({})));
  const readCaptions = useCallback(async () => {
    try { setCues(parseCaptions((await getCaptions(asset.id)).captions?.body || '')); } catch { setCues(NO_CUES); }
  }, [asset?.id, getCaptions]);
  useEffect(() => { setCues(NO_CUES); if (asset?.captions) readCaptions(); }, [asset?.captions, readCaptions]);
  useEffect(() => { if (tab === 'transcript' && !cues.length) setTab('comments'); }, [tab, cues.length]);

  useEffect(() => { if (!timeRef) return undefined; timeRef.current = clock.get(); return clock.subscribe(() => { timeRef.current = clock.get(); }); }, [clock, timeRef]);

  // Moments commented on in this version, in order.
  const { markers, drawn, count } = useMemo(() => {
    const top = [...comments, ...waiting].filter((c) => c.assetId === asset?.id && !c.parentId);
    const timed = top.filter((c) => c.timeMs != null).sort((a, b) => a.timeMs - b.timeMs);
    return { markers: timed, drawn: timed.filter((c) => c.drawing), count: top.length };
  }, [comments, waiting, asset?.id]);

  // ---------- Video ----------
  const video = () => videoRef.current;
  const touch = useCallback(() => {
    if (posing.current && video()) video().currentTime = 0;
    posing.current = null;
    setTouched(true);
  }, []);

  // Track the playhead smoothly while playing.
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    const tick = () => {
      const v = video();
      if (v) setTimeMs(Math.round(v.currentTime * 1000));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, setTimeMs]);

  const seek = useCallback((ms) => {
    const v = video();
    if (!v) return;
    touch();
    const max = (durationMs || v.duration * 1000 || 0);
    const clamped = Math.max(0, Math.min(ms, max ? max - 1 : ms));
    v.currentTime = clamped / 1000;
    setTimeMs(Math.round(clamped));
  }, [durationMs, touch, setTimeMs]);

  const pause = useCallback(() => { setShuttle(0); const v = video(); if (v && !v.paused) v.pause(); }, []);
  const togglePlay = useCallback(() => {
    const v = video();
    if (!v) return;
    if (shuttle < 0) { setShuttle(0); return; }
    if (v.paused) {
      touch();
      setDrawMode(false);
      setActiveId(null);
      stopVoice();
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [shuttle, touch]);

  // L plays, then doubles the speed. J runs backwards the same way.
  const forward = () => {
    if (video()?.paused) { setShuttle(0); togglePlay(); } else setShuttle((s) => Math.min(4, (s || 1) * 2));
  };
  const backward = () => {
    touch();
    setShuttle((s) => (s < 0 ? Math.max(-4, s * 2) : -1));
    const v = video();
    if (v && !v.paused) v.pause();
  };
  // Browsers can't play backwards, so step back as fast as frames arrive.
  useEffect(() => {
    if (shuttle >= 0) return undefined;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      const v = video();
      if (v && !v.seeking) {
        const t = Math.max(0, v.currentTime + ((now - last) / 1000) * shuttle);
        last = now;
        v.currentTime = t;
        setTimeMs(Math.round(t * 1000));
        if (!t) { setShuttle(0); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shuttle, setTimeMs]);

  // Step to the next/previous frame, landing inside the frame.
  const stepFrames = useCallback((n) => {
    pause();
    const v = video();
    if (!v) return;
    const frame = Math.round(v.currentTime * fps) + n;
    seek(((frame + 0.5) / fps) * 1000);
  }, [fps, pause, seek]);

  useEffect(() => { if (video()) video().playbackRate = rate * (shuttle > 0 ? shuttle : 1); }, [rate, shuttle, src]);
  useEffect(() => { if (video()) { video().muted = muted; video().volume = volume; } }, [muted, volume, src]);

  const goToComment = useEvent((c) => {
    if (c.assetId !== asset.id) { jump.current = c; onSelectAsset(c.assetId); return; }
    setActiveId(c.id);
    setDrawMode(false);
    if (c.timeMs != null) {
      pause();
      seek(c.timeMs + 1);
    }
  });
  const goTo = useEvent((ms) => seek(ms));
  const grab = useEvent(() => { pause(); setActiveId(null); });

  // ---------- Layout of the picture (for drawings) ----------
  const measure = useCallback(() => {
    const box = stageRef.current;
    const v = video();
    if (!box) return;
    const vw = v?.videoWidth || asset?.width;
    const vh = v?.videoHeight || asset?.height;
    setRect(contentRect(box.clientWidth, box.clientHeight, vw, vh));
  }, [asset?.width, asset?.height]);

  useEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (stageRef.current) ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, [measure]);

  // What to draw on the frame right now: the drawing in progress, or the
  // drawing of the comment you're looking at (while paused on its frame).
  const nearId = useClock(clock, (ms) => {
    if (drawMode || playing || !drawn.length) return null;
    const near = drawn.filter((c) => Math.abs(ms - c.timeMs) <= frameMs * 1.5);
    return (near.find((c) => c.id === activeId) || near[0])?.id || null;
  });
  const shown = useMemo(() => (drawMode ? draft : drawn.find((c) => c.id === nearId)?.drawing.strokes || null), [drawMode, draft, drawn, nearId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !rect.w) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.w * dpr);
    canvas.height = Math.round(rect.h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintStrokes(ctx, shown || [], rect.w, rect.h);
  }, [shown, rect]);

  const pointFrom = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * 10000) / 10000, Math.round(((e.clientY - r.top) / r.height) * 10000) / 10000];
  };
  const onDrawStart = (e) => {
    if (!drawMode) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointFrom(e);
    drawingRef.current = { c: color, w: 4, ...(tool === 'arrow' ? { t: 'arrow' } : {}), p: tool === 'arrow' ? [p, p] : [p] };
    setDraft((d) => [...d, drawingRef.current]);
  };
  const onDrawMove = (e) => {
    const s = drawingRef.current;
    if (!s) return;
    const p = pointFrom(e);
    if (s.t === 'arrow') {
      s.p = [s.p[0], p];
    } else {
      const last = s.p[s.p.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.002) return;
      s.p = [...s.p, p];
    }
    setDraft((d) => [...d.slice(0, -1), { ...s }]);
  };
  const onDrawEnd = () => { drawingRef.current = null; };

  const showPanel = (t) => { setTab(t); if (!panelOpen) onPanel?.(true); };
  const write = () => { pause(); showPanel('comments'); requestAnimationFrame(() => composerRef.current?.focus()); };

  const toggleDraw = () => {
    pause();
    touch();
    if (!drawMode) showPanel('comments');
    setDrawMode(!drawMode);
  };

  // ---------- Keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target, e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]') || e.target.closest?.('[role="menu"], [role="tablist"]')) return;
      const k = e.key.toLowerCase();
      // Someone moving with Tab expects Space to press the button they are on.
      if (k === ' ' && e.target.matches?.('button:focus-visible, a:focus-visible')) return;
      if (k === ' ') { e.preventDefault(); togglePlay(); }
      else if (k === 'k') { e.preventDefault(); if (shuttle || playing) pause(); else togglePlay(); }
      else if (k === 'arrowleft') { e.preventDefault(); e.shiftKey ? (pause(), seek(clock.get() - 1000)) : stepFrames(-1); }
      else if (k === 'arrowright') { e.preventDefault(); e.shiftKey ? (pause(), seek(clock.get() + 1000)) : stepFrames(1); }
      else if (k === 'j') { backward(); }
      else if (k === 'l') { forward(); }
      else if (k === 'c') { e.preventDefault(); write(); }
      else if (k === 'd') { toggleDraw(); }
      else if (k === 'm') { setMuted((m) => !m); }
      else if (k === 'r') { setLoop((v) => !v); }
      else if (k === 'escape') { setDrawMode(false); setActiveId(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---------- Posting ----------
  // Shown at once, with its files, and sent as soon as those have gone up. The
  // composer takes everything back if it can't be saved.
  const send = useEvent(async ({ body, files, pin, internal, parent }) => {
    const payload = {
      assetId: parent?.assetId || asset.id, body,
      mentions: mentionIds(body, people),
      ...(parent ? { parentId: parent.id } : {
        timeMs: pin ? Math.round(clock.get()) : null,
        drawing: draft.length ? { strokes: draft } : null,
        internal
      })
    };
    const temp = {
      ...payload, id: `new-${Date.now()}`, waiting: true, authorType: viewer.kind, userId: viewer.id, authorName: viewer.name, createdAt: new Date().toISOString(),
      mentions: people.filter((p) => payload.mentions.includes(p.id)),
      attachments: files.map((f) => ({ id: f.key, kind: f.kind, name: f.name, size: f.size, mimeType: f.mimeType, durationMs: f.durationMs, peaks: f.peaks, url: f.url }))
    };
    setWaiting((w) => [...w, temp]);
    if (!parent) {
      setActiveId(temp.id);
      setReveal((n) => n + 1);
      setDraft([]);
      setDrawMode(false);
    }
    try {
      const attachments = await Promise.all(files.map((f) => f.done));
      const comment = await onPost({ ...payload, attachments });
      if (!parent) setActiveId((cur) => (cur === temp.id && comment?.id ? comment.id : cur));
    } catch (err) {
      if (!parent && payload.drawing) setDraft((d) => (d.length ? d : payload.drawing.strokes));
      throw err;
    } finally {
      setWaiting((w) => w.filter((c) => c.id !== temp.id));
    }
  });
  const startWriting = useEvent(() => { pause(); touch(); });

  if (!asset) return null;
  const portrait = (asset.height || 9) > (asset.width || 16);
  const sideSize = Math.min(asset.width || 0, asset.height || 0);
  const badge = current ? current.kind : sideSize >= 2160 ? '4K' : sideSize >= 720 ? 'HD' : sideSize ? `${sideSize}p` : 'Auto';
  const copyName = `Original${asset.height ? `, ${Math.min(asset.width, asset.height)}p` : ''}`;
  const speed = shuttle < 0 ? shuttle : rate * (shuttle || 1);
  const icon = 'w-[18px] h-[18px]';
  const saveFile = (url) => { window.location.assign(url); };
  const pickFormat = (f) => { setFormat(f); remember('velnox_time_format', f); };
  const flipCaptions = () => { remember('velnox_captions', showCaptions ? 'off' : 'on'); setShowCaptions(!showCaptions); };
  const speeds = SPEEDS.map((x) => ({ label: x === 1 ? 'Normal' : `${x}×`, checked: rate === x, onClick: () => { setShuttle((v) => (v > 0 ? 0 : v)); setRate(x); } }));
  const qualities = [
    { label: copyName, hint: 'Best quality', checked: !current, onClick: () => changeQuality('original') },
    ...readyCopies.map((x) => ({ label: x.kind, hint: 'Smoother on slow internet', checked: current?.kind === x.kind, onClick: () => changeQuality(x.kind) })),
    asset.processing && { label: 'Making smaller copies…', disabled: true }
  ];
  const downloads = asset.downloadUrl ? [
    { label: copyName, hint: asset.size ? formatFileSize(asset.size) : '', onClick: () => saveFile(asset.downloadUrl) },
    ...(asset.renditions || []).map((x) => (x.status === 'ready' && x.downloadUrl
      ? { label: `${x.kind}, MP4`, hint: x.size ? formatFileSize(x.size) : '', onClick: () => saveFile(x.downloadUrl) }
      : { label: `${x.kind}, being made`, disabled: true }))
  ] : [];
  const tabs = [{ id: 'comments', label: 'Comments', count }, { id: 'details', label: 'Details' }, cues.length > 0 && { id: 'transcript', label: 'Transcript' }].filter(Boolean);

  return (
    <div className="flex-1 min-h-0 flex flex-col side:flex-row">
      {/* The video */}
      <section ref={fullRef} className="shrink-0 side:flex-1 min-w-0 min-h-0 flex flex-col bg-ink" aria-label="Video">
        <div
          ref={stageRef}
          style={{ '--ar': `${asset.width || 16} / ${asset.height || 9}` }}
          className={`relative w-full bg-black overflow-hidden aspect-[var(--ar)] side:aspect-auto side:flex-1 side:min-h-0 ${portrait ? 'max-h-[40dvh]' : 'max-h-[44dvh]'} side:max-h-none [:fullscreen_&]:max-h-none [:fullscreen_&]:flex-1`}
        >
          {src ? (
            <video
              key={cacheKey}
              ref={videoRef}
              src={src}
              className="absolute inset-0 w-full h-full object-contain"
              preload="auto"
              playsInline
              loop={loop}
              onClick={() => !drawMode && togglePlay()}
              onPlay={() => setPlaying(true)}
              onPause={() => { setPlaying(false); setShuttle((s) => (s > 0 ? 0 : s)); setTimeMs(Math.round((video()?.currentTime || 0) * 1000)); }}
              onLoadedData={(e) => {
                if (touched || asset.posterUrl || still) return;
                posing.current = 'out';
                e.currentTarget.currentTime = e.currentTarget.duration * 0.15;
              }}
              onSeeked={(e) => {
                const v = e.currentTarget;
                if (posing.current === 'out') {
                  const c = stillRef.current;
                  if (c) { c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); setStill(true); }
                  posing.current = 'back';
                  v.currentTime = 0;
                } else if (posing.current === 'back') posing.current = null;
                else if (shuttle >= 0) setTimeMs(Math.round(v.currentTime * 1000));
              }}
              onLoadedMetadata={(e) => {
                if (!asset.durationMs) setDurationMs(Math.round(e.currentTarget.duration * 1000));
                measure();
                // Pick up where we were after switching quality.
                if (resumeAt.current) {
                  const { t, play } = resumeAt.current;
                  resumeAt.current = null;
                  e.currentTarget.currentTime = t;
                  if (play) e.currentTarget.play().catch(() => {});
                }
              }}
              onEnded={() => setPlaying(false)}
              onError={() => {
                if (freshUrl && srcCache.current.get(cacheKey) !== freshUrl) {
                  srcCache.current.set(cacheKey, freshUrl); // link expired: take the fresh one
                  setVideoError('');
                  video()?.load();
                } else {
                  setVideoError("This video couldn't be played. Reload the page; if it still fails, the file may be in a format browsers can't play.");
                }
              }}
            />
          ) : (
            <p className="absolute inset-0 flex items-center justify-center text-body text-mute-dark">This version is still uploading.</p>
          )}
          {src && !touched && !videoError && !asset.unavailable && (
            <button type="button" onClick={togglePlay} aria-label="Play" className="group absolute inset-0 w-full h-full">
              {asset.posterUrl
                ? <img src={asset.posterUrl} alt="" className="absolute inset-0 w-full h-full object-contain" />
                : <canvas ref={stillRef} className={`absolute inset-0 w-full h-full object-contain transition-opacity ${still ? '' : 'opacity-0'}`} />}
              <span className="absolute left-1/2 top-1/2 -ml-8 -mt-8 w-16 h-16 rounded-full bg-white text-ink flex items-center justify-center transition-transform duration-150 group-hover:scale-105 group-active:scale-95"><Play className="w-7 h-7 fill-current ml-1" /></span>
            </button>
          )}
          {showCaptions && cues.length > 0 && <CaptionLine cues={cues} clock={clock} />}
          <canvas
            ref={canvasRef}
            className={`absolute ${drawMode ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
            style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
            onPointerDown={onDrawStart}
            onPointerMove={onDrawMove}
            onPointerUp={onDrawEnd}
            onPointerCancel={onDrawEnd}
          />
          {asset.unavailable ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-black">
              <p className="max-w-md text-center text-body text-white">{asset.unavailable}</p>
            </div>
          ) : videoError && <p role="alert" className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md text-center text-body text-ink bg-white rounded-xl px-4 py-3">{videoError}</p>}
          {drawMode && (
            <div role="toolbar" aria-label="Drawing" className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 bg-ink-2 ring-1 ring-line-dark rounded-full p-1 animate-pop origin-top">
              {[['pen', PenLine, 'Pen'], ['arrow', MoveUpRight, 'Arrow']].map(([value, Icon, label]) => (
                <button key={value} type="button" onClick={() => setTool(value)} aria-label={label} title={label} aria-pressed={tool === value}
                  className={`btn-icon ${tool === value ? '!bg-white !text-ink' : ''}`}><Icon className={icon} /></button>
              ))}
              {DRAW_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)} aria-label={DRAW_COLOR_NAMES[c]} title={DRAW_COLOR_NAMES[c]} aria-pressed={color === c} className="w-8 h-9 pointer-coarse:h-11 flex items-center justify-center">
                  <span className={`w-5 h-5 rounded-full ring-1 ring-white/40 ${color === c ? 'outline-2 outline-white outline-offset-2' : ''}`} style={{ background: c }} />
                </button>
              ))}
              <button type="button" onClick={() => setDraft((d) => d.slice(0, -1))} disabled={!draft.length} aria-label="Undo last stroke" title="Undo" className="btn-icon"><Undo2 className={icon} /></button>
              <button type="button" onClick={() => { setDrawMode(false); composerRef.current?.focus(); }} className="btn-white btn-sm">Done</button>
            </div>
          )}
          <AnimatePresence>{overlay}</AnimatePresence>
        </div>

        <Timeline clock={clock} durationMs={durationMs} fps={fps} format={format} markers={markers} activeId={activeId} onSelect={goToComment} onSeek={goTo} onGrab={grab} />

        <div className="flex items-center px-2 pb-1 side:pb-3">
          <div className="sm:flex-1 flex items-center">
            <button type="button" onClick={() => stepFrames(-1)} aria-label="Previous frame" title="Previous frame (←)" className="btn-icon max-sm:hidden side:max-lg:hidden"><ChevronLeft className="w-5 h-5" /></button>
            <button type="button" onClick={togglePlay} aria-label={playing || shuttle < 0 ? 'Pause' : 'Play'} title="Play or pause (Space)" className="btn-icon !text-white">
              {playing || shuttle < 0 ? <Pause className="w-[22px] h-[22px] fill-current" /> : <Play className="w-[22px] h-[22px] fill-current" />}
            </button>
            <button type="button" onClick={() => stepFrames(1)} aria-label="Next frame" title="Next frame (→)" className="btn-icon max-sm:hidden side:max-lg:hidden"><ChevronRight className="w-5 h-5" /></button>
            <button type="button" onClick={() => setLoop((v) => !v)} aria-pressed={loop} aria-label="Repeat the video" title="Repeat (R)" className={`btn-icon max-sm:hidden side:max-md:hidden ${loop ? '!text-purple-bright bg-white/10' : ''}`}><Repeat className={icon} /></button>
            <DropMenu label="Speed" side="top" align="left" width="w-36" className="max-sm:hidden side:max-md:hidden" items={speeds}
              trigger={<button type="button" className={`num btn-icon !w-auto px-2.5 text-small font-semibold ${speed !== 1 ? '!text-purple-bright' : ''}`} aria-label={`Speed: ${speed}×`} title="Speed">{speed < 0 ? `-${-speed}×` : `${speed}×`}</button>} />
            <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} title="Sound (M)" className="btn-icon max-sm:hidden">{muted || !volume ? <VolumeX className={icon} /> : <Volume2 className={icon} />}</button>
            <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={(e) => { setVolume(Number(e.target.value)); setMuted(false); }} aria-label="Volume" className="hidden xl:block w-20 ml-1 h-1 accent-[#A78BFA]" />
          </div>
          <DropMenu label="Time format" side="top" align="left" width="w-44" trigger={<button type="button" title="Time format" className="num h-9 pointer-coarse:h-11 px-2 rounded-full inline-flex items-center gap-1 text-small whitespace-nowrap hover:bg-white/10"><Readout clock={clock} fps={fps} format={format} durationMs={durationMs} /><ChevronDown className="w-3.5 h-3.5 text-mute-dark" aria-hidden="true" /><span className="sr-only">Change time format</span></button>}
            items={Object.entries(TIME_FORMATS).map(([k, label]) => ({ label, hint: { frames: 'Frame number', standard: 'Minutes and seconds', timecode: 'Down to the frame' }[k], checked: format === k, onClick: () => pickFormat(k) }))} />
          <div className="flex-1 flex items-center justify-end">
            {speed !== 1 && <span className="num sm:hidden mr-1 text-small font-semibold text-purple-bright">{speed}×</span>}
            <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} className="btn-icon sm:hidden">{muted || !volume ? <VolumeX className={icon} /> : <Volume2 className={icon} />}</button>
            {cues.length > 0 && <button type="button" onClick={flipCaptions} aria-pressed={showCaptions} aria-label="Captions" title="Captions" className={`btn-icon ${showCaptions ? '!text-purple-bright' : ''}`}><Captions className={icon} /></button>}
            <DropMenu label="Quality" side="top" width="w-60" className="max-sm:hidden side:max-md:hidden" trigger={<button type="button" className="num btn-icon !w-auto px-2" aria-label={`Quality: ${badge}`} title="Quality"><span className="px-1 rounded border border-current text-tiny leading-4 font-semibold">{badge}</span></button>}
              items={[...qualities, 'line', { label: 'Keyboard shortcuts', onClick: () => setShowKeys(true) }]} />
            {downloads.length > 0 && <DropMenu label={`Download v${asset.version}`} side="top" className="max-sm:hidden side:max-md:hidden" trigger={<button type="button" className="btn-icon" aria-label={`Download v${asset.version}`} title={`Download v${asset.version}`}><Download className={icon} /></button>} items={downloads} />}
            {/* Phones: the rest in one menu */}
            <DropMenu label="Player settings" side="top" width="w-60 max-h-[290px] overflow-y-auto" className="sm:hidden side:max-md:!inline-flex" trigger={<button type="button" className="btn-icon" aria-label="Player settings"><SlidersHorizontal className={icon} /></button>} items={[
              { label: 'Repeat the video', checked: loop, onClick: () => setLoop((v) => !v) }, 'line',
              ...speeds.map((x) => ({ ...x, label: `${x.label} speed` })), 'line', ...qualities,
              downloads.length > 0 && 'line', ...downloads.map((d) => ({ ...d, label: `Download ${d.label}` }))
            ]} />
            <button type="button" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : fullRef.current?.requestFullscreen?.())} aria-label="Full screen" title="Full screen" className="btn-icon max-sm:hidden"><Maximize className={icon} /></button>
          </div>
        </div>
      </section>

      {/* Comments, details and transcript */}
      <aside className={`flex-1 side:flex-none side:w-[300px] lg:!w-[360px] min-h-0 flex flex-col bg-ink-2 border-t side:border-t-0 side:border-l border-line-dark ${panelOpen ? '' : 'side:hidden'}`} aria-label="Comments and details">
        <SlideTabs dark look="pill" label="Side panel" value={tab} onChange={setTab} tabs={tabs}
          className="shrink-0 mx-3 mt-3 [@media(max-height:500px)]:mt-1.5 !w-auto !rounded-xl pointer-coarse:p-0.5 pointer-coarse:[&>button]:!h-11 [&>button]:flex-1 [&>button]:justify-center [&>button]:!rounded-lg [&>button>[aria-hidden]]:!rounded-lg" />
        <CommentsPanel
          hidden={tab !== 'comments'} asset={asset} assets={assets} comments={comments} waiting={waiting} clock={clock} format={format} viewer={viewer} people={people}
          seenAt={seenAt} onSeen={onSeen} activeId={activeId} reveal={reveal} title={title} asideTop={asideTop} composerRef={composerRef} draftText={draftText}
          onSelect={goToComment} onResolve={onResolve} onDelete={onDelete} onReact={onReact} onVoice={pause} onSend={send} onStart={startWriting} attach={attach}
          draw={{ on: drawMode, count: draft.length, toggle: toggleDraw }}
        />
        {tab === 'details' && (
          <DetailsPanel asset={asset} comments={comments} onRemoveCaptions={onRemoveCaptions}
            onSetCaptions={onSetCaptions && (async (id, file) => { await onSetCaptions(id, file); await readCaptions(); })}>{details}</DetailsPanel>
        )}
        {tab === 'transcript' && cues.length > 0 && <TranscriptPanel cues={cues} clock={clock} fps={fps} format={format} onSeek={goTo} />}
        {footer}
      </aside>

      {showKeys && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 animate-fade-in" onPointerDown={() => setShowKeys(false)}>
          <div role="dialog" aria-label="Keyboard shortcuts" onPointerDown={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-ink-2 ring-1 ring-line-dark pl-6 pr-3 pt-4 pb-6 animate-pop">
            <div className="flex items-center justify-between"><h2 className="text-section">Keyboard shortcuts</h2><button type="button" autoFocus onClick={() => setShowKeys(false)} onKeyDown={(e) => { if (e.key === 'Escape') setShowKeys(false); }} aria-label="Close" className="btn-icon"><X className={icon} /></button></div>
            <dl className="mt-2 pr-3 space-y-2.5 text-body">{KEYS.map(([k, v]) => <div key={k} className="flex gap-4"><dt className="w-20 shrink-0 font-semibold">{k}</dt><dd className="text-mute-dark">{v}</dd></div>)}</dl>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReviewPlayer;
