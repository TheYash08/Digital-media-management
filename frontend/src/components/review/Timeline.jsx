import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { formatTime, shortTime } from './reviewUtils';

// Comments very close together share one marker, so a video with a thousand
// comments still draws a few dozen.
const ROOM = 30; // pixels a marker needs
const group = (markers, durationMs, width) => {
  const gap = ROOM / width;
  const out = [];
  if (!durationMs) return out;
  for (const c of markers) {
    const at = Math.min(1, c.timeMs / durationMs);
    const last = out[out.length - 1];
    if (last && at - last.at < gap) last.list.push(c); else out.push({ at, list: [c] });
  }
  return out;
};

const Markers = memo(({ groups, activeId, onSelect, onPeek }) => groups.map(({ at, list }) => {
  const i = list.findIndex((c) => c.id === activeId);
  const on = i >= 0;
  const c = on ? list[i] : list.find((x) => !x.resolved) || list[0];
  const done = list.every((x) => x.resolved);
  const many = list.length > 1;
  return (
    <button key={list[0].id} type="button" onClick={() => onSelect(on ? list[(i + 1) % list.length] : c)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onPeek({ at, c, more: list.length - 1 })} onPointerLeave={() => onPeek(null)}
      style={{ left: `${at * 100}%`, zIndex: on ? 3 : done ? 1 : 2 }}
      aria-label={many ? `${list.length} comments near ${shortTime(c.timeMs)}${done ? ', done' : ''}` : `Comment by ${c.authorName} at ${shortTime(c.timeMs)}${done ? ', done' : ''}`}
      className={`num absolute top-0 -ml-3 min-w-6 h-6 px-1 rounded-full rounded-bl-[4px] text-tiny font-semibold flex items-center justify-center ring-2 ring-ink transition-transform hover:scale-110 before:absolute before:-inset-2 ${c.waiting ? 'animate-marker-in' : ''} ${on ? 'bg-white text-ink' : done ? 'bg-ink-4 text-mute-dark' : 'bg-purple text-white'}`}>
      {done && !many ? <Check className="w-3.5 h-3.5" /> : many ? list.length : (c.authorName || '?')[0].toUpperCase()}
    </button>
  );
}));
Markers.displayName = 'Markers';

// The line under the video, with a marker for every moment commented on. The
// playhead is moved directly, so playing doesn't redraw anything.
export const Timeline = memo(({ clock, durationMs, fps, format, markers, activeId, onSelect, onSeek, onGrab }) => {
  const track = useRef(null);
  const fill = useRef(null);
  const knob = useRef(null);
  const dragging = useRef(false);
  const [hover, setHover] = useState(null);
  const [peek, setPeek] = useState(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(1, Math.round(e.contentRect.width))));
    ro.observe(track.current);
    return () => ro.disconnect();
  }, []);
  const groups = useMemo(() => group(markers, durationMs, width), [markers, durationMs, width]);

  useEffect(() => {
    let second = -1;
    const paint = () => {
      const ms = clock.get();
      const part = durationMs ? Math.min(1, ms / durationMs) : 0;
      fill.current.style.transform = `scaleX(${part})`;
      knob.current.style.left = `${part * 100}%`;
      const s = Math.floor(ms / 1000);
      if (s !== second) {
        second = s;
        track.current.setAttribute('aria-valuenow', s);
        track.current.setAttribute('aria-valuetext', shortTime(ms));
      }
    };
    paint();
    return clock.subscribe(paint);
  }, [clock, durationMs]);

  const at = (e) => {
    const r = track.current.getBoundingClientRect();
    return { x: e.clientX - r.left, ms: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * durationMs };
  };
  const drop = () => { dragging.current = false; };
  return (
    <div className="px-4 pt-2.5 side:pt-3 select-none">
      <div className="relative h-7">
        <Markers groups={groups} activeId={activeId} onSelect={onSelect} onPeek={setPeek} />
        {peek && (
          <div className="absolute bottom-8 z-20 w-64 px-3 py-2 rounded-lg bg-white text-ink text-small animate-pop pointer-events-none"
            style={{ left: `clamp(0px, calc(${peek.at * 100}% - 128px), calc(100% - 256px))` }}>
            <p className="line-clamp-3"><strong>{peek.c.authorName}</strong> {peek.c.body || (peek.c.attachments?.some((a) => a.kind === 'voice') ? 'Voice note' : 'Attached a file')}</p>
            {peek.more > 0 && <p className="text-mute">and {peek.more} more here</p>}
          </div>
        )}
      </div>
      <div ref={track} className="relative py-2 cursor-pointer touch-none rounded group" role="slider" tabIndex={0}
        aria-label="Position in the video" aria-valuemin={0} aria-valuemax={Math.round(durationMs / 1000)} aria-valuenow={0}
        onPointerDown={(e) => { if (!durationMs) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); onGrab(); onSeek(at(e).ms); }}
        onPointerMove={(e) => { if (!durationMs) return; const p = at(e); setHover(p); if (dragging.current) onSeek(p.ms); }}
        onPointerUp={drop} onPointerCancel={drop} onPointerLeave={() => setHover(null)}>
        <div className="h-1.5 rounded-full bg-white/15 overflow-hidden"><div ref={fill} className="h-full bg-purple origin-left" /></div>
        <span ref={knob} className="absolute top-1/2 -mt-2 -ml-2 w-4 h-4 rounded-full bg-white" />
        {hover && !peek && <span className="num absolute bottom-full mb-1 -translate-x-1/2 text-tiny text-ink bg-white rounded px-1.5 py-0.5 pointer-events-none whitespace-nowrap" style={{ left: hover.x }}>{formatTime(hover.ms, fps, format)}</span>}
      </div>
    </div>
  );
});
Timeline.displayName = 'Timeline';

export default Timeline;
