import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Pause, Play, SkipBack } from 'lucide-react';
import { FILM_NAME, FILM_NOTES, FILM_SECONDS, filmFrame } from './film';
import SlideTabs from '../components/ui/tabs';
import ApprovedMoment from '../components/review/ApprovedMoment';

const FPS = 24;
const two = (x) => String(x).padStart(2, '0');
const code = (t) => `00:${two(Math.floor(t))}:${two(Math.floor((t % 1) * FPS))}`;
const clamp = (x) => Math.min(FILM_SECONDS - 0.02, Math.max(0, x));

// A working review room on the home page. The film is drawn by film.js, so it
// weighs a few kilobytes; notes, versions and approval all really respond.
export const HeroPlayer = () => {
  const reduce = useReducedMotion();
  const svg = useRef(null);
  const track = useRef(null);
  const fill = useRef(null);
  const knob = useRef(null);
  const clock = useRef(null);
  const slider = useRef(null);
  const root = useRef(null);
  const list = useRef(null);
  const time = useRef(reduce ? 10.2 : 0);
  const version = useRef('1');

  const [v, setV] = useState('1');
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState(null);
  const [mine, setMine] = useState([]);
  const [text, setText] = useState('');
  const [approved, setApproved] = useState(null); // the version signed off
  const [moment, setMoment] = useState(false);
  const [peek, setPeek] = useState(null);

  // Draw straight to the page, without re-rendering React on each frame.
  const paint = useCallback(() => {
    const t = time.current;
    if (svg.current) svg.current.innerHTML = filmFrame(t, Number(version.current), 'Host Grotesk');
    const share = t / FILM_SECONDS;
    if (fill.current) fill.current.style.transform = `scaleX(${share})`;
    if (knob.current) knob.current.style.left = `${share * 100}%`;
    if (clock.current) clock.current.textContent = code(t);
    slider.current?.setAttribute('aria-valuenow', t.toFixed(1));
    slider.current?.setAttribute('aria-valuetext', code(t));
  }, []);

  useEffect(() => { paint(); }, [paint]);

  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    let last = performance.now();
    let drawn = 0;
    const tick = (now) => {
      time.current += (now - last) / 1000;
      last = now;
      if (time.current >= FILM_SECONDS) {
        time.current = FILM_SECONDS - 0.02;
        paint();
        setPlaying(false);
        return;
      }
      if (now - drawn > 32) { drawn = now; paint(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, paint]);

  // Plays once by itself when seen, and stops when scrolled away.
  useEffect(() => {
    if (reduce) return undefined;
    let first = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) setPlaying(false);
      else if (first && e.intersectionRatio > 0.3) { first = false; setPlaying(true); }
    }, { threshold: [0, 0.35] });
    io.observe(root.current);
    return () => io.disconnect();
  }, [reduce]);

  const seek = (t) => { time.current = clamp(t); paint(); };
  const toggle = () => {
    if (!playing && time.current > FILM_SECONDS - 0.1) time.current = 0;
    setActive(null);
    setPlaying((p) => !p);
  };
  const pick = (note) => { setPlaying(false); setActive(note.id); seek(note.at); };
  const change = (next, at) => {
    version.current = next;
    setV(next);
    if (at !== undefined) { setPlaying(false); seek(at); } else paint();
  };

  const notes = useMemo(() => [
    ...FILM_NOTES.map((n) => ({ ...n, done: v === '2' })),
    ...mine.filter((n) => n.v === v)
  ].sort((a, b) => a.at - b.at), [mine, v]);

  const send = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const note = { id: `me${Date.now()}`, at: time.current, who: 'You', role: 'Just now', text: text.trim(), v, fresh: true };
    setMine((m) => [...m, note]);
    setText('');
    setActive(note.id);
  };
  useEffect(() => {
    const row = active && list.current?.querySelector(`[data-note="${active}"]`);
    if (row) list.current.scrollTo({ top: row.offsetTop - 60, behavior: reduce ? 'auto' : 'smooth' });
  }, [active, reduce]);

  const fromPointer = (e) => {
    const r = track.current.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * FILM_SECONDS);
  };
  const onKeyDown = (e) => {
    if (e.target.matches('input, button')) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); }
    const step = { ArrowLeft: -1 / FPS, ArrowRight: 1 / FPS, j: -1, l: 1 }[e.key];
    if (step) { e.preventDefault(); setPlaying(false); seek(time.current + step); }
  };
  const isApproved = approved === v;

  return (
    <section ref={root} aria-label="Try it: a review in Velnox" onKeyDown={onKeyDown}
      className="dark rounded-2xl bg-ink-2 ring-1 ring-line-dark overflow-hidden text-white grid lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 flex flex-col">
        <div className="h-14 px-3 sm:px-4 flex items-center gap-3">
          <span className="truncate text-body font-semibold">{FILM_NAME}</span>
          <SlideTabs dark look="pill" label="Version" value={v} onChange={(x) => change(x)} tabs={[{ id: '1', label: 'v1', name: 'Version 1' }, { id: '2', label: 'v2', name: 'Version 2' }]} />
          <button type="button" className={`${isApproved ? 'btn-glass' : 'btn-ink'} btn-sm ml-auto`}
            onClick={() => { setPlaying(false); if (isApproved) setApproved(null); else { setApproved(v); setMoment(true); } }}>
            {isApproved ? <><Check className="w-4 h-4 text-purple-bright" /> Approved</> : `Approve v${v}`}
          </button>
        </div>

        <div className="relative bg-black aspect-video">
          <svg ref={svg} viewBox="0 0 1280 720" className="absolute inset-0 w-full h-full" role="img" aria-label="Night Line, a 12 second sample film: a night train passes a waiting passenger" />
          <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="absolute inset-0 w-full h-full" tabIndex={-1} />
          <AnimatePresence>
            {moment && <ApprovedMoment title={`v${v} approved`} note="Everyone on the job is told straight away." onDone={() => setMoment(false)} />}
          </AnimatePresence>
        </div>

        <div className="px-3 sm:px-4 pt-3 pb-3">
          <div className="relative h-7">
            {notes.map((n) => (
              <button key={n.id} type="button" onClick={() => pick(n)} onPointerEnter={(e) => e.pointerType === 'mouse' && setPeek(n.id)} onPointerLeave={() => setPeek(null)}
                aria-label={`Note from ${n.who} at ${code(n.at)}`} style={{ left: `${(n.at / FILM_SECONDS) * 100}%` }}
                className={`absolute top-0 -ml-3 w-6 h-6 rounded-full rounded-bl-[4px] text-tiny font-semibold flex items-center justify-center transition-transform hover:scale-110 before:absolute before:-inset-2 ${n.fresh ? 'animate-marker-in' : ''} ${active === n.id ? 'bg-white text-ink' : n.done ? 'bg-ink-4 text-mute-dark' : 'bg-purple text-white'}`}>
                {n.done ? <Check className="w-3.5 h-3.5" /> : n.who[0]}
              </button>
            ))}
            {notes.filter((n) => n.id === peek).map((n) => (
              <div key={n.id} className="absolute bottom-8 z-10 w-60 px-3 py-2 rounded-lg bg-white text-ink text-small animate-pop pointer-events-none"
                style={{ left: `clamp(0px, calc(${(n.at / FILM_SECONDS) * 100}% - 120px), calc(100% - 240px))` }}>
                <strong>{n.who}</strong> {n.text}
              </div>
            ))}
          </div>
          <div ref={slider} role="slider" tabIndex={0} aria-label="Position in the film" aria-valuemin={0} aria-valuemax={FILM_SECONDS} aria-valuenow={0} className="py-2.5 cursor-pointer touch-none rounded-lg"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPlaying(false); setActive(null); fromPointer(e); }}
            onPointerMove={(e) => { if (e.buttons & 1) fromPointer(e); }}>
            <div ref={track} className="relative h-1.5 rounded-full bg-white/15">
              <div ref={fill} className="absolute inset-0 rounded-full bg-purple origin-left" style={{ transform: 'scaleX(0)' }} />
              <span ref={knob} className="absolute top-1/2 -mt-2 -ml-2 w-4 h-4 rounded-full bg-white" style={{ left: 0 }} />
            </div>
          </div>
          <div className="mt-1 flex items-center gap-1 -ml-1.5">
            <button type="button" className="btn-icon" aria-label="Back to the start" onClick={() => { setActive(null); seek(0); }}><SkipBack className="w-[18px] h-[18px]" /></button>
            <button type="button" className="btn-icon !text-white" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
              {playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
            </button>
            <span className="num text-small ml-1"><span ref={clock}>{code(0)}</span> <span className="text-mute-dark">/ {code(FILM_SECONDS)}</span></span>
          </div>
        </div>
      </div>

      <div className="min-w-0 flex flex-col border-t lg:border-t-0 lg:border-l border-line-dark lg:relative">
        <div className="flex flex-col lg:absolute lg:inset-0">
          <div className="h-14 px-4 flex items-center justify-between shrink-0">
            <h2 className="text-read">Notes on v{v}</h2>
            <span className="text-small text-mute-dark">{v === '2' ? 'All fixed' : `${notes.length} open`}</span>
          </div>
          <ol ref={list} className="relative flex-1 min-h-0 max-lg:max-h-72 overflow-y-auto px-2 space-y-0.5">
            {notes.map((n) => (
              <li key={n.id} data-note={n.id} className={n.fresh ? 'animate-note-in' : ''}>
                <div className={`rounded-lg transition-colors ${active === n.id ? 'bg-white/10' : 'hover:bg-white/[0.05]'}`}>
                  <button type="button" onClick={() => pick(n)} className="w-full text-left px-2.5 pt-2.5 pb-2.5 rounded-lg">
                    <span className="flex items-baseline gap-2">
                      <span className="text-body font-semibold">{n.who}</span>
                      <span className="text-small text-mute-dark">{n.role}</span>
                      <span className="num ml-auto text-small text-purple-bright">{code(n.at).slice(3)}</span>
                    </span>
                    <span className={`block mt-0.5 text-body ${n.done ? 'text-mute-dark' : 'text-white/85'}`}>{n.text}</span>
                  </button>
                  {n.id === 'n3' && v === '1' && (
                    <button type="button" onClick={() => change('2', n.at)} className="ml-2.5 mb-2.5 text-body font-semibold text-purple-bright hover:text-white min-h-8 pointer-coarse:min-h-11">See it fixed in v2</button>
                  )}
                  {n.done && n.id !== 'n2' && <span className="flex items-center gap-1.5 px-2.5 pb-2.5 -mt-1 text-small text-purple-bright"><Check className="w-3.5 h-3.5" /> Fixed in v2</span>}
                </div>
              </li>
            ))}
          </ol>
          <form onSubmit={send} className="p-3 flex gap-2 shrink-0">
            <input value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setPlaying(false)} maxLength={160}
              placeholder="Leave a note on this frame" aria-label="Leave a note on this frame" className="field flex-1 min-w-0" />
            <motion.button type="submit" disabled={!text.trim()} className="btn-white !px-3.5">Send</motion.button>
          </form>
        </div>
      </div>
    </section>
  );
};

export default HeroPlayer;
