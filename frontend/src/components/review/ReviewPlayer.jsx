import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import {
  Play, Pause, ChevronLeft, ChevronRight, Volume2, VolumeX, Maximize, PenLine, MoveUpRight, Undo2, Trash2,
  Check, CornerDownRight, MessageSquare, Lock, Download, X, Clock, Keyboard
} from 'lucide-react';
import { timecode, shortTime, contentRect, paintStrokes, DRAW_COLORS } from './reviewUtils';
import { MentionTextarea, mentionIds, renderBody } from './mentions';
import { formatFileSize } from '../../services/fileService';

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

// The review screen: player, timeline with comment markers, drawing tools and
// the comment thread. Used by the team page and the client's share-link page.
//
// viewer: { kind: 'team' | 'guest', name, canResolve, allowInternal, canDelete(comment) }
export const ReviewPlayer = ({
  assets, activeAssetId, onSelectAsset, comments, viewer, onPost, onResolve, onDelete, topRight, sidebarTop,
  people = [] // team members who can be @mentioned (team view only)
}) => {
  const asset = assets.find((a) => a.id === activeAssetId) || assets[assets.length - 1];
  const fps = asset?.fps || 30;
  const frameMs = 1000 / fps;

  const videoRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const fullRef = useRef(null);
  const textRef = useRef(null);
  const listRef = useRef(null);
  const srcCache = useRef(new Map());

  const [timeMs, setTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(asset?.durationMs || 0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [videoError, setVideoError] = useState('');

  const [drawMode, setDrawMode] = useState(false);
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(DRAW_COLORS[0]);
  const [draft, setDraft] = useState([]);
  const drawingRef = useRef(null);

  const [activeId, setActiveId] = useState(null);
  const [text, setText] = useState('');
  const [pinTime, setPinTime] = useState(true);
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [postError, setPostError] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [filter, setFilter] = useState('all');
  const [hover, setHover] = useState(null); // { x, ms, comment }
  const [showKeys, setShowKeys] = useState(false);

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
  const [showDownloads, setShowDownloads] = useState(false);

  // Reset when switching versions.
  useEffect(() => {
    setQuality('original');
    setShowDownloads(false);
    setTimeMs(0);
    setPlaying(false);
    setActiveId(null);
    setDraft([]);
    setDrawMode(false);
    setReplyTo(null);
    setVideoError('');
    setDurationMs(asset?.durationMs || 0);
  }, [asset?.id, asset?.durationMs]);

  // Comments for this version, top level first, replies grouped.
  const { threads, repliesOf, markers } = useMemo(() => {
    const mine = comments.filter((c) => c.assetId === asset?.id);
    const top = mine.filter((c) => !c.parentId).sort((a, b) =>
      (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity) || new Date(a.createdAt) - new Date(b.createdAt));
    const replies = new Map();
    mine.filter((c) => c.parentId).forEach((c) => {
      if (!replies.has(c.parentId)) replies.set(c.parentId, []);
      replies.get(c.parentId).push(c);
    });
    replies.forEach((list) => list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)));
    return { threads: top.map((c, i) => ({ ...c, n: i + 1 })), repliesOf: replies, markers: top.filter((c) => c.timeMs != null) };
  }, [comments, asset?.id]);

  const visibleThreads = threads.filter((c) => (filter === 'open' ? !c.resolved : filter === 'resolved' ? c.resolved : true));
  const openCount = threads.filter((c) => !c.resolved).length;
  const active = threads.find((c) => c.id === activeId) || null;

  // ---------- Video ----------
  const video = () => videoRef.current;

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
  }, [playing]);

  const seek = useCallback((ms) => {
    const v = video();
    if (!v) return;
    const max = (durationMs || v.duration * 1000 || 0);
    const clamped = Math.max(0, Math.min(ms, max ? max - 1 : ms));
    v.currentTime = clamped / 1000;
    setTimeMs(Math.round(clamped));
  }, [durationMs]);

  const pause = useCallback(() => { const v = video(); if (v && !v.paused) v.pause(); }, []);
  const togglePlay = useCallback(() => {
    const v = video();
    if (!v) return;
    if (v.paused) {
      setDrawMode(false);
      setActiveId(null);
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, []);

  // Step to the next/previous frame, landing inside the frame.
  const stepFrames = useCallback((n) => {
    pause();
    const v = video();
    if (!v) return;
    const frame = Math.round(v.currentTime * fps) + n;
    seek(((frame + 0.5) / fps) * 1000);
  }, [fps, pause, seek]);

  useEffect(() => { if (video()) video().playbackRate = rate; }, [rate, src]);
  useEffect(() => { if (video()) video().muted = muted; }, [muted, src]);

  const goToComment = (c) => {
    setActiveId(c.id);
    setDrawMode(false);
    if (c.timeMs != null) {
      pause();
      seek(c.timeMs + 1);
    }
  };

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
  const shown = useMemo(() => {
    if (drawMode) return draft;
    if (playing) return null;
    const near = (c) => c.drawing && c.timeMs != null && Math.abs(timeMs - c.timeMs) <= frameMs * 1.5;
    if (active && near(active)) return active.drawing.strokes;
    const other = markers.find(near);
    return other ? other.drawing.strokes : null;
  }, [drawMode, draft, playing, active, markers, timeMs, frameMs]);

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

  // ---------- Keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
      else if (k === 'arrowleft') { e.preventDefault(); e.shiftKey ? (pause(), seek(timeMs - 1000)) : stepFrames(-1); }
      else if (k === 'arrowright') { e.preventDefault(); e.shiftKey ? (pause(), seek(timeMs + 1000)) : stepFrames(1); }
      else if (k === 'j') { seek(timeMs - 2000); }
      else if (k === 'l') { seek(timeMs + 2000); }
      else if (k === 'c') { e.preventDefault(); pause(); textRef.current?.focus(); }
      else if (k === 'd') { pause(); setDrawMode((m) => !m); }
      else if (k === 'm') { setMuted((m) => !m); }
      else if (k === 'escape') { setDrawMode(false); setActiveId(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, pause, seek, stepFrames, timeMs]);

  // Bring the selected comment into view.
  useEffect(() => {
    if (!activeId) return;
    listRef.current?.querySelector(`[data-comment="${activeId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeId]);

  // ---------- Timeline ----------
  const trackRef = useRef(null);
  const dragging = useRef(false);
  const msAt = (clientX) => {
    const r = trackRef.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (durationMs || 0);
  };
  const onTrackDown = (e) => {
    if (!durationMs) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    pause();
    setActiveId(null);
    seek(msAt(e.clientX));
  };
  const onTrackMove = (e) => {
    if (!durationMs || !trackRef.current) return;
    const ms = msAt(e.clientX);
    const r = trackRef.current.getBoundingClientRect();
    setHover({ x: e.clientX - r.left, ms });
    if (dragging.current) seek(ms);
  };
  const pct = (ms) => `${durationMs ? Math.min(100, (ms / durationMs) * 100) : 0}%`;

  // ---------- Posting ----------
  const submit = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body) { setPostError('Write a comment first.'); textRef.current?.focus(); return; }
    setSending(true);
    setPostError('');
    try {
      const comment = await onPost({
        assetId: asset.id, body,
        timeMs: pinTime ? Math.round(timeMs) : null,
        drawing: draft.length ? { strokes: draft } : null,
        internal: viewer.allowInternal ? internal : false,
        mentions: mentionIds(body, people)
      });
      setText('');
      setDraft([]);
      setDrawMode(false);
      if (comment?.id) setActiveId(comment.id);
    } catch (err) {
      setPostError(err.message || 'Could not post the comment.');
    } finally {
      setSending(false);
    }
  };

  const submitReply = async (parent) => {
    const body = replyText.trim();
    if (!body) return;
    try {
      await onPost({ assetId: asset.id, body, parentId: parent.id, mentions: mentionIds(body, people) });
      setReplyText('');
      setReplyTo(null);
    } catch (err) {
      setPostError(err.message);
    }
  };

  if (!asset) return null;
  const portrait = (asset.height || 16) > (asset.width || 9);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4">
      {/* Player */}
      <section ref={fullRef} className="bg-ink rounded-2xl overflow-hidden flex flex-col min-w-0 [&:fullscreen]:rounded-none">
        <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-white/[0.07] text-[#FFFDF8]">
          <label htmlFor="rv-version" className="sr-only">Version</label>
          <select
            id="rv-version"
            value={asset.id}
            onChange={(e) => onSelectAsset(e.target.value)}
            className="bg-white/[0.08] border border-white/10 rounded-md text-[12.5px] font-medium px-2 py-1 focus:outline-none focus:border-white/40"
          >
            {[...assets].reverse().map((a, i) => (
              <option key={a.id} value={a.id} className="text-ink">
                v{a.version}{i === 0 ? ' · latest' : ''}{a.decision === 'approved' ? ' · approved' : a.decision === 'changes_requested' ? ' · changes asked' : ''}
              </option>
            ))}
          </select>
          <span className="truncate text-[12px] text-[#FFFDF8]/55 hidden sm:inline">{asset.name}</span>
          <div className="ml-auto flex items-center gap-1.5">
            {asset.processing && (
              <span className="hidden sm:inline text-[11px] text-[#FFFDF8]/50" title="Smaller copies are being made">Preparing copies…</span>
            )}
            {readyCopies.length > 0 && (
              <select value={current ? quality : 'original'} onChange={(e) => changeQuality(e.target.value)} aria-label="Playback quality"
                className="bg-white/[0.08] border border-white/10 rounded-md text-[12px] px-1.5 py-1 focus:outline-none focus:border-white/40">
                <option value="original" className="text-ink">Original{asset.height ? ` (${Math.min(asset.width, asset.height)}p)` : ''}</option>
                {readyCopies.map((r) => <option key={r.kind} value={r.kind} className="text-ink">{r.kind}</option>)}
              </select>
            )}
            {asset.downloadUrl && (
              <div className="relative">
                <button type="button" onClick={() => setShowDownloads((o) => !o)} aria-expanded={showDownloads}
                  className="p-1.5 rounded-md text-[#FFFDF8]/70 hover:text-white hover:bg-white/10" title="Download this version" aria-label="Download this version">
                  <Download className="w-4 h-4" />
                </button>
                {showDownloads && (
                  <div className="absolute right-0 top-full mt-1 z-30 w-56 bg-card text-ink border border-line rounded-lg shadow-lg py-1 text-[12.5px]"
                    onMouseLeave={() => setShowDownloads(false)}>
                    <div className="px-3 py-1 eyebrow">Download v{asset.version}</div>
                    <a href={asset.downloadUrl} onClick={() => setShowDownloads(false)} className="flex items-center justify-between px-3 py-1.5 hover:bg-paper-2">
                      <span>Original{asset.height ? ` · ${Math.min(asset.width, asset.height)}p` : ''}</span>
                      <span className="text-faint text-[11px]">{asset.size ? formatFileSize(asset.size) : ''}</span>
                    </a>
                    {(asset.renditions || []).map((r) => (r.status === 'ready' && r.downloadUrl ? (
                      <a key={r.kind} href={r.downloadUrl} onClick={() => setShowDownloads(false)} className="flex items-center justify-between px-3 py-1.5 hover:bg-paper-2">
                        <span>{r.kind} · MP4</span>
                        <span className="text-faint text-[11px]">{r.size ? formatFileSize(r.size) : ''}</span>
                      </a>
                    ) : (
                      <div key={r.kind} className="flex items-center justify-between px-3 py-1.5 text-faint">
                        <span>{r.kind}</span><span className="text-[11px]">Preparing…</span>
                      </div>
                    )))}
                  </div>
                )}
              </div>
            )}
            {topRight}
          </div>
        </div>

        <div
          ref={stageRef}
          className={`relative bg-black flex items-center justify-center ${portrait ? 'h-[54vh] sm:h-[min(68vh,760px)]' : 'aspect-video max-h-[68vh]'} [:fullscreen_&]:h-auto [:fullscreen_&]:flex-1`}
        >
          {src ? (
            <video
              key={cacheKey}
              ref={videoRef}
              src={src}
              className="w-full h-full object-contain"
              preload="auto"
              playsInline
              onClick={() => !drawMode && togglePlay()}
              onPlay={() => setPlaying(true)}
              onPause={() => { setPlaying(false); setTimeMs(Math.round((video()?.currentTime || 0) * 1000)); }}
              onSeeked={() => setTimeMs(Math.round((video()?.currentTime || 0) * 1000))}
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
            <p className="text-[13px] text-[#FFFDF8]/60">This version is still uploading.</p>
          )}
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
              <p className="max-w-md text-center text-[13px] text-white/90 bg-[#1f1c17] border border-white/10 rounded-xl px-4 py-3">{asset.unavailable}</p>
            </div>
          ) : videoError && <p className="absolute bottom-4 inset-x-4 text-center text-[12.5px] text-white bg-signal-600/90 rounded-lg px-3 py-2">{videoError}</p>}
          {drawMode && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-ink/90 border border-white/10 rounded-xl px-1.5 py-1 shadow-modal">
              {[['pen', PenLine, 'Pen'], ['arrow', MoveUpRight, 'Arrow']].map(([value, Icon, label]) => (
                <button key={value} onClick={() => setTool(value)} aria-label={label} aria-pressed={tool === value}
                  className={`p-1.5 rounded-md ${tool === value ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
                  <Icon className="w-4 h-4" />
                </button>
              ))}
              <span className="w-px h-5 bg-white/15 mx-0.5" />
              {DRAW_COLORS.map((c) => (
                <button key={c} onClick={() => setColor(c)} aria-label={`Colour ${c}`} aria-pressed={color === c}
                  className={`w-5 h-5 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} />
              ))}
              <span className="w-px h-5 bg-white/15 mx-0.5" />
              <button onClick={() => setDraft((d) => d.slice(0, -1))} disabled={!draft.length} aria-label="Undo" className="p-1.5 rounded-md text-white/70 hover:text-white disabled:opacity-30">
                <Undo2 className="w-4 h-4" />
              </button>
              <button onClick={() => setDraft([])} disabled={!draft.length} aria-label="Clear drawing" className="p-1.5 rounded-md text-white/70 hover:text-white disabled:opacity-30">
                <Trash2 className="w-4 h-4" />
              </button>
              <button onClick={() => { setDrawMode(false); textRef.current?.focus(); }} className="ml-0.5 px-2 py-1 rounded-md bg-signal-500 text-white text-[11.5px] font-semibold">
                Done
              </button>
            </div>
          )}
        </div>

        {/* Timeline */}
        <div className="px-3 sm:px-4 pt-3 select-none">
          <div
            ref={trackRef}
            className="relative h-7 cursor-pointer group"
            onPointerDown={onTrackDown}
            onPointerMove={onTrackMove}
            onPointerUp={() => { dragging.current = false; }}
            onPointerLeave={() => setHover(null)}
            role="slider"
            aria-label="Timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(durationMs / 1000)}
            aria-valuenow={Math.round(timeMs / 1000)}
            aria-valuetext={timecode(timeMs, fps)}
            tabIndex={0}
          >
            <div className="absolute inset-x-0 top-[13px] h-[3px] rounded-full bg-white/15 group-hover:h-[5px] group-hover:top-[12px] transition-all" />
            <div className="absolute left-0 top-[13px] h-[3px] rounded-full bg-signal-500 group-hover:h-[5px] group-hover:top-[12px] transition-all" style={{ width: pct(timeMs) }} />
            <div className="absolute top-[9px] w-[11px] h-[11px] -ml-[5.5px] rounded-full bg-white shadow" style={{ left: pct(timeMs) }} />
            {hover && (
              <div className="absolute -top-7 -translate-x-1/2 font-mono text-[10.5px] text-white bg-black/80 rounded px-1.5 py-0.5 pointer-events-none whitespace-nowrap" style={{ left: hover.x }}>
                {timecode(hover.ms, fps)}
              </div>
            )}
          </div>
          {/* Comment markers */}
          <div className="relative h-6">
            {markers.map((c) => {
              const n = threads.find((t) => t.id === c.id)?.n;
              return (
                <button
                  key={c.id}
                  onClick={() => goToComment(c)}
                  className={`absolute top-0.5 -translate-x-1/2 min-w-[18px] h-[18px] px-1 rounded-full text-[9.5px] font-bold leading-[18px] text-center transition
                    ${c.authorType === 'guest' ? 'bg-signal-500 text-white' : 'bg-[#FFFDF8] text-ink'}
                    ${c.resolved ? 'opacity-35' : ''} ${activeId === c.id ? 'ring-2 ring-white ring-offset-1 ring-offset-ink scale-110' : 'hover:scale-110'}`}
                  style={{ left: pct(c.timeMs) }}
                  title={`${c.authorName} at ${shortTime(c.timeMs)}: ${c.body.slice(0, 80)}`}
                  aria-label={`Comment ${n} by ${c.authorName} at ${shortTime(c.timeMs)}`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 pb-3 text-[#FFFDF8]">
          <button onClick={() => stepFrames(-1)} aria-label="Previous frame" title="Previous frame (←)" className="p-1.5 rounded-md text-white/70 hover:text-white hover:bg-white/10">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} title="Play / pause (Space)" className="w-9 h-9 rounded-full bg-[#FFFDF8] text-ink flex items-center justify-center hover:bg-white">
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button onClick={() => stepFrames(1)} aria-label="Next frame" title="Next frame (→)" className="p-1.5 rounded-md text-white/70 hover:text-white hover:bg-white/10">
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="font-mono text-[11.5px] sm:text-[12.5px] tabular-nums ml-1">
            <span className="text-white">{timecode(timeMs, fps)}</span>
            <span className="text-white/40 hidden sm:inline"> / {timecode(durationMs, fps)}</span>
          </div>
          <span className="font-mono text-[10px] text-white/35 hidden md:inline">{fps} fps</span>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => { pause(); setDrawMode((m) => !m); }}
              aria-pressed={drawMode}
              title="Draw on the frame (D)"
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12px] font-medium ${drawMode ? 'bg-signal-500 text-white' : 'text-white/75 hover:text-white hover:bg-white/10'}`}
            >
              <PenLine className="w-3.5 h-3.5" /><span className="hidden sm:inline">Draw</span>
            </button>
            <select value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Playback speed"
              className="bg-transparent text-[12px] text-white/75 hover:text-white rounded-md px-1 py-1 focus:outline-none">
              {[0.5, 1, 1.5, 2].map((r) => <option key={r} value={r} className="text-ink">{r}×</option>)}
            </select>
            <button onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} className="p-1.5 rounded-md text-white/70 hover:text-white hover:bg-white/10">
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              onClick={() => (document.fullscreenElement ? document.exitFullscreen() : fullRef.current?.requestFullscreen?.())}
              aria-label="Full screen" className="p-1.5 rounded-md text-white/70 hover:text-white hover:bg-white/10 hidden sm:inline-flex"
            >
              <Maximize className="w-4 h-4" />
            </button>
            <button onClick={() => setShowKeys((s) => !s)} aria-label="Keyboard shortcuts" className="p-1.5 rounded-md text-white/50 hover:text-white hover:bg-white/10 hidden sm:inline-flex">
              <Keyboard className="w-4 h-4" />
            </button>
          </div>
        </div>
        {showKeys && (
          <div className="px-4 pb-3 -mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-white/55">
            {[['Space / K', 'play'], ['← →', 'one frame'], ['Shift ← →', 'one second'], ['J / L', '2 s back / ahead'], ['C', 'comment'], ['D', 'draw'], ['M', 'mute'], ['Esc', 'cancel']].map(([k, v]) => (
              <span key={k}><span className="text-white/85">{k}</span> {v}</span>
            ))}
          </div>
        )}
      </section>

      {/* Comments */}
      <aside className="panel flex flex-col min-h-[420px] xl:h-[calc(68vh+150px)] xl:max-h-[910px]">
        {sidebarTop}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
          <MessageSquare className="w-4 h-4 text-mute" />
          <h2 className="font-display text-[15px] font-semibold text-ink">Comments</h2>
          <span className="text-[11.5px] text-mute">{openCount} open</span>
          <div className="ml-auto inline-flex p-0.5 rounded-lg bg-paper-2 border border-line text-[11px]" role="tablist" aria-label="Show comments">
            {[['all', 'All'], ['open', 'Open'], ['resolved', 'Done']].map(([v, l]) => (
              <button key={v} role="tab" aria-selected={filter === v} onClick={() => setFilter(v)}
                className={`px-2 py-0.5 rounded-md ${filter === v ? 'bg-card text-ink shadow-sm font-medium' : 'text-mute'}`}>{l}</button>
            ))}
          </div>
        </div>

        <ol ref={listRef} className="flex-1 overflow-y-auto divide-y divide-line">
          {visibleThreads.length === 0 && (
            <li className="px-5 py-10 text-center text-[12.5px] text-mute">
              {threads.length === 0
                ? <>No comments on v{asset.version} yet.<br />Pause where something needs changing and write it below.</>
                : 'Nothing here.'}
            </li>
          )}
          {visibleThreads.map((c) => {
            const replies = repliesOf.get(c.id) || [];
            const isActive = activeId === c.id;
            return (
              <li key={c.id} data-comment={c.id} className={`px-4 py-3 transition ${isActive ? 'bg-signal-50/70' : ''} ${c.resolved ? 'opacity-60' : ''}`}>
                <div className="flex items-start gap-2.5">
                  <button
                    onClick={() => goToComment(c)}
                    className={`shrink-0 mt-0.5 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${c.authorType === 'guest' ? 'bg-signal-500 text-white' : 'bg-ink text-[#FFFDF8]'}`}
                    aria-label={`Go to comment ${c.n}`}
                  >
                    {c.n}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11.5px]">
                      <span className="font-semibold text-ink">{c.authorName}</span>
                      <span className={`font-mono text-[9.5px] uppercase tracking-wide px-1 rounded ${c.authorType === 'guest' ? 'bg-signal-50 text-signal-700' : 'bg-paper-2 text-mute'}`}>
                        {c.authorType === 'guest' ? 'Client' : 'Team'}
                      </span>
                      {c.internal && <span className="inline-flex items-center gap-0.5 text-[10px] text-[#8A5A08]"><Lock className="w-2.5 h-2.5" />Team only</span>}
                      <span className="text-faint">{formatDistanceToNowStrict(new Date(c.createdAt), { addSuffix: true })}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      {c.timeMs != null ? (
                        <button onClick={() => goToComment(c)} className="inline-flex items-center gap-1 font-mono text-[10.5px] text-ink bg-paper-2 hover:bg-line rounded px-1.5 py-0.5">
                          <Clock className="w-2.5 h-2.5" />{timecode(c.timeMs, fps)}
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-faint">General</span>
                      )}
                      {c.drawing && <span className="inline-flex items-center gap-0.5 text-[10px] text-mute"><PenLine className="w-2.5 h-2.5" />Drawing</span>}
                    </div>
                    <p className="mt-1.5 text-[13px] text-ink whitespace-pre-wrap break-words">{renderBody(c.body, c.mentions)}</p>
                    <div className="mt-1.5 flex items-center gap-3 text-[11.5px]">
                      <button onClick={() => { setReplyTo(replyTo === c.id ? null : c.id); setReplyText(''); }} className="text-mute hover:text-ink font-medium">Reply</button>
                      {viewer.canResolve && (
                        <button onClick={() => onResolve(c, !c.resolved)} className={`inline-flex items-center gap-1 font-medium ${c.resolved ? 'text-[#1E7A44]' : 'text-mute hover:text-[#1E7A44]'}`}>
                          <Check className="w-3 h-3" />{c.resolved ? 'Done' : 'Mark done'}
                        </button>
                      )}
                      {!viewer.canResolve && c.resolved && <span className="inline-flex items-center gap-1 text-[#1E7A44]"><Check className="w-3 h-3" />Done</span>}
                      {viewer.canDelete?.(c) && (
                        <button onClick={() => onDelete(c)} className="text-faint hover:text-signal-600 ml-auto" aria-label="Delete comment">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {replies.length > 0 && (
                      <ul className="mt-2 space-y-2 border-l-2 border-line pl-3">
                        {replies.map((r) => (
                          <li key={r.id} className="text-[12.5px]">
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className="font-semibold text-ink">{r.authorName}</span>
                              {r.authorType === 'guest' && <span className="font-mono text-[9px] uppercase text-signal-700">Client</span>}
                              <span className="text-faint">{formatDistanceToNowStrict(new Date(r.createdAt), { addSuffix: true })}</span>
                              {viewer.canDelete?.(r) && (
                                <button onClick={() => onDelete(r)} className="text-faint hover:text-signal-600 ml-auto" aria-label="Delete reply"><X className="w-3 h-3" /></button>
                              )}
                            </div>
                            <p className="text-ink whitespace-pre-wrap break-words">{renderBody(r.body, r.mentions)}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                    {replyTo === c.id && (
                      <form onSubmit={(e) => { e.preventDefault(); submitReply(c); }} className="mt-2 flex items-start gap-1.5">
                        <CornerDownRight className="w-3.5 h-3.5 text-faint mt-2" />
                        <MentionTextarea
                          people={people}
                          autoFocus
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitReply(c); } if (e.key === 'Escape') setReplyTo(null); }}
                          rows={1}
                          maxLength={2000}
                          placeholder="Reply…"
                          aria-label={`Reply to ${c.authorName}`}
                          className="flex-1 text-[12.5px] px-2 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 resize-none"
                        />
                        <button type="submit" disabled={!replyText.trim()} className="btn-ink !px-2.5 !py-1.5 disabled:opacity-40">Send</button>
                      </form>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        {/* Composer */}
        <form onSubmit={submit} className="border-t border-line p-3 space-y-2 bg-paper-2/40">
          <div className="flex items-center gap-2 text-[11.5px]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={pinTime} onChange={(e) => setPinTime(e.target.checked)} className="accent-[#E5461C]" />
              <span className="font-mono text-ink">{pinTime ? timecode(timeMs, fps) : 'No time'}</span>
            </label>
            {draft.length > 0 && !drawMode && (
              <button type="button" onClick={() => setDrawMode(true)} className="inline-flex items-center gap-1 text-signal-600 font-medium">
                <PenLine className="w-3 h-3" />Drawing attached
              </button>
            )}
            {viewer.allowInternal && (
              <label className="ml-auto inline-flex items-center gap-1 cursor-pointer select-none text-mute" title="Clients can't see team-only comments">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} className="accent-[#17140F]" />
                <Lock className="w-3 h-3" />Team only
              </label>
            )}
          </div>
          <MentionTextarea
            people={people}
            ref={textRef}
            value={text}
            onChange={(e) => { setText(e.target.value); setPostError(''); }}
            onFocus={pause}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e); if (e.key === 'Escape') e.currentTarget.blur(); }}
            rows={2}
            maxLength={2000}
            placeholder={`Comment at ${shortTime(timeMs)}…${people.length ? ' Type @ to mention someone.' : ''} (C)`}
            aria-label="Write a comment"
            className="w-full text-[13px] px-3 py-2 rounded-lg border border-line bg-card focus:outline-none focus:border-ink/50 resize-none"
          />
          {postError && <p className="text-[11.5px] text-signal-600">{postError}</p>}
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { pause(); setDrawMode((m) => !m); }} className={`btn-line !px-2.5 ${drawMode ? '!border-signal-500 !text-signal-600' : ''}`}>
              <PenLine className="w-3.5 h-3.5" /> Draw
            </button>
            <span className="text-[10.5px] text-faint hidden sm:inline">Ctrl + Enter to send</span>
            <button type="submit" disabled={sending} className="btn-ink ml-auto">
              {sending ? 'Posting…' : 'Comment'}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
};

export default ReviewPlayer;
