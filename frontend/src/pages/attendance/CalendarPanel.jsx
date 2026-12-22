import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Trash2, Lock, Unlock, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { leaveService, monthKey, monthLabel } from '../../services/peopleService';
import { timeService } from '../../services/timeService';

// Holidays (owner and Project Leaders), weekly offs and yearly leave
// allowances (owner), and the month lock (owner).

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const inputClass = 'w-full text-[13px] px-2.5 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

export const CalendarPanel = ({ toast }) => {
  const { isOwner, isManager } = useAuth();
  const year = new Date().getFullYear();
  const [holidays, setHolidays] = useState(null);
  const [settings, setSettings] = useState(null);
  const [locks, setLocks] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [h, s, l] = await Promise.all([leaveService.holidays(year), leaveService.settings(), leaveService.locks()]);
      setHolidays(h.holidays);
      setSettings(s);
      setLocks(l.locks);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load the calendar.');
    }
  }, [year]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => {
    try {
      const res = await fn();
      toast(res.message, 'success');
      await load();
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };

  if (error) return <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>;
  if (!holidays || !settings) return <div className="eyebrow p-6 text-center">Loading</div>;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <HolidaysCard year={year} holidays={holidays} run={run} canEdit={isOwner || isManager} />
      {!isOwner && <WeeklyOffsNote settings={settings} />}
      {isOwner && <MonthLockCard locks={locks || []} run={run} />}
      {isOwner && <SettingsCard settings={settings} run={run} />}
      {isOwner && <HoursCard run={run} />}
    </div>
  );
};

const WeeklyOffsNote = ({ settings }) => (
  <section className="panel p-4">
    <h2 className="font-display text-[16px] font-semibold text-ink">Weekly off and leave allowance</h2>
    <p className="text-[13px] text-ink mt-1">
      Weekly off: {settings.weeklyOffs.length ? settings.weeklyOffs.map((n) => WEEKDAYS[n]).join(', ') : 'none'}.
    </p>
    <p className="text-[13px] text-ink">
      Each year: {settings.allowances.casual} casual, {settings.allowances.sick} sick and {settings.allowances.paid} paid leave days.
    </p>
  </section>
);

const HolidaysCard = ({ year, holidays, run, canEdit }) => {
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const add = async (e) => {
    e.preventDefault();
    if (await run(() => leaveService.addHoliday({ day, name }))) { setDay(''); setName(''); }
  };
  return (
    <section className="panel p-4">
      <h2 className="font-display text-[16px] font-semibold text-ink">Holidays in {year}</h2>
      <p className="text-[12px] text-mute">Shown as Holiday for everyone and not counted as working days or leave.</p>
      {canEdit && <form onSubmit={add} className="mt-3 grid grid-cols-1 sm:grid-cols-[150px_1fr_auto] gap-2 items-end text-xs">
        <div>
          <label htmlFor="hol-day" className="eyebrow block mb-1">Date</label>
          <input id="hol-day" type="date" required value={day} onChange={(e) => setDay(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="hol-name" className="eyebrow block mb-1">Name</label>
          <input id="hol-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali" className={inputClass} />
        </div>
        <button type="submit" className="btn-ink">Add</button>
      </form>}
      {holidays.length === 0 ? <p className="text-[12px] text-mute mt-3">No holidays added yet.</p> : (
        <ul className="mt-3 divide-y divide-line border border-line rounded-xl">
          {holidays.map((h) => (
            <li key={h.id} className="group px-3 py-2 flex items-center gap-3">
              <span className="num text-[12px] text-mute w-24">{format(new Date(`${h.day}T00:00:00`), 'EEE d MMM')}</span>
              <span className="text-[13px] text-ink flex-1">{h.name}</span>
              {canEdit && (
                <button onClick={() => window.confirm(`Remove ${h.name}?`) && run(() => leaveService.removeHoliday(h.id))} aria-label={`Remove ${h.name}`} className="p-1 rounded text-red-600 hover:bg-red-50">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

// The last 6 months with a lock/unlock button each.
const MonthLockCard = ({ locks, run }) => {
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    return monthKey(d);
  });
  const lockedBy = new Map(locks.map((l) => [l.month, l]));
  return (
    <section className="panel p-4">
      <h2 className="font-display text-[16px] font-semibold text-ink">Lock months</h2>
      <p className="text-[12px] text-mute">
        When a month's attendance and leave are right, lock it. Nobody can change it after that, and payroll can be paid.
        Leave still waiting must be decided first.
      </p>
      <ul className="mt-3 divide-y divide-line border border-line rounded-xl">
        {months.map((m) => {
          const l = lockedBy.get(m);
          const current = m === months[0];
          return (
            <li key={m} className="px-3 py-2 flex items-center gap-3">
              <span className="text-[13px] text-ink flex-1">{monthLabel(m)}</span>
              {l ? (
                <>
                  <span className="text-[11px] text-mute hidden sm:inline">Locked by {l.lockedByName || 'owner'} · {format(new Date(l.lockedAt), 'd MMM')}</span>
                  <button onClick={() => window.confirm(`Unlock ${monthLabel(m)}? Its attendance and leave can be changed again.`) && run(() => leaveService.unlock(m))} className="btn-line"><Unlock className="w-3.5 h-3.5" /> Unlock</button>
                </>
              ) : current ? (
                <span className="text-[11.5px] text-mute">Can be locked once the month is over</span>
              ) : (
                <button onClick={() => window.confirm(`Lock ${monthLabel(m)}? Attendance and leave for it can't change after this.`) && run(() => leaveService.lock(m))} className="btn-ink"><Lock className="w-3.5 h-3.5" /> Lock</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

const HoursCard = ({ run }) => {
  const [hours, setHours] = useState(null);
  useEffect(() => { timeService.settings().then((r) => setHours(String(r.hoursPerDay))).catch(() => setHours('8')); }, []);
  if (hours === null) return null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => timeService.saveSettings({ hoursPerDay: Number(hours) })); }} className="panel p-4 space-y-3 text-xs">
      <div>
        <h2 className="font-display text-[16px] font-semibold text-ink">Hours in a working day</h2>
        <p className="text-[12px] text-mute">Turns a monthly salary into an hourly cost: salary ÷ (working days × these hours). Used for the team cost of each client.</p>
      </div>
      <div className="flex items-end gap-2">
        <div className="w-28">
          <label htmlFor="hours-day" className="eyebrow block mb-1">Hours</label>
          <input id="hours-day" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} className={`${inputClass} num`} />
        </div>
        <button type="submit" className="btn-ink">Save</button>
      </div>
    </form>
  );
};

const SettingsCard = ({ settings, run }) => {
  const [offs, setOffs] = useState(settings.weeklyOffs);
  const [allow, setAllow] = useState({
    casual: String(settings.allowances.casual), sick: String(settings.allowances.sick), paid: String(settings.allowances.paid)
  });
  const toggle = (n) => setOffs((o) => (o.includes(n) ? o.filter((x) => x !== n) : [...o, n]));
  const save = (e) => {
    e.preventDefault();
    run(() => leaveService.saveSettings({
      weeklyOffs: offs,
      allowances: Object.fromEntries(Object.entries(allow).map(([k, v]) => [k, Number(v)]))
    }));
  };
  return (
    <form onSubmit={save} className="panel p-4 space-y-4 text-xs">
      <div>
        <h2 className="font-display text-[16px] font-semibold text-ink">Weekly offs and leave allowances</h2>
        <p className="text-[12px] text-mute">Weekly off days aren't working days. Allowances are days per person per year.</p>
      </div>
      <fieldset>
        <legend className="eyebrow mb-1.5">Weekly off</legend>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className={`px-2.5 py-1.5 rounded-lg border cursor-pointer text-[12.5px] ${offs.includes(i) ? 'bg-ink text-[#FFFDF8] border-ink' : 'border-line hover:border-ink/40'}`}>
              <input type="checkbox" className="sr-only" checked={offs.includes(i)} onChange={() => toggle(i)} />
              {d.slice(0, 3)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-3 gap-3">
        {[['casual', 'Casual'], ['sick', 'Sick'], ['paid', 'Paid']].map(([k, l]) => (
          <div key={k}>
            <label htmlFor={`allow-${k}`} className="eyebrow block mb-1">{l} days</label>
            <input id={`allow-${k}`} inputMode="decimal" value={allow[k]} onChange={(e) => setAllow((a) => ({ ...a, [k]: e.target.value }))} className={`${inputClass} num`} />
          </div>
        ))}
      </div>
      <div className="flex justify-end"><button type="submit" className="btn-ink">Save</button></div>
    </form>
  );
};

export default CalendarPanel;
