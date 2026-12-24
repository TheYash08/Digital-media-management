import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Square, X } from 'lucide-react';
import { shortTime } from './reviewUtils';

export const MAX_VOICE_MS = 5 * 60 * 1000;
const BARS = 40;

// MP4 plays everywhere, so use it where the browser can record it.
const pickType = () => [['audio/mp4;codecs=mp4a.40.2', 'm4a'], ['audio/webm;codecs=opus', 'webm'], ['audio/mp4', 'm4a'], ['audio/ogg;codecs=opus', 'ogg']]
  .find(([t]) => window.MediaRecorder?.isTypeSupported?.(t));

export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && pickType());

const micError = (err) => {
  if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return 'The microphone is blocked. Allow it for this site in your browser, then try again.';
  if (err.name === 'NotFoundError') return 'No microphone was found. Plug one in and try again.';
  if (err.name === 'NotReadableError') return 'Another app is using the microphone. Close it and try again.';
  return 'Recording didn’t start. Try again.';
};

// The loudness of the whole recording as 40 bars.
const toBars = (levels) => {
  const top = Math.max(...levels, 0.01);
  return Array.from({ length: BARS }, (_, i) => {
    const part = levels.slice(Math.floor((i * levels.length) / BARS), Math.max(Math.floor(((i + 1) * levels.length) / BARS), Math.floor((i * levels.length) / BARS) + 1));
    return Math.round((Math.max(...part, 0) / top) * 100);
  });
};

// Records as soon as it's shown. onDone(file, { durationMs, peaks }) or onCancel(message).
export const VoiceRecorder = ({ onDone, onCancel }) => {
  const [ms, setMs] = useState(null); // null while the browser asks for the microphone
  const [levels, setLevels] = useState([]);
  const rec = useRef(null);
  const calls = useRef(null);
  calls.current = { onDone, onCancel };

  useEffect(() => {
    let stream; let ctx; let timer; let gone = false;
    const all = [];
    const chunks = [];
    const tidy = () => { clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (gone) { tidy(); return; }
        const [type, ext] = pickType();
        const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48000 });
        ctx = new AudioContext();
        const meter = ctx.createAnalyser();
        meter.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(meter);
        const wave = new Uint8Array(meter.fftSize);
        const started = performance.now();
        const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
        let length = 0;
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          tidy();
          if (gone) return;
          if (!chunks.length || length < 400) { calls.current.onCancel('That was too short. Hold on for a second or two.'); return; }
          const file = new File(chunks, `Voice note.${ext}`, { type: type.split(';')[0] });
          calls.current.onDone(file, { durationMs: Math.min(MAX_VOICE_MS, Math.round(length)), peaks: toBars(all) });
        };
        recorder.start();
        rec.current = { stop: () => { length = performance.now() - started; stop(); } };
        setMs(0);
        timer = setInterval(() => {
          meter.getByteTimeDomainData(wave);
          let sum = 0;
          for (const v of wave) sum += (v - 128) ** 2;
          all.push(Math.sqrt(sum / wave.length) / 128);
          setLevels(all.slice(-BARS));
          const now = performance.now() - started;
          setMs(now);
          if (now >= MAX_VOICE_MS) rec.current.stop();
        }, 100);
      } catch (err) {
        tidy();
        if (!gone) calls.current.onCancel(micError(err));
      }
    })();
    return () => { gone = true; rec.current?.stop(); tidy(); };
  }, []);

  return (
    <div className="flex items-center gap-2 h-12 pl-1 pr-1" role="group" aria-label="Recording a voice note">
      <button type="button" onClick={() => onCancel('')} aria-label="Cancel recording" title="Cancel" className="btn-icon"><X className="w-[18px] h-[18px]" /></button>
      {ms === null ? <p className="flex-1 text-body text-mute-dark">Allow the microphone to start…</p> : (
        <>
          <span className="w-2 h-2 rounded-full bg-[#FF6B76] animate-pulse shrink-0" aria-hidden="true" />
          <span className="num text-small w-9" role="timer" aria-label="Recording">{shortTime(ms)}</span>
          <span className="flex-1 min-w-0 h-8 flex items-center justify-end gap-[2px] overflow-hidden" aria-hidden="true">
            {levels.map((l, i) => <span key={i} className="w-[3px] shrink-0 rounded-full bg-purple-bright" style={{ height: `${Math.max(10, Math.min(100, l * 320))}%` }} />)}
          </span>
        </>
      )}
      <button type="button" onClick={() => rec.current?.stop()} disabled={ms === null} aria-label="Stop recording" title="Stop" className="w-10 h-10 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 rounded-full bg-purple hover:bg-[#6D28D9] text-white flex items-center justify-center disabled:opacity-40"><Square className="w-4 h-4 fill-current" /></button>
    </div>
  );
};

// One voice note plays at a time, and the video stops for it.
let playingNow = null;
export const stopVoice = () => { playingNow?.pause(); };

const FLAT = Array(BARS).fill(30);

export const VoicePlayer = ({ note, onPlay }) => {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0); // 0 to 1
  const [failed, setFailed] = useState(false);
  // A fresh link arrives with every update; only take it when nothing is playing.
  const [src, setSrc] = useState(note.url);
  useEffect(() => { if (!playing && !at) { setSrc(note.url); setFailed(false); } }, [note.url, playing, at]);
  useEffect(() => () => { if (playingNow === audio.current) playingNow = null; }, []);
  const total = note.durationMs / 1000;
  const peaks = note.peaks?.length ? note.peaks : FLAT;

  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a.paused) { a.pause(); return; }
    if (playingNow && playingNow !== a) playingNow.pause();
    playingNow = a;
    onPlay?.();
    a.play().catch((err) => { if (err.name !== 'AbortError') setFailed(true); });
  }, [onPlay]);

  if (!src || failed) return <p className="text-small text-mute-dark" role="status">This voice note can’t be played here. {failed && 'Reload the page to try again.'}</p>;
  return (
    <div className="flex items-center gap-2 max-w-[300px] h-11 pl-1 pr-3 rounded-full bg-white/[0.08]">
      <audio ref={audio} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setAt(Math.min(1, e.currentTarget.currentTime / total))} onEnded={() => { setPlaying(false); setAt(0); audio.current.currentTime = 0; }} onError={() => setFailed(true)} />
      <button type="button" onClick={toggle} aria-label={playing ? 'Pause voice note' : `Play voice note, ${shortTime(note.durationMs)}`} className="w-9 h-9 shrink-0 rounded-full bg-white text-[#0B0A10] flex items-center justify-center">
        {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
      </button>
      <span className="relative flex-1 min-w-0 h-7 flex items-center gap-[1.5px] rounded focus-within:outline-2 focus-within:outline-purple-bright">
        {peaks.map((p, i) => <span key={i} aria-hidden="true" className={`flex-1 min-w-px rounded-full ${i / peaks.length < at ? 'bg-purple-bright' : 'bg-white/35'}`} style={{ height: `${Math.max(12, p)}%` }} />)}
        <input type="range" min="0" max="1" step="0.01" value={at} aria-label="Position in the voice note" aria-valuetext={shortTime(at * note.durationMs)}
          onChange={(e) => { const v = Number(e.target.value); setAt(v); audio.current.currentTime = v * total; }} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
      </span>
      <span className="num text-small text-mute-dark shrink-0">{shortTime(playing || at ? at * note.durationMs : note.durationMs)}</span>
    </div>
  );
};
