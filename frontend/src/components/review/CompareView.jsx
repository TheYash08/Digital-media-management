import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Play, Pause, ChevronLeft, ChevronRight, X, Columns2, SplitSquareHorizontal, Volume2, VolumeX } from 'lucide-react';
import { DropMenu } from '../ui/menu';
import SlideTabs from '../ui/tabs';
import { timecode } from './reviewUtils';

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

// Two versions played in lockstep: side by side, or
// one over the other with a wipe you drag across. The left video is the
// clock; the right one is pulled back in line whenever it drifts.
export const CompareView = ({ assets, initialLeft, initialRight, startMs = 0, onClose }) => {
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
  // Films often open on black, so without a moment to start from go a little way in.
  const [firstMs] = useState(() => startMs || Math.min(left?.durationMs || 0, right?.durationMs || 0) * 0.15);
  const [timeMs, setTimeMs] = useState(firstMs);
  const want = useRef(firstMs / 1000); // the moment both should show, also after a reload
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
    want.current = t;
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
      if (x && x.readyState > 0 && !x.seeking) {
        want.current = x.currentTime;
        setTimeMs(x.currentTime * 1000);
        if (y && !x.paused && Math.abs(y.currentTime - x.currentTime) > 0.06) y.currentTime = x.currentTime;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => { both().forEach((v) => { v.playbackRate = rate; }); }, [rate, leftId, rightId, mode]);
  useEffect(() => {
    if (a.current) a.current.muted = audio !== 'left';
    if (b.current) b.current.muted = audio !== 'right';
  }, [audio, leftId, rightId, mode]);

  // Switching a version keeps the current moment.
  useEffect(() => {
    const t = want.current * 1000;
    pause();
    setDurationMs(Math.max(left?.durationMs || 0, right?.durationMs || 0));
    requestAnimationFrame(() => seek(t));
  }, [leftId, rightId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target) || e.target.closest?.('[role="menu"], [role="tablist"]')) return;
      if (e.key === ' ' && e.target.matches?.('button:focus-visible')) return;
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
    <DropMenu label={label} align="left" width="w-48" trigger={<button type="button" className="btn-glass btn-sm" aria-label={`${label}: v${byId(value)?.version}`}>v{byId(value)?.version} <ChevronDown className="w-4 h-4 -mr-1" /></button>}
      items={[...assets].reverse().map((x) => ({ label: `Version ${x.version}`, hint: x.decision === 'approved' ? 'Approved' : x.decision === 'changes_requested' ? 'Changes asked' : '', icon: x.id === value ? Check : undefined, onClick: () => onChange(x.id) }))} />
  );

  const videoEl = (ref, asset) => (
    <video
      ref={ref}
      src={srcOf(asset)}
      preload="auto"
      playsInline
      muted
      onLoadedMetadata={(e) => {
        const d = e.currentTarget.duration * 1000;
        if (Number.isFinite(d)) setDurationMs((m) => Math.max(m, d));
        e.currentTarget.currentTime = want.current;
      }}
      onEnded={() => setPlaying(false)}
      className="absolute inset-0 w-full h-full object-contain bg-black"
    />
  );
  const tag = 'absolute top-3 px-2 py-0.5 rounded-full text-small font-semibold bg-ink text-white';

  return (
    <section className="flex-1 min-h-0 flex flex-col" aria-label="Compare versions">
      <div className="h-14 shrink-0 px-3 sm:px-4 flex items-center gap-2">
        {versionSelect(leftId, setLeftId, 'Left version')}
        <span className="text-small text-mute-dark">and</span>
        {versionSelect(rightId, setRightId, 'Right version')}
        <SlideTabs dark look="pill" label="How to compare" className="ml-auto" value={mode} onChange={(m) => { pause(); setMode(m); }} tabs={[{ id: 'side', name: 'Side by side', icon: Columns2 }, { id: 'wipe', name: 'Slide between them', icon: SplitSquareHorizontal }]} />
        <button type="button" onClick={onClose} aria-label="Close compare" title="Close compare (Esc)" className="btn-icon"><X className="w-5 h-5" /></button>
      </div>

      {mode === 'side' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 grid-rows-2 md:grid-cols-2 md:grid-rows-1 gap-0.5">
          {[[a, left, 'left'], [b, right, 'right']].map(([ref, asset, side]) => (
            <div key={side} className="relative bg-black min-h-0">{videoEl(ref, asset)}<span className={`${tag} left-3`}>v{asset?.version}</span></div>
          ))}
        </div>
      ) : (
        <div ref={wipeBox} onPointerDown={onWipe} onPointerMove={onWipe} className="relative flex-1 min-h-0 bg-black cursor-ew-resize select-none touch-none">
          {videoEl(a, left)}
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${wipe * 100}%)` }}>{videoEl(b, right)}</div>
          <div className="absolute inset-y-0 w-0.5 -ml-px bg-white" style={{ left: `${wipe * 100}%` }}>
            <button type="button" role="slider" aria-label="Slide between versions" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(wipe * 100)}
              onKeyDown={(e) => { const d = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); setWipe((w) => Math.min(1, Math.max(0, w + d))); } }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white text-ink flex items-center justify-center !cursor-ew-resize"><ChevronLeft className="w-4 h-4 -mr-1" /><ChevronRight className="w-4 h-4 -ml-1" /></button>
          </div>
          <span className={`${tag} left-3`}>v{left?.version}</span>
          <span className={`${tag} right-3`}>v{right?.version}</span>
        </div>
      )}

      <div className="shrink-0 px-4 pt-2">
        <div className="relative py-2.5 cursor-pointer touch-none rounded" onPointerDown={onTrack}
          onPointerMove={(e) => { if (e.buttons & 1) onTrack(e); }} role="slider" tabIndex={0} aria-label="Position in the video"
          aria-valuemin={0} aria-valuemax={Math.round(durationMs / 1000)} aria-valuenow={Math.round(timeMs / 1000)} aria-valuetext={timecode(timeMs, fps)}>
          <div className="h-1.5 rounded-full bg-white/15 overflow-hidden"><div className="h-full bg-purple origin-left" style={{ transform: `scaleX(${durationMs ? Math.min(1, timeMs / durationMs) : 0})` }} /></div>
          <span className="absolute top-1/2 -mt-2 -ml-2 w-4 h-4 rounded-full bg-white" style={{ left: `${durationMs ? Math.min(100, (timeMs / durationMs) * 100) : 0}%` }} />
        </div>
      </div>
      <div className="shrink-0 flex items-center px-2 pb-3">
        <button type="button" onClick={() => step(-1)} className="btn-icon" aria-label="Previous frame"><ChevronLeft className="w-5 h-5" /></button>
        <button type="button" onClick={toggle} className="btn-icon !text-white" aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause className="w-[22px] h-[22px] fill-current" /> : <Play className="w-[22px] h-[22px] fill-current" />}</button>
        <button type="button" onClick={() => step(1)} className="btn-icon" aria-label="Next frame"><ChevronRight className="w-5 h-5" /></button>
        <span className="num ml-2 text-small">{timecode(timeMs, fps)}</span>
        <div className="ml-auto flex items-center">
          <DropMenu label="Speed" side="top" width="w-40" trigger={<button type="button" className="num h-9 px-3 rounded-full text-small font-semibold text-mute-dark hover:text-white" aria-label={`Speed ${rate}×`}>{rate}×</button>}
            items={[0.5, 1, 1.5, 2].map((x) => ({ label: `${x}×`, icon: rate === x ? Check : undefined, onClick: () => setRate(x) }))} />
          <DropMenu label="Sound" side="top" width="w-48" trigger={<button type="button" className="btn-icon" aria-label="Sound" title="Sound">{audio === 'off' ? <VolumeX className="w-[18px] h-[18px]" /> : <Volume2 className="w-[18px] h-[18px]" />}</button>}
            items={[['left', `Sound from v${left?.version}`], ['right', `Sound from v${right?.version}`], ['off', 'Sound off']].map(([id, label]) => ({ label, icon: audio === id ? Check : undefined, onClick: () => setAudio(id) }))} />
        </div>
      </div>
    </section>
  );
};

export default CompareView;
