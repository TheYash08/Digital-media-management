import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogIn, LogOut, X, AlertCircle, Lock } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import LeavePanel from './LeavePanel';
import CalendarPanel from './CalendarPanel';
import PageHeader from '../../components/common/PageHeader';
import Avatar from '../../components/common/Avatar';
import { attendanceService, monthKey, shiftMonth, monthLabel } from '../../services/peopleService';
import { roleLabel } from '../../utils/roles';

// Everyone checks in and out here. The owner and Project Leaders also see the
// whole team's month and can set or correct any day.

export const STATUS = {
  present: { label: 'Present', short: 'P', cell: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  half_day: { label: 'Half day', short: '½', cell: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  leave: { label: 'Leave', short: 'L', cell: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500' },
  absent: { label: 'Absent', short: 'A', cell: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  holiday: { label: 'Holiday', short: 'H', cell: 'bg-violet-100 text-violet-800', dot: 'bg-violet-500' }
};

const time = (iso) => (iso ? format(new Date(iso), 'h:mm a') : '');

const TABS = [
  { id: 'attendance', label: 'Attendance' },
  { id: 'leave', label: 'Leave' },
  { id: 'calendar', label: 'Holidays & settings' }
];

export const AttendancePage = () => {
  const { showToast } = useNotifications();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'attendance';

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Attendance"
        title="Attendance & leave"
        note="Check in when you start and out when you finish. Ask for leave here too."
      />
      <div className="flex gap-1 border-b border-line overflow-x-auto" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams(t.id === 'attendance' ? {} : { tab: t.id }, { replace: true })}
            className={`px-3 py-2 text-[13px] font-medium border-b-2 -mb-px whitespace-nowrap ${tab === t.id ? 'border-ink text-ink' : 'border-transparent text-mute hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'attendance' && <AttendanceGrid showToast={showToast} />}
      {tab === 'leave' && <LeavePanel toast={showToast} />}
      {tab === 'calendar' && <CalendarPanel toast={showToast} />}
    </div>
  );
};

const AttendanceGrid = ({ showToast }) => {
  const { isOwner } = useAuth();
  const [month, setMonth] = useState(monthKey());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // { member, day, record }

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await attendanceService.month(month));
    } catch (err) {
      setError(err.message || 'Could not load attendance.');
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const byKey = useMemo(() => {
    const map = new Map();
    (data?.records || []).forEach((r) => map.set(`${r.userId}|${r.day}`, r));
    return map;
  }, [data]);

  const days = data ? Array.from({ length: data.days }, (_, i) => `${data.month}-${String(i + 1).padStart(2, '0')}`) : [];

  const isOff = (day) => data && data.weeklyOffs.includes(new Date(`${day}T00:00:00`).getDay());
  const holidayName = (day) => data?.holidays?.[day];

  return (
    <div className="space-y-5">
      <TodayCard onChange={load} toast={showToast} />

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1">
          <button onClick={() => setMonth(shiftMonth(month, -1))} className="p-1.5 rounded-md hover:bg-paper-2" aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
          <h2 className="font-display text-[18px] font-semibold text-ink min-w-[150px] text-center">{monthLabel(month)}</h2>
          <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= monthKey()} className="p-1.5 rounded-md hover:bg-paper-2 disabled:opacity-30" aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <ul className="flex flex-wrap gap-3 text-[11.5px] text-mute">
          {Object.entries(STATUS).map(([key, s]) => (
            <li key={key} className="inline-flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${s.dot}`} />{s.label}</li>
          ))}
          <li className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gray-300" />Weekly off</li>
        </ul>
      </div>

      {data && (
        <div className={`flex flex-wrap items-center gap-2 text-[12px] px-3 py-2 rounded-lg border ${data.locked ? 'bg-paper-2 border-line text-ink' : 'border-dashed border-line text-mute'}`}>
          {data.locked && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>
            {data.workingDays} working days in {monthLabel(month)}.{' '}
            {data.locked ? 'This month is locked: nothing in it can change.' : isOwner ? 'When it looks right, lock it under Holidays & settings so payroll can be paid.' : ''}
          </span>
        </div>
      )}

      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>}
      {!data && !error && <div className="eyebrow p-6 text-center">Loading</div>}

      {data && (
        <div className="panel overflow-x-auto">
          <table className="text-[11px] border-collapse w-full">
            <thead>
              <tr className="bg-paper-2/70">
                <th scope="col" className="sticky left-0 bg-paper-2 z-10 text-left px-3 py-2 font-semibold text-ink min-w-[180px]">Member</th>
                {days.map((d) => (
                  <th key={d} scope="col" title={holidayName(d) || (isOff(d) ? 'Weekly off' : undefined)} className={`px-0 py-2 font-medium w-7 min-w-[28px] text-center ${d === data.today ? 'text-signal-600' : holidayName(d) ? 'text-violet-700' : isOff(d) ? 'text-faint' : 'text-mute'}`}>
                    <div>{Number(d.slice(8))}</div>
                    <div className="text-[9px] uppercase">{format(new Date(`${d}T00:00:00`), 'EEEEE')}</div>
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-semibold text-ink whitespace-nowrap">Present</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold text-ink whitespace-nowrap">Absent</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold text-ink whitespace-nowrap">Hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.members.map((m) => {
                const s = data.summary[m.id] || {};
                return (
                  <tr key={m.id}>
                    <th scope="row" className="sticky left-0 bg-card z-10 text-left px-3 py-1.5 font-normal">
                      <div className="flex items-center gap-2">
                        <Avatar name={m.name} src={m.avatarUrl} size={24} />
                        <div className="min-w-0">
                          <div className="text-[12px] font-medium text-ink truncate">{m.name}</div>
                          <div className="text-[10.5px] text-mute truncate">{m.title || roleLabel(m.role)}</div>
                        </div>
                      </div>
                    </th>
                    {days.map((d) => {
                      const r = byKey.get(`${m.id}|${d}`);
                      const hol = holidayName(d);
                      // A holiday or weekly off with nothing recorded shows as such.
                      const st = r ? STATUS[r.status] : hol ? STATUS.holiday : null;
                      const off = !r && !hol && isOff(d);
                      const future = d > data.today;
                      const label = r?.status === 'leave' && r.leaveType ? `${r.leaveType[0].toUpperCase()}${r.leaveType.slice(1)} leave` : st?.label;
                      const tip = r ? `${label}${r.checkIn ? ` · in ${time(r.checkIn)}` : ''}${r.checkOut ? ` · out ${time(r.checkOut)}` : ''}${r.note ? ` · ${r.note}` : ''}`
                        : hol ? `Holiday · ${hol}` : off ? 'Weekly off' : future ? '' : 'Not marked';
                      const cell = (
                        <span className={`mx-auto flex items-center justify-center w-6 h-6 rounded text-[10.5px] font-semibold ${st ? st.cell : off ? 'bg-gray-200 text-gray-500' : ''}`}>
                          {r?.status === 'leave' && r.leaveType === 'unpaid' ? 'U' : st ? st.short : off ? 'W' : ''}
                        </span>
                      );
                      return (
                        <td key={d} className={`p-0.5 text-center ${d === data.today ? 'bg-signal-50/50' : ''}`} title={tip}>
                          {data.canEdit && !future && !data.locked ? (
                            <button
                              onClick={() => setEditing({ member: m, day: d, record: r })}
                              aria-label={`${m.name}, ${format(new Date(`${d}T00:00:00`), 'd MMMM')}: ${tip}. Change`}
                              className="block w-full rounded hover:ring-1 hover:ring-ink/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
                            >
                              {cell}
                            </button>
                          ) : cell}
                        </td>
                      );
                    })}
                    <td className="px-3 text-right num text-ink">{(s.present || 0) + (s.half_day || 0) * 0.5}</td>
                    <td className="px-3 text-right num text-ink" title="Absent days plus unpaid leave">{(s.absent || 0) + (s.unpaid_leave || 0)}</td>
                    <td className="px-3 text-right num text-ink">{s.hours || 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <DayModal
          {...editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { showToast(msg, 'success'); setEditing(null); load(); }}
        />
      )}
    </div>
  );
};

// Check in / check out for today.
const TodayCard = ({ onChange, toast }) => {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);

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
  const checkedIn = !!r?.checkIn;
  const checkedOut = !!r?.checkOut;
  const marked = r && !r.checkIn && r.status !== 'present' ? STATUS[r.status]?.label : null;

  return (
    <div className="panel p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
      <div>
        <div className="eyebrow">Today{state?.day ? ` · ${format(new Date(`${state.day}T00:00:00`), 'EEEE d MMMM')}` : ''}</div>
        <p className="mt-1 text-[14px] text-ink">
          {!state ? 'Loading…'
            : marked ? <>You're marked <strong>{marked}</strong> today.</>
            : !checkedIn ? "You haven't checked in yet."
            : !checkedOut ? <>Checked in at <strong>{time(r.checkIn)}</strong>.</>
            : <>Checked in at <strong>{time(r.checkIn)}</strong>, out at <strong>{time(r.checkOut)}</strong>. Day done.</>}
        </p>
      </div>
      <div className="flex gap-2">
        {!checkedIn && (
          <button onClick={() => act(attendanceService.checkIn)} disabled={busy || !state} className="btn-ink">
            <LogIn className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Check in'}
          </button>
        )}
        {checkedIn && !checkedOut && (
          <button onClick={() => act(attendanceService.checkOut)} disabled={busy} className="btn-line">
            <LogOut className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Check out'}
          </button>
        )}
      </div>
    </div>
  );
};

const DayModal = ({ member, day, record, onClose, onSaved }) => {
  const [status, setStatus] = useState(record?.status || 'present');
  const [note, setNote] = useState(record?.note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      onSaved(res.message);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-sm shadow-modal" role="dialog" aria-modal="true" aria-label="Set attendance">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div>
            <h3 className="font-display text-[17px] font-semibold text-ink">{member.name}</h3>
            <p className="text-[11.5px] text-mute">{format(new Date(`${day}T00:00:00`), 'EEEE d MMMM yyyy')}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 py-4 space-y-3 text-xs">
          {error && <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded">{error}</div>}
          {record?.checkIn && (
            <p className="text-mute">Checked in {time(record.checkIn)}{record.checkOut ? `, out ${time(record.checkOut)}` : ''}.</p>
          )}
          <fieldset>
            <legend className="eyebrow mb-1.5">Status</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(STATUS).map(([key, s]) => (
                <label key={key} className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer ${status === key ? 'border-ink bg-paper-2' : 'border-line hover:border-ink/40'}`}>
                  <input type="radio" name="att-status" value={key} checked={status === key} onChange={() => setStatus(key)} className="sr-only" />
                  <span className={`w-2.5 h-2.5 rounded-full ${s.dot}`} />
                  <span className="text-[12.5px] text-ink">{s.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="att-note" className="eyebrow block mb-1.5">Note (optional)</label>
            <input id="att-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sick leave"
              className="w-full text-[13px] px-3 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink" />
          </div>
          <div className="flex justify-between gap-2 pt-1">
            {record ? (
              <button onClick={() => run(() => attendanceService.clearDay(member.id, day))} disabled={busy} className="text-[12px] text-mute hover:text-signal-600">Clear day</button>
            ) : <span />}
            <div className="flex gap-2">
              <button onClick={onClose} className="btn-line">Cancel</button>
              <button onClick={() => run(() => attendanceService.setDay(member.id, day, { status, note }))} disabled={busy} className="btn-ink">
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AttendancePage;
