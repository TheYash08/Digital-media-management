import React, { useCallback, useEffect, useState } from 'react';
import { Square } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import { timeService, TIMER_EVENT, formatMinutes } from '../../services/timeService';
import TimerCheck from './TimerCheck';

const ACTIVE_EVERY = 5 * 60 * 1000; // how often using the app is reported while a timer runs
// Questions closed without an answer: not asked again until the app is reopened.
const later = new Set();

// A small pill in the header while your timer runs, with a Stop button. Also
// tells the server you're here, so it can stop timers people forgot, and asks
// about one it stopped.
export const RunningTimer = () => {
  const { showToast } = useNotifications();
  const [running, setRunning] = useState(null);
  const [now, setNow] = useState(Date.now());

  const [check, setCheck] = useState(null); // a stopped timer to ask about

  const show = useCallback((r) => {
    setRunning(r.running);
    // Never on top of another window someone is filling in; the next look asks.
    if (r.check && !later.has(r.check.id) && !document.querySelector('[aria-modal="true"]')) setCheck(r.check);
  }, []);
  const load = useCallback(() => timeService.running().then(show).catch(() => {}), [show]);
  useEffect(() => {
    load();
    const tick = setInterval(() => setNow(Date.now()), 30000);
    const poll = setInterval(load, 120000);
    window.addEventListener(TIMER_EVENT, load);
    return () => { clearInterval(tick); clearInterval(poll); window.removeEventListener(TIMER_EVENT, load); };
  }, [load]);

  // Clicks, typing and scrolling count as activity; an open tab doesn't.
  const timing = !!running;
  useEffect(() => {
    if (!timing) return undefined;
    let last = 0;
    const onUse = () => {
      if (Date.now() - last < ACTIVE_EVERY) return;
      last = Date.now();
      timeService.active().then(show).catch(() => { last = 0; });
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
    events.forEach((e) => window.addEventListener(e, onUse, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, onUse));
  }, [timing, show]);

  const question = check && <TimerCheck key={check.id} entry={check} onClose={() => { later.add(check.id); setCheck(null); }} />;
  if (!running) return question;
  const elapsed = Math.max(0, Math.round((now - new Date(running.startedAt)) / 60000));
  const stop = async () => {
    try {
      const res = await timeService.stop();
      showToast(res.message, 'success');
      window.dispatchEvent(new Event(TIMER_EVENT));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  return (
    <>
    {question}
    <div className="timer-pill inline-flex shrink-0 items-center gap-1.5 sm:gap-2 pl-2 sm:pl-3 pr-1 py-1 rounded-full bg-purple-soft text-tiny max-w-[260px]" role="status" title={running.taskTitle}>
      <span className="w-2 h-2 rounded-full bg-purple animate-pulse" aria-hidden="true" />
      <span className="truncate text-ink max-sm:sr-only">{running.taskTitle}</span>
      <span className="num font-semibold text-ink">{formatMinutes(elapsed)}</span>
      <button onClick={stop} aria-label="Stop timer" className="p-1 pointer-coarse:p-2.5 rounded-full bg-purple text-white hover:bg-[#6D28D9]"><Square className="w-2.5 h-2.5" /></button>
    </div>
    </>
  );
};

export default RunningTimer;
