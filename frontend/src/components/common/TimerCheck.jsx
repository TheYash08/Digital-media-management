import React, { useState } from 'react';
import { format } from 'date-fns';
import { Dialog } from '../ui/dialog';
import { useNotifications } from '../../context/NotificationContext';
import { timeService, TIMER_EVENT, formatMinutes } from '../../services/timeService';

const WHY = {
  day_end: 'the end of the working day',
  idle: 'after a long time with nothing happening in Velnox'
};

// Asked when someone comes back to a timer that was stopped for them.
// Closing it without an answer asks again next time.
export const TimerCheck = ({ entry, onClose }) => {
  const { showToast } = useNotifications();
  const [hours, setHours] = useState(String(Math.floor(entry.minutes / 60)));
  const [mins, setMins] = useState(String(entry.minutes % 60));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const total = (Number(hours) || 0) * 60 + (Number(mins) || 0);
  const changed = total !== entry.minutes;

  const answer = async (fn) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      showToast(res.message, 'success');
      onClose();
      window.dispatchEvent(new Event(TIMER_EVENT));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Your timer ran ${formatMinutes(entry.minutes)}. Is that right?`} onClose={onClose} width="max-w-sm">
      <form onSubmit={(e) => { e.preventDefault(); answer(() => (changed ? timeService.setMinutes(entry.id, total) : timeService.keep(entry.id))); }}>
        <p className="text-body text-ink break-words">“{entry.taskTitle}”</p>
        <p className="mt-1 text-body text-mute">It stopped by itself on {format(new Date(entry.endedAt), "d MMM 'at' h:mm a")}, {WHY[entry.autoStopped]}. If you’d finished earlier, set the real time.</p>
        {error && <p role="alert" className="mt-3 rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        <div className="mt-4 flex gap-3">
          {[['tc-hours', 'Hours', 12, hours, setHours], ['tc-mins', 'Minutes', 59, mins, setMins]].map(([id, label, max, value, set]) => (
            <label key={id} htmlFor={id} className="text-small text-mute">{label}
              <input id={id} type="number" inputMode="numeric" min={0} max={max} value={value} onChange={(e) => set(e.target.value)} className="field num mt-1 block !w-24" />
            </label>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <button type="button" disabled={busy} onClick={() => answer(() => timeService.remove(entry.id))} className="btn-quiet !px-3 -ml-3">Remove this time</button>
          <button type="submit" data-autofocus disabled={busy || total < 1} className="btn-ink">{changed ? `Set to ${formatMinutes(total)}` : `Keep ${formatMinutes(entry.minutes)}`}</button>
        </div>
      </form>
    </Dialog>
  );
};

export default TimerCheck;
