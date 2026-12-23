import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Play, Square, Clock, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { timeService, TIMER_EVENT, formatMinutes } from '../../services/timeService';

// Time on a task: start/stop a timer, log time by hand, leads see who spent how long.
export const TaskTime = ({ task }) => {
  const { user, isOwner, isManager } = useAuth();
  const { showToast } = useNotifications();
  const canTime = isOwner || isManager || task.assignedTo === user?.id;
  const [data, setData] = useState(null);
  const [running, setRunning] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [logging, setLogging] = useState(false);
  const [hours, setHours] = useState('');
  const [mins, setMins] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [entries, r] = await Promise.all([timeService.entries(task.id), timeService.running()]);
      setData(entries);
      setRunning(r.running);
    } catch {
      setData({ entries: [], totalMinutes: 0, byPerson: {} });
    }
  }, [task.id]);
  useEffect(() => { if (canTime || isOwner || isManager) load(); }, [load, canTime, isOwner, isManager]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    const onEvent = () => load();
    window.addEventListener(TIMER_EVENT, onEvent);
    return () => { clearInterval(t); window.removeEventListener(TIMER_EVENT, onEvent); };
  }, [load]);

  if (!canTime) return null;

  const act = async (fn, undo) => {
    setBusy(true);
    try {
      const res = await fn();
      showToast(res.message, 'success', undo && { label: 'Undo', onClick: () => act(() => undo(res)) });
      window.dispatchEvent(new Event(TIMER_EVENT));
      await load();
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const here = running?.taskId === task.id;
  const elapsed = here ? Math.max(0, Math.round((now - new Date(running.startedAt)) / 60000)) : 0;
  const finished = task.status === 'finished';
  const logged = (data?.entries || []).filter((e) => !e.running);
  const showWho = (isOwner || isManager) && new Set(logged.map((e) => e.userId)).size > 1;

  return (
    <div>
      <div className="flex items-center gap-2 min-h-9">
        <Clock className="w-4 h-4 text-mute shrink-0" aria-hidden="true" />
        <span className="text-body text-mute">Time</span>
        <span className="num text-body font-semibold text-ink">{formatMinutes((data?.totalMinutes || 0) + elapsed)}</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setLogging((v) => !v)} aria-expanded={logging} className="btn-quiet btn-sm">Log time</button>
          {here ? (
            <button type="button" disabled={busy} onClick={() => act(() => timeService.stop())} className="btn-line btn-sm">
              <Square className="w-3 h-3 fill-purple text-purple" /> Stop <span className="num">{formatMinutes(elapsed)}</span>
            </button>
          ) : !finished && (
            <button type="button" disabled={busy} onClick={() => act(() => timeService.start(task.id))} className="btn-line btn-sm">
              <Play className="w-3 h-3 fill-current" /> {running ? 'Switch timer here' : 'Start timer'}
            </button>
          )}
        </div>
      </div>

      {logging && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const total = (Number(hours) || 0) * 60 + (Number(mins) || 0);
            if (await act(() => timeService.log(task.id, { minutes: total }), (res) => timeService.remove(res.entry.id))) { setHours(''); setMins(''); setLogging(false); }
          }}
          className="mt-2 flex items-end gap-2 animate-fade-in"
        >
          {[['lh', 'Hours', 12, hours, setHours], ['lm', 'Minutes', 59, mins, setMins]].map(([id, label, max, value, set]) => (
            <label key={id} className="text-small text-mute">{label}
              <input type="number" min={0} max={max} value={value} onChange={(e) => set(e.target.value)} className="field num mt-1 block !w-20" />
            </label>
          ))}
          <button type="submit" disabled={busy} className="btn-line">Add time</button>
        </form>
      )}

      {showWho && (
        <details className="mt-1 text-small">
          <summary className="cursor-pointer text-mute hover:text-ink w-fit rounded">Who spent it</summary>
          <ul className="mt-1.5 space-y-1 max-h-40 overflow-y-auto">
            {logged.slice(0, 20).map((e) => (
              <li key={e.id} className="flex items-center gap-2">
                <span className="num text-mute w-14 shrink-0">{format(new Date(`${e.day}T00:00:00`), 'd MMM')}</span>
                <span className="truncate flex-1 text-ink">{e.userName}{e.note ? `, ${e.note}` : ''}</span>
                <span className="num text-ink">{formatMinutes(e.minutes)}</span>
                <button type="button" onClick={() => act(() => timeService.remove(e.id))} aria-label={`Remove ${formatMinutes(e.minutes)} by ${e.userName}`} className="btn-icon !w-7 !h-7 hover:!text-bad pointer-coarse:!w-11 pointer-coarse:!h-11">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default TaskTime;
