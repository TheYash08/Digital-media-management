import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '../../context/AuthContext';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { DropMenu } from '../../components/ui/menu';
import { Card, Field, Problem, Tag, Waiting } from '../../components/common/kit';
import { leaveService, monthKey, monthLabel } from '../../services/peopleService';
import { timeService } from '../../services/timeService';

// Holidays (owner and Project Leaders), weekly offs and yearly leave
// allowances (owner), and the month lock (owner).

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const at = (d) => new Date(`${d}T00:00:00`);

export const CalendarPanel = ({ toast }) => {
  const { isOwner, isManager } = useAuth();
  const canEdit = isOwner || isManager;
  const year = new Date().getFullYear();
  const [data, setData] = useState(null); // { holidays, settings, locks }
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const [h, settings, l] = await Promise.all([leaveService.holidays(year), leaveService.settings(), leaveService.locks()]);
      setData({ holidays: h.holidays, settings, locks: l.locks || [] });
      setError('');
    } catch (err) {
      setError(err.message || 'The calendar did not load.');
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

  const today = format(new Date(), 'yyyy-MM-dd');
  const next = data?.holidays.find((h) => h.day >= today);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Holidays</h1>
        {canEdit && <button type="button" onClick={() => setAdding(true)} disabled={!data} className="btn-ink"><Plus className="w-4 h-4" /> Add holiday</button>}
      </div>
      {error && <Problem message={error} onRetry={load} />}
      {!data && !error && <Waiting />}
      {data && (
        <div className={cn('grid gap-6 items-start', 'xl:grid-cols-2')}>
          <Card title={`${year}`} note="A holiday isn’t a working day and doesn’t use up anyone’s leave.">
            {!data.holidays.length ? <p className="text-body text-mute">{canEdit ? 'No holidays yet. Add Diwali, Holi or your agency’s own days.' : 'No holidays added yet.'}</p> : (
              <ul className="space-y-1 -mx-2">
                {data.holidays.map((h) => (
                  <li key={h.id} className={cn('flex items-center gap-4 px-2 py-2 rounded-xl', h.day < today && 'opacity-60')}>
                    <span className="w-12 h-12 shrink-0 rounded-xl bg-purple-soft text-purple-deep flex flex-col items-center justify-center"><span className="num text-section font-semibold leading-5">{format(at(h.day), 'd')}</span><span className="text-tiny">{format(at(h.day), 'MMM')}</span></span>
                    <span className="min-w-0 flex-1"><span className="block text-read font-semibold break-words">{h.name}</span><span className="block text-body text-mute">{format(at(h.day), 'EEEE')}</span></span>
                    {h.id === next?.id && <Tag tone="purple">Next</Tag>}
                    {canEdit && <DropMenu label={`More for ${h.name}`} width="w-40" items={[{ label: 'Remove', icon: Trash2, danger: true, onClick: async () => { if (await confirmDialog({ title: `Remove ${h.name}?`, body: `${format(at(h.day), 'd MMMM')} becomes a normal day again.`, action: 'Remove', danger: true })) run(() => leaveService.removeHoliday(h.id)); } }]} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="space-y-6">
            {isOwner ? <MonthLocks locks={data.locks} run={run} /> : (
              <Card title="Weekly off and allowance">
                <p className="text-body">Weekly off: {data.settings.weeklyOffs.map((n) => WEEKDAYS[n]).join(', ') || 'none'}.</p>
                <p className="mt-1 text-body text-mute">Each year: {data.settings.allowances.casual} casual, {data.settings.allowances.sick} sick and {data.settings.allowances.paid} paid leave days.</p>
              </Card>
            )}
            {isOwner && <WorkRules settings={data.settings} run={run} />}
          </div>
        </div>
      )}
      {adding && <HolidayDialog onClose={() => setAdding(false)} onSave={async (v) => { if (await run(() => leaveService.addHoliday(v))) setAdding(false); }} />}
    </div>
  );
};

const HolidayDialog = ({ onClose, onSave }) => {
  const [v, setV] = useState({ day: '', name: '' });
  return (
    <Dialog title="Add holiday" onClose={onClose} width="max-w-sm">
      <form onSubmit={(e) => { e.preventDefault(); onSave(v); }} className="space-y-4">
        <Field id="hol-name" label="Name"><input id="hol-name" data-autofocus required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Diwali" className="field" /></Field>
        <Field id="hol-day" label="Date"><input id="hol-day" type="date" required value={v.day} onChange={(e) => setV({ ...v, day: e.target.value })} className="field" /></Field>
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" className="btn-ink">Add</button></div>
      </form>
    </Dialog>
  );
};

// The last 6 months with a lock or unlock button each.
const MonthLocks = ({ locks, run }) => {
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    return monthKey(d);
  });
  const by = new Map(locks.map((l) => [l.month, l]));
  const flip = async (m, l) => {
    const ok = await confirmDialog(l
      ? { title: `Unlock ${monthLabel(m)}?`, body: 'Its attendance and leave can be changed again.', action: 'Unlock' }
      : { title: `Lock ${monthLabel(m)}?`, body: 'Its attendance and leave can’t change after this, and payroll can be paid. You can unlock it later.', action: 'Lock month' });
    if (ok) run(() => (l ? leaveService.unlock(m) : leaveService.lock(m)));
  };
  return (
    <Card title="Lock a month" note="Lock it once attendance and leave are right. Then payroll can be paid.">
      <ul className="divide-y divide-line -my-2">
        {months.map((m, i) => {
          const l = by.get(m);
          return (
            <li key={m} className="min-h-14 py-2 flex items-center gap-3">
              <span className="min-w-0 flex-1"><span className="block text-read font-semibold">{monthLabel(m)}</span>{(l || i === 0) && <span className="block text-small text-mute">{l ? `Locked by ${l.lockedByName || 'the owner'}, ${format(new Date(l.lockedAt), 'd MMM')}` : 'Can be locked once the month is over'}</span>}</span>
              {l ? <button type="button" onClick={() => flip(m, l)} className="btn-quiet btn-sm"><Unlock className="w-4 h-4" /> Unlock</button>
                : i > 0 && <button type="button" onClick={() => flip(m)} className="btn-line btn-sm"><Lock className="w-4 h-4" /> Lock</button>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

// Weekly offs, allowances and the length of a working day.
const WorkRules = ({ settings, run }) => {
  const [offs, setOffs] = useState(settings.weeklyOffs);
  const [allow, setAllow] = useState(() => Object.fromEntries(['casual', 'sick', 'paid'].map((k) => [k, String(settings.allowances[k])])));
  const [hours, setHours] = useState('');
  const [timer, setTimer] = useState({ dayEnd: '20:00', idleHours: '3' });
  useEffect(() => {
    timeService.settings().then((r) => { setHours(String(r.hoursPerDay)); setTimer({ dayEnd: r.dayEnd, idleHours: String(r.idleHours) }); }).catch(() => setHours('8'));
  }, []);
  return (
    <>
      <Card title="Weekly off and allowance" note="Allowances are days per person, per year.">
        <form onSubmit={(e) => { e.preventDefault(); run(() => leaveService.saveSettings({ weeklyOffs: offs, allowances: Object.fromEntries(Object.entries(allow).map(([k, v]) => [k, Number(v)])) })); }}>
          <fieldset>
            <legend className="text-body font-semibold mb-1.5">Weekly off</legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d, i) => (
                <label key={d} className={cn('h-10 pointer-coarse:h-11 px-3.5 rounded-full border cursor-pointer text-body font-semibold flex items-center transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-purple-bright', offs.includes(i) ? 'bg-purple border-purple text-white' : 'border-line-strong text-mute hover:text-ink')}>
                  <input type="checkbox" className="sr-only" checked={offs.includes(i)} onChange={() => setOffs((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i]))} />{d.slice(0, 3)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-5 grid grid-cols-3 gap-3">
            {[['casual', 'Casual'], ['sick', 'Sick'], ['paid', 'Paid']].map(([k, l]) => <Field key={k} id={`allow-${k}`} label={l}><input id={`allow-${k}`} inputMode="decimal" value={allow[k]} onChange={(e) => setAllow((a) => ({ ...a, [k]: e.target.value }))} className="field num" /></Field>)}
          </div>
          <div className="mt-5 flex justify-end"><button type="submit" className="btn-line">Save</button></div>
        </form>
      </Card>
      <Card title="Hours in a working day" note="Used to work out what each hour of a salaried person’s time costs.">
        <form onSubmit={(e) => { e.preventDefault(); run(() => timeService.saveSettings({ hoursPerDay: Number(hours) })); }} className="flex items-end gap-3">
          <input aria-label="Hours in a working day" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} className="field num !w-28" />
          <button type="submit" className="btn-line">Save</button>
        </form>
      </Card>
      <Card title="Forgotten timers" note="A timer left running stops by itself at whichever comes first. The person is asked to keep the time or correct it.">
        <form onSubmit={(e) => { e.preventDefault(); run(() => timeService.saveSettings({ dayEnd: timer.dayEnd, idleHours: Number(timer.idleHours) })); }} className="flex flex-wrap items-end gap-3">
          <Field id="tm-end" label="Working day ends"><input id="tm-end" type="time" required value={timer.dayEnd} onChange={(e) => setTimer((t) => ({ ...t, dayEnd: e.target.value }))} className="field num !w-36" /></Field>
          <Field id="tm-idle" label="Hours without activity"><input id="tm-idle" inputMode="decimal" required value={timer.idleHours} onChange={(e) => setTimer((t) => ({ ...t, idleHours: e.target.value }))} className="field num !w-28" /></Field>
          <button type="submit" className="btn-line">Save</button>
        </form>
      </Card>
    </>
  );
};

export default CalendarPanel;
