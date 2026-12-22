import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Play, Square, Clock, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { timeService, TIMER_EVENT, formatMinutes } from '../../services/timeService';

// Time on a task: start/stop a timer, log time by hand, see who spent how long.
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

  const act = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      showToast(res.message, 'success');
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

  return (
    <div className="rounded-lg border border-[#E3DCCD] bg-card p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758] inline-flex items-center gap-1"><Clock className="w-3 h-3" /> Time</span>
        <span className="num text-[13px] font-semibold text-ink">{formatMinutes((data?.totalMinutes || 0) + elapsed)}</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {here ? (
          <button disabled={busy} onClick={() => act(() => timeService.stop())} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-signal-600 text-white text-[12px] font-medium hover:bg-signal-700">
            <Square className="w-3 h-3" /> Stop · {formatMinutes(elapsed)}
          </button>
        ) : !finished && (
          <button disabled={busy} onClick={() => act(() => timeService.start(task.id))} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-ink text-[#FFFDF8] text-[12px] font-medium hover:bg-black">
            <Play className="w-3 h-3" /> Start timer
          </button>
        )}
        <button onClick={() => setLogging((v) => !v)} className="px-2.5 py-1.5 rounded-md border border-[#E3DCCD] text-[12px] text-ink hover:bg-gray-50">Log time</button>
      </div>
      {running && !here && <p className="text-[11px] text-mute">Your timer is running on “{running.taskTitle}”. Starting here stops it.</p>}

      {logging && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const total = (Number(hours) || 0) * 60 + (Number(mins) || 0);
            if (await act(() => timeService.log(task.id, { minutes: total }))) { setHours(''); setMins(''); setLogging(false); }
          }}
          className="flex items-end gap-1.5"
        >
          <div>
            <label htmlFor={`lh-${task.id}`} className="block text-[10.5px] text-mute">Hours</label>
            <input id={`lh-${task.id}`} type="number" min={0} max={12} value={hours} onChange={(e) => setHours(e.target.value)} className="w-14 text-[12px] px-2 py-1 rounded border border-[#E3DCCD] bg-card num" />
          </div>
          <div>
            <label htmlFor={`lm-${task.id}`} className="block text-[10.5px] text-mute">Minutes</label>
            <input id={`lm-${task.id}`} type="number" min={0} max={59} value={mins} onChange={(e) => setMins(e.target.value)} className="w-14 text-[12px] px-2 py-1 rounded border border-[#E3DCCD] bg-card num" />
          </div>
          <button type="submit" disabled={busy} className="px-2.5 py-1 rounded-md bg-ink text-[#FFFDF8] text-[12px]">Add</button>
        </form>
      )}

      {data?.entries?.length > 0 && (
        <ul className="space-y-1 max-h-36 overflow-y-auto">
          {data.entries.filter((e) => !e.running).slice(0, 20).map((e) => (
            <li key={e.id} className="group flex items-center gap-2 text-[11.5px]">
              <span className="text-mute w-12 shrink-0">{format(new Date(`${e.day}T00:00:00`), 'd MMM')}</span>
              <span className="truncate flex-1 text-ink">{e.userName}{e.note ? ` · ${e.note}` : ''}</span>
              <span className="num text-ink">{formatMinutes(e.minutes)}</span>
              {(e.userId === user?.id || isOwner || isManager) && (
                <button onClick={() => act(() => timeService.remove(e.id))} aria-label={`Remove ${formatMinutes(e.minutes)} by ${e.userName}`} className="p-0.5 rounded text-red-600 hover:bg-red-50 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default TaskTime;
