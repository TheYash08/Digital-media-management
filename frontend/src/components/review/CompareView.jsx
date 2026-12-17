import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, ChevronLeft, ChevronRight, X, Columns2, SplitSquareHorizontal, Volume2, VolumeX } from 'lucide-react';
import { timecode } from './reviewUtils';

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

// Two versions played in lockstep, like Frame.io's compare: side by side, or
// one over the other with a wipe you drag across. The left video is the
// clock; the right one is pulled back in line whenever it drifts.
export const CompareView = ({ assets, initialLeft, initialRight, onClose }) => {
  const byId = (id) => assets.find((a) => a.id === id);
  const [leftId, setLeftId] = useState(initialLeft || assets[assets.length - 2]?.id);
  const [rightId, setRightId] = useState(initialRight || assets[assets.length - 1]?.id);
  const left = byId(leftId) || assets[0];
  const right = byId(rightId) || assets[assets.length - 1];
  const fps = right?.fps || left?.fps || 30;

  const a = useRef(null);
  const b = useRef(null);
  const wipeBox = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(Math.max(left?.durationMs || 0, right?.durationMs || 0));
  const [mode, setMode] = useState('side'); // 'side' | 'wipe'
  const [wipe, setWipe] = useState(0.5);
  const [audio, setAudio] = useState('right'); // 'left' | 'right' | 'off'
  const [rate, setRate] = useState(1);

  // Keep the URL each version first loaded with (polling hands out new ones).
  const srcs = useRef(new Map());
  const srcOf = (asset) => {
    if (!asset?.playbackUrl) return undefined;
    if (!srcs.current.has(asset.id)) srcs.current.set(asset.id, asset.playbackUrl);
    return srcs.current.get(asset.id);
  };

  const both = () => [a.current, b.current].filter(Boolean);

  const seek = useCallback((ms) => {
    const t = Math.max(0, ms) / 1000;
    both().forEach((v) => { v.currentTime = Math.min(t, (v.duration || t + 1) - 0.001); });
    setTimeMs(Math.max(0, ms));
  }, []);

  const pause = useCallback(() => { both().forEach((v) => v.pause()); setPlaying(false); }, []);
  const play = useCallback(async () => {
    const [x, y] = both();
    if (y && x) y.currentTime = x.currentTime;
    try { await Promise.all(both().map((v) => v.play())); setPlaying(true); } catch { setPlaying(false); }
  }, []);
  const toggle = () => (playing ? pause() : play());
  const step = (n) => {
    pause();
    const v = a.current;
    if (!v) return;
    const frame = Math.round(v.currentTime * fps) + n;
    seek(((frame + 0.5) / fps) * 1000);
  };

  // Clock + drift correction.
  useEffect(() => {
    let raf;
    const tick = () => {
      const x = a.current;
      const y = b.current;
      if (x) {
        setTimeMs(x.currentTime * 1000);
        if (y && !x.paused && Math.abs(y.currentTime - x.currentTime) > 0.06) y.currentTime = x.currentTime;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => { both().forEach((v) => { v.playbackRate = rate; }); }, [rate, leftId, rightId]);
  useEffect(() => {
    if (a.current) a.current.muted = audio !== 'left';
    if (b.current) b.current.muted = audio !== 'right';
  }, [audio, leftId, rightId]);

  // Switching a version keeps the current moment.
  useEffect(() => {
    const t = timeMs;
    pause();
    setDurationMs(Math.max(left?.durationMs || 0, right?.durationMs || 0));
    requestAnimationFrame(() => seek(t));
  }, [leftId, rightId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') { e.preventDefault(); toggle(); }
      else if (k === 'arrowleft') { e.preventDefault(); step(e.shiftKey ? -fps : -1); }
      else if (k === 'arrowright') { e.preventDefault(); step(e.shiftKey ? fps : 1); }
      else if (k === 'escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onTrack = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * durationMs);
  };
  const onWipe = (e) => {
    if (mode !== 'wipe' || (!(e.buttons & 1) && e.type !== 'pointerdown')) return;
    const r = wipeBox.current.getBoundingClientRect();
    setWipe(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1));
  };

  const versionSelect = (value, onChange, label) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
      className="bg-white/[0.08] border border-white/10 rounded-md text-[12.5px] font-medium px-2 py-1 text-[#FFFDF8] focus:outline-none focus:border-white/40">
      {[...assets].reverse().map((x) => <option key={x.id} value={x.id} className="text-ink">v{x.version}{x.decision === 'approved' ? ' · approved' : x.decision === 'changes_requested' ? ' · changes asked' : ''}</option>)}
    </select>
  );

  const videoEl = (ref, asset, cls = '') => (
    <video
      ref={ref}
      src={srcOf(asset)}
      preload="auto"
      playsInline
      muted
      onLoadedMetadata={(e) => {
        const d = e.currentTarget.duration * 1000;
        if (Number.isFinite(d)) setDurationMs((m) => Math.max(m, d));
      }}
      onEnded={() => setPlaying(false)}
      className={`w-full h-full object-contain bg-black ${cls}`}
    />
  );

  return (
    <section className="bg-ink rounded-2xl overflow-hidden text-[#FFFDF8]" aria-label="Compare versions">
      <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-white/[0.07]">
        <span className="eyebrow !text-[#FFFDF8]/50">Compare</span>
        {versionSelect(leftId, setLeftId, 'Left version')}
        <span className="text-[#FFFDF8]/40 text-[12px]">vs</span>
        {versionSelect(rightId, setRightId, 'Right version')}
        <div className="ml-auto flex items-center gap-1">
          <button onClick={() => setMode('side')} aria-pressed={mode === 'side'} title="Side by side"
            className={`p-1.5 rounded-md ${mode === 'side' ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}><Columns2 className="w-4 h-4" /></button>
          <button onClick={() => setMode('wipe')} aria-pressed={mode === 'wipe'} title="Wipe (drag across the picture)"
            className={`p-1.5 rounded-md ${mode === 'wipe' ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}><SplitSquareHorizontal className="w-4 h-4" /></button>
          <button onClick={onClose} className="ml-1 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[12px] text-white/80 hover:text-white hover:bg-white/10">
            <X className="w-3.5 h-3.5" /> Close compare
          </button>
        </div>
      </div>

      {mode === 'side' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-white/10">
          {[[a, left, 'left'], [b, right, 'right']].map(([ref, asset, side]) => (
            <div key={side} className="relative bg-black aspect-video max-h-[60vh]">
              {videoEl(ref, asset)}
              <span className="absolute top-2 left-2 font-mono text-[11px] px-1.5 py-0.5 rounded bg-black/70">v{asset?.version}</span>
            </div>
          ))}
        </div>
      ) : (
        <div ref={wipeBox} onPointerDown={onWipe} onPointerMove={onWipe}
          className="relative bg-black aspect-video max-h-[66vh] mx-auto cursor-ew-resize select-none touch-none">
          {videoEl(a, left, 'absolute inset-0')}
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${wipe * 100}%)` }}>
            {videoEl(b, right, 'absolute inset-0')}
          </div>
          <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow" style={{ left: `${wipe * 100}%` }} />
          <span className="absolute top-2 left-2 font-mono text-[11px] px-1.5 py-0.5 rounded bg-black/70">v{left?.version}</span>
          <span className="absolute top-2 right-2 font-mono text-[11px] px-1.5 py-0.5 rounded bg-black/70">v{right?.version}</span>
        </div>
      )}

      <div className="px-3 sm:px-4 pt-3">
        <div className="relative h-2 rounded-full bg-white/15 cursor-pointer" onPointerDown={onTrack}
          onPointerMove={(e) => { if (e.buttons & 1) onTrack(e); }} role="slider" aria-label="Seek"
          aria-valuemin={0} aria-valuemax={Math.round(durationMs)} aria-valuenow={Math.round(timeMs)}>
          <div className="absolute inset-y-0 left-0 rounded-full bg-signal-500" style={{ width: `${durationMs ? Math.min(100, (timeMs / durationMs) * 100) : 0}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-2 px-3 sm:px-4 py-3">
        <button onClick={() => step(-1)} className="p-1.5 rounded-md text-white/70 hover:text-white" aria-label="Back one frame"><ChevronLeft className="w-4 h-4" /></button>
        <button onClick={toggle} className="w-9 h-9 rounded-full bg-white text-ink flex items-center justify-center" aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <button onClick={() => step(1)} className="p-1.5 rounded-md text-white/70 hover:text-white" aria-label="Forward one frame"><ChevronRight className="w-4 h-4" /></button>
        <span className="font-mono text-[12px] text-white/80">{timecode(timeMs, fps)}</span>
        <div className="ml-auto flex items-center gap-2 text-[12px]">
          <span className="text-white/50 hidden sm:inline">Sound</span>
          <select value={audio} onChange={(e) => setAudio(e.target.value)} aria-label="Sound from"
            className="bg-white/[0.08] border border-white/10 rounded-md px-1.5 py-1 focus:outline-none">
            <option value="left" className="text-ink">v{left?.version} (left)</option>
            <option value="right" className="text-ink">v{right?.version} (right)</option>
            <option value="off" className="text-ink">Off</option>
          </select>
          {audio === 'off' ? <VolumeX className="w-4 h-4 text-white/50" /> : <Volume2 className="w-4 h-4 text-white/50" />}
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Playback speed"
            className="bg-white/[0.08] border border-white/10 rounded-md px-1.5 py-1 focus:outline-none">
            {[0.5, 1, 1.5, 2].map((r) => <option key={r} value={r} className="text-ink">{r}×</option>)}
          </select>
        </div>
      </div>
    </section>
  );
};

export default CompareView;
