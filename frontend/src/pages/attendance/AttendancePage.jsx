import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Lock, LogIn, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import LeavePanel from './LeavePanel';
import CalendarPanel from './CalendarPanel';
import Avatar from '../../components/common/Avatar';
import { Dialog } from '../../components/ui/dialog';
import { Card, Field, MonthNav, Problem, Tag, Waiting } from '../../components/common/kit';
import { attendanceService, monthKey, monthLabel } from '../../services/peopleService';
import { roleLabel } from '../../utils/roles';

// Everyone checks in and out here. The owner and Project Leaders also see the
// whole team's month and can set or correct any day.

// A normal day is a quiet dot; only the days that differ carry a letter.
export const STATUS = {
  present: { label: 'Present', short: '', cell: 'bg-ok-soft text-ok', dot: 'bg-ok' },
  half_day: { label: 'Half day', short: '½', cell: 'bg-warn-soft text-warn', dot: 'bg-warn' },
  leave: { label: 'Leave', short: 'L', cell: 'bg-purple text-white', dot: 'bg-purple' },
  absent: { label: 'Absent', short: 'A', cell: 'bg-bad-soft text-bad', dot: 'bg-bad' },
  holiday: { label: 'Holiday', short: 'H', cell: 'bg-purple-soft text-purple-deep', dot: 'bg-purple-bright' }
};

const at = (day) => new Date(`${day}T00:00:00`);
const time = (iso) => (iso ? format(new Date(iso), 'h:mm a') : '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const AttendancePage = () => {
  const { showToast } = useNotifications();
  const [params] = useSearchParams();
  const tab = params.get('tab');
  if (tab === 'leave') return <LeavePanel toast={showToast} />;
  if (tab === 'calendar') return <CalendarPanel toast={showToast} />;
  return <Attendance showToast={showToast} />;
};

// What one person's day looks like, in one place for the grid, the phone
// strip and the month view.
const readDay = (data, byKey, memberId, day) => {
  const record = byKey.get(`${memberId}|${day}`);
  const holiday = data.holidays?.[day];
  const off = !record && !holiday && data.weeklyOffs.includes(at(day).getDay());
  const future = day > data.today;
  const st = record ? STATUS[record.status] : holiday ? STATUS.holiday : null;
  const unpaid = record?.status === 'leave' && record.leaveType === 'unpaid';
  const label = record?.status === 'leave' && record.leaveType ? `${record.leaveType[0].toUpperCase()}${record.leaveType.slice(1)} leave` : st?.label;
  const text = record
    ? [label, record.checkIn && `in ${time(record.checkIn)}`, record.checkOut && `out ${time(record.checkOut)}`, record.note].filter(Boolean).join(', ')
    : holiday ? `Holiday, ${holiday}` : off ? 'Weekly off' : future ? 'Still to come' : 'Not marked';
  return { record, st, off, future, text, letter: unpaid ? 'U' : st?.short, missing: !st && !off && !future };
};

const DayMark = ({ d, today, className }) => (
  <span className={cn('flex items-center justify-center rounded-md text-tiny font-semibold', d.st ? d.st.cell : d.off ? 'bg-ink/[0.05]' : '', today && 'ring-2 ring-purple-bright', className)}>
    {d.letter || (d.st ? <span className={cn('w-1.5 h-1.5 rounded-full', d.st.dot)} /> : d.missing ? <span className="w-2 h-2 rounded-full border border-line-strong" /> : null)}
  </span>
);

const Attendance = ({ showToast }) => {
  const { user, isOwner } = useAuth();
  const [month, setMonth] = useState(monthKey());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [person, setPerson] = useState(null);   // whose month is open
  const [editing, setEditing] = useState(null); // { member, day, record }

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await attendanceService.month(month));
    } catch (err) {
      setError(err.message || 'Attendance did not load.');
    }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  const byKey = useMemo(() => new Map((data?.records || []).map((r) => [`${r.userId}|${r.day}`, r])), [data]);
  const shown = data?.month === month ? data : null;
  const days = shown ? Array.from({ length: shown.days }, (_, i) => `${shown.month}-${String(i + 1).padStart(2, '0')}`) : [];
  const read = (id, day) => readDay(shown, byKey, id, day);
  const canSet = (d) => shown.canEdit && !shown.locked && !d.future;
  const edit = (member, day) => setEditing({ member, day, record: byKey.get(`${member.id}|${day}`) });
  const team = shown?.canEdit;
  const me = shown?.members.find((m) => m.id === user?.id) || shown?.members[0];

  return (
    <div className="space-y-6">
      <div className={cn('grid gap-4', team && month === monthKey() && 'lg:grid-cols-[minmax(360px,1fr)_1fr] xl:grid-cols-[1fr_1.4fr]')}>
        <TodayCard onChange={load} toast={showToast} />
        {team && month === monthKey() && <TeamToday members={shown.members} read={(id) => read(id, shown.today)} />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <MonthNav month={month} onChange={setMonth} />
        {shown && (
          <p className="text-body text-mute flex items-center gap-2">
            {plural(shown.workingDays, 'working day')}
            {shown.locked ? <Tag icon={Lock}>Locked</Tag>
              : isOwner && month < monthKey() && <Link to="/attendance?tab=calendar" className="font-semibold text-purple-deep hover:underline underline-offset-4">Lock this month</Link>}
          </p>
        )}
      </div>

      {error && <Problem message={error} onRetry={load} />}
      {!shown && !error && <Waiting rows={2} />}

      {shown && !team && me && (
        <Card><MonthView member={me} data={shown} days={days} read={read} summary={shown.summary[me.id]} /></Card>
      )}

      {shown && team && (
        <>
          <TeamGrid data={shown} days={days} read={read} canSet={canSet} onDay={edit} onPerson={setPerson} />
          <ul className="lg:hidden grid gap-3 md:grid-cols-2">
            {shown.members.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setPerson(m)} className="w-full text-left rounded-2xl bg-ink-2 border border-line p-4">
                  <span className="flex items-center gap-3">
                    <Avatar name={m.name} src={m.avatarUrl} size={36} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-read font-semibold">{m.name}</span><Totals s={shown.summary[m.id]} /></span>
                    <ChevronRight className="w-5 h-5 text-mute shrink-0" aria-hidden="true" />
                  </span>
                  <span className="mt-3 flex gap-[2px]" aria-hidden="true">
                    {days.map((day) => { const d = read(m.id, day); return <span key={day} className={cn('flex-1 h-5 rounded-[3px]', d.st ? d.st.dot : d.missing ? 'bg-ink-4' : 'bg-ink/[0.05]', d.record?.status === 'present' && 'opacity-60')} />; })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Key />
        </>
      )}

      {person && !editing && shown && (
        <Dialog title={person.name} onClose={() => setPerson(null)} width="max-w-lg">
          <p className="text-body text-mute -mt-1 mb-4">{monthLabel(month)}</p>
          <MonthView member={person} data={shown} days={days} read={read} summary={shown.summary[person.id]} onDay={(day) => edit(person, day)} canSet={canSet} />
        </Dialog>
      )}
      {editing && (
        <DayEditor {...editing} onClose={() => setEditing(null)}
          onSaved={(msg) => { showToast(msg, 'success'); setEditing(null); load(); }} />
      )}
    </div>
  );
};

const Totals = ({ s = {} }) => (
  <span className="num block truncate text-small text-mute">
    {[`${(s.present || 0) + (s.half_day || 0) * 0.5} present`, (s.absent || 0) + (s.unpaid_leave || 0) > 0 && `${(s.absent || 0) + (s.unpaid_leave || 0)} absent`, `${s.hours || 0} hours`].filter(Boolean).join(', ')}
  </span>
);

const Key = () => (
  <ul className="flex flex-wrap gap-x-5 gap-y-2 text-small text-mute" aria-label="What the marks mean">
    {Object.entries(STATUS).map(([k, s]) => (
      <li key={k} className="inline-flex items-center gap-2"><DayMark d={{ st: s, letter: s.short }} className="w-5 h-5" />{s.label}</li>
    ))}
    <li className="inline-flex items-center gap-2"><DayMark d={{ st: STATUS.absent, letter: 'U' }} className="w-5 h-5 !bg-purple !text-white" />Unpaid leave</li>
    <li className="inline-flex items-center gap-2"><DayMark d={{ missing: true }} className="w-5 h-5" />Not marked</li>
    <li className="inline-flex items-center gap-2"><DayMark d={{ off: true }} className="w-5 h-5" />Weekly off</li>
  </ul>
);

// Who is in today, at a glance.
const TeamToday = ({ members, read }) => {
  const groups = { in: [], away: [], waiting: [] };
  members.forEach((m) => {
    const d = read(m.id);
    if (d.record && ['present', 'half_day'].includes(d.record.status)) groups.in.push(m);
    else if (d.record || d.st || d.off) groups.away.push(m);
    else groups.waiting.push(m);
  });
  const rows = [['In', groups.in], ['Not checked in yet', groups.waiting], ['Off today', groups.away]].filter(([, list]) => list.length);
  return (
    <Card className="flex flex-col justify-center">
      <h2 className="sr-only">Team today</h2>
      <dl className="flex flex-wrap gap-x-10 gap-y-5">
        {rows.map(([label, list]) => (
          <div key={label}>
            <dt className="text-body text-mute"><span className="num text-ink font-semibold">{list.length}</span> {label}</dt>
            <dd className="mt-2 flex flex-wrap gap-1.5">{list.map((m) => <span key={m.id} title={m.name}><Avatar name={m.name} src={m.avatarUrl} size={32} /><span className="sr-only">{m.name}</span></span>)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
};

// The team's month on computers. One Tab stop; arrow keys move between days.
const TeamGrid = ({ data, days, read, canSet, onDay, onPerson }) => {
  const table = useRef(null);
  const [cursor, setCursor] = useState([0, Math.max(0, days.indexOf(data.today))]);
  const onKeyDown = (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step || !e.target.dataset.cell) return;
    e.preventDefault();
    const [r, c] = e.target.dataset.cell.split(',').map(Number);
    const to = table.current.querySelector(`[data-cell="${r + step[0]},${c + step[1]}"]`);
    if (to) { setCursor([r + step[0], c + step[1]]); to.focus(); }
  };
  return (
    <div className="hidden lg:block relative rounded-2xl bg-ink-2 border border-line overflow-x-auto">
      <table ref={table} onKeyDown={onKeyDown} className="w-full border-separate border-spacing-0 text-small">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-ink-2 text-left pl-5 pr-2 h-14 font-semibold min-w-[176px]">Team</th>
            {days.map((d) => {
              const now = d === data.today;
              return (
                <th key={d} scope="col" title={data.holidays?.[d]} className="font-normal text-center min-w-[25px] px-0">
                  <span className="block text-tiny text-mute">{format(at(d), 'EEEEE')}</span>
                  <span className={cn('num mx-auto flex items-center justify-center w-6 h-6 rounded-full text-small', now ? 'bg-purple text-white font-semibold' : data.weeklyOffs.includes(at(d).getDay()) || data.holidays?.[d] ? 'text-mute' : 'text-ink')}>{Number(d.slice(8))}</span>
                </th>
              );
            })}
            {['Present', 'Absent', 'Hours'].map((h, i) => <th key={h} scope="col" className={cn('text-right font-semibold pl-3', i === 2 && 'pr-5')}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.members.map((m, r) => {
            const s = data.summary[m.id] || {};
            const gone = (s.absent || 0) + (s.unpaid_leave || 0);
            return (
              <tr key={m.id} className="group/row">
                <th scope="row" className="sticky left-0 z-10 bg-ink-2 group-hover/row:bg-ink-3 border-t border-line text-left font-normal p-0">
                  <button type="button" onClick={() => onPerson(m)} className="w-full flex items-center gap-3 pl-5 pr-2 h-[52px] text-left">
                    <Avatar name={m.name} src={m.avatarUrl} size={30} />
                    <span className="min-w-0"><span className="block text-body font-semibold truncate">{m.name}</span><span className="block text-tiny text-mute truncate max-w-[112px]">{m.title || roleLabel(m.role)}</span></span>
                  </button>
                </th>
                {days.map((day, c) => {
                  const d = read(m.id, day);
                  return (
                    <td key={day} title={d.future && !d.st ? undefined : d.text} className="border-t border-line p-0 text-center group-hover/row:bg-ink-3">
                      {canSet(d) ? (
                        <button type="button" data-cell={`${r},${c}`} tabIndex={cursor[0] === r && cursor[1] === c ? 0 : -1} onFocus={() => setCursor([r, c])} onClick={() => onDay(m, day)}
                          aria-label={`${m.name}, ${format(at(day), 'd MMMM')}: ${d.text}. Change`} className="group/day w-full h-[52px] flex items-center justify-center rounded-md">
                          <DayMark d={d} className="w-6 h-6 transition-transform group-hover/day:scale-110 group-hover/day:ring-2 group-hover/day:ring-purple-bright" />
                        </button>
                      ) : <span className="flex items-center justify-center h-[52px]"><DayMark d={d} className="w-6 h-6" /><span className="sr-only">{d.text}</span></span>}
                    </td>
                  );
                })}
                <td className="num border-t border-line text-right pl-3 text-body group-hover/row:bg-ink-3">{(s.present || 0) + (s.half_day || 0) * 0.5}</td>
                <td title="Absent days and unpaid leave" className={cn('num border-t border-line text-right pl-3 text-body group-hover/row:bg-ink-3', gone ? 'text-ink font-semibold' : 'text-mute')}>{gone}</td>
                <td className="num border-t border-line text-right pl-3 pr-5 text-body group-hover/row:bg-ink-3">{s.hours || 0}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

// One person's month as a calendar.
const MonthView = ({ member, data, days, read, summary = {}, onDay, canSet }) => {
  const lead = at(days[0]).getDay();
  const facts = [
    ['Present', (summary.present || 0) + (summary.half_day || 0) * 0.5],
    ['On leave', (summary.leave || 0) + (summary.unpaid_leave || 0)],
    ['Absent', summary.absent || 0],
    ['Hours', summary.hours || 0]
  ];
  return (
    <div>
      <dl className="grid grid-cols-4 gap-2 max-w-md">
        {facts.map(([k, v]) => <div key={k}><dd className="num text-title font-semibold leading-8">{v}</dd><dt className="text-small text-mute">{k}</dt></div>)}
      </dl>
      <div className="mt-5 grid grid-cols-7 gap-1 sm:gap-1.5 max-w-xl">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d} className="text-center text-small text-mute pb-1">{d}</span>)}
        {[...Array(lead)].map((_, i) => <span key={`b${i}`} />)}
        {days.map((day) => {
          const d = read(member.id, day);
          const inside = (
            <>
              <span className="num text-body">{Number(day.slice(8))}</span>
              <span className="h-4 flex items-center text-tiny font-semibold">{d.letter || (d.st ? <span className={cn('w-1.5 h-1.5 rounded-full', d.st.dot)} /> : d.missing && <span className="w-2 h-2 rounded-full border border-line-strong" />)}</span>
            </>
          );
          const look = cn('w-full h-12 rounded-lg flex flex-col items-center justify-center', d.st ? d.st.cell : d.off ? 'bg-ink/[0.05] text-mute' : d.missing ? '' : 'text-mute', day === data.today && 'ring-2 ring-purple-bright');
          return onDay && canSet?.(d)
            ? <button key={day} type="button" title={d.text} aria-label={`${format(at(day), 'd MMMM')}: ${d.text}. Change`} onClick={() => onDay(day)} className={cn(look, 'hover:ring-2 hover:ring-purple-bright')}>{inside}</button>
            : <span key={day} title={d.text} className={look}>{inside}<span className="sr-only">{d.text}</span></span>;
        })}
      </div>
      {!onDay && <div className="mt-5"><Key /></div>}
    </div>
  );
};

// Check in and out. The biggest thing on a phone, because it's used daily.
const TodayCard = ({ onChange, toast }) => {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  const load = useCallback(() => attendanceService.today().then(setState).catch(() => setState({ record: null })), []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast(res.message, 'success');
      await load();
      onChange?.();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const r = state?.record;
  const inAt = r?.checkIn;
  const outAt = r?.checkOut;
  const marked = r && !r.checkIn && r.status !== 'present' ? STATUS[r.status]?.label : null;
  return (
    <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
      <div>
        <h2 className="text-body font-normal tracking-normal text-mute">{format(now, 'EEEE, d MMMM')}</h2>
        <p className="num mt-1 text-[40px] leading-[44px] whitespace-nowrap font-semibold tracking-[-0.035em]">{format(now, 'h:mm')}<span className="text-section text-mute tracking-normal"> {format(now, 'a')}</span></p>
        <p className="mt-1.5 text-body text-mute" aria-live="polite">
          {!state ? '\u00a0' : marked ? `You’re marked ${marked.toLowerCase()} today.` : !inAt ? 'You haven’t checked in yet.'
            : !outAt ? `Checked in at ${time(inAt)}.` : `In at ${time(inAt)}, out at ${time(outAt)}. Done for today.`}
        </p>
      </div>
      {!inAt && <button type="button" onClick={() => act(attendanceService.checkIn)} disabled={busy || !state} className="btn-ink !h-14 !px-7 !text-read"><LogIn className="w-5 h-5" /> {busy ? 'Saving…' : 'Check in'}</button>}
      {inAt && !outAt && <button type="button" onClick={() => act(attendanceService.checkOut)} disabled={busy} className="btn-line !h-14 !px-7 !text-read"><LogOut className="w-5 h-5" /> {busy ? 'Saving…' : 'Check out'}</button>}
    </Card>
  );
};

const DayEditor = ({ member, day, record, onClose, onSaved }) => {
  const [status, setStatus] = useState(record?.status || 'present');
  const [note, setNote] = useState(record?.note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      onSaved((await fn()).message);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog title={member.name} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => attendanceService.setDay(member.id, day, { status, note })); }}>
        <p className="text-body text-mute -mt-1">{format(at(day), 'EEEE, d MMMM yyyy')}{record?.checkIn ? `. In at ${time(record.checkIn)}${record.checkOut ? `, out at ${time(record.checkOut)}` : ''}.` : ''}</p>
        <fieldset className="mt-5">
          <legend className="text-body font-semibold mb-1.5">Status</legend>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(STATUS).map(([key, s]) => (
              <label key={key} className={cn('flex items-center gap-3 px-3 h-12 rounded-xl border cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-purple-bright', status === key ? 'border-purple-bright bg-purple-soft' : 'border-line-strong hover:bg-mist')}>
                <input type="radio" name="att-status" value={key} checked={status === key} onChange={() => setStatus(key)} className="sr-only" />
                <DayMark d={{ st: s, letter: s.short }} className="w-6 h-6" /><span className="text-body font-semibold">{s.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field id="att-note" label="Note" optional className="mt-5">
          <input id="att-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Shoot day, left early" className="field" />
        </Field>
        {error && <p role="alert" className="mt-3 text-body text-bad">{error}</p>}
        <div className="mt-6 flex items-center gap-2">
          {record && <button type="button" onClick={() => run(() => attendanceService.clearDay(member.id, day))} disabled={busy} className="btn-quiet !px-3 -ml-3 mr-auto">Clear this day</button>}
          <button type="button" onClick={onClose} className="btn-line ml-auto">Cancel</button>
          <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Dialog>
  );
};

export default AttendancePage;
