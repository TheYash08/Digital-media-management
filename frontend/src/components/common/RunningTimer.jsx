import React, { useCallback, useEffect, useState } from 'react';
import { Square } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import { timeService, TIMER_EVENT, formatMinutes } from '../../services/timeService';

// A small pill in the header while your timer runs, with a Stop button.
export const RunningTimer = () => {
  const { showToast } = useNotifications();
  const [running, setRunning] = useState(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => timeService.running().then((r) => setRunning(r.running)).catch(() => {}), []);
  useEffect(() => {
    load();
    const tick = setInterval(() => setNow(Date.now()), 30000);
    const poll = setInterval(load, 120000);
    window.addEventListener(TIMER_EVENT, load);
    return () => { clearInterval(tick); clearInterval(poll); window.removeEventListener(TIMER_EVENT, load); };
  }, [load]);

  if (!running) return null;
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
    <div className="hidden sm:inline-flex items-center gap-2 pl-2.5 pr-1 py-1 rounded-full bg-signal-50 border border-signal-500/40 text-[11.5px] max-w-[260px]" role="status">
      <span className="w-2 h-2 rounded-full bg-signal-500 animate-pulse" aria-hidden="true" />
      <span className="truncate text-ink">{running.taskTitle}</span>
      <span className="num font-semibold text-ink">{formatMinutes(elapsed)}</span>
      <button onClick={stop} aria-label="Stop timer" className="p-1 rounded-full bg-signal-600 text-white hover:bg-signal-700"><Square className="w-2.5 h-2.5" /></button>
    </div>
  );
};

export default RunningTimer;
