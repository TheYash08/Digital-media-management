import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ChevronDown, RefreshCw, Check, Undo2, AlertCircle, Lock, FileText, Trash2, Plus } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import PageHeader from '../../components/common/PageHeader';
import Avatar from '../../components/common/Avatar';
import { payrollService, formatMoney, monthKey, shiftMonth, monthLabel } from '../../services/peopleService';
import { roleLabel } from '../../utils/roles';

// Owner only. Members are paid a monthly salary or per piece (freelance).
// Each month: make payroll, check each row (pieces, bonus, advances,
// reimbursements), lock the month, mark rows paid, and share payslips.

export const TASK_TYPES = { video_editing: 'Video edit', graphic_design: 'Design', motion_graphics: 'Motion graphics' };
const inputClass = 'w-full text-[13px] px-2.5 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink num';

export const PayrollPage = () => {
  const { showToast } = useNotifications();
  const [month, setMonth] = useState(shiftMonth(monthKey(), -1));
  const [pay, setPay] = useState(null);
  const [salaries, setSalaries] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [p, s] = await Promise.all([payrollService.month(month), payrollService.salaries()]);
      setPay(p);
      setSalaries(s);
    } catch (err) {
      setError(err.message || 'Could not load payroll.');
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const currency = pay?.currency || salaries?.currency || 'INR';
  const act = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.message) showToast(res.message, res.warning ? 'warning' : 'success');
      await load();
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Payroll"
        title="Salary & payroll"
        note="Only you can see this page. Salaried members: absent days and unpaid leave come off pro rata over working days. Freelancers: each task finished in the month earns its rate."
      />

      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1">
            <button onClick={() => setMonth(shiftMonth(month, -1))} className="p-1.5 rounded-md hover:bg-paper-2" aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
            <h2 className="font-display text-[18px] font-semibold text-ink min-w-[150px] text-center">{monthLabel(month)}</h2>
            <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= monthKey()} className="p-1.5 rounded-md hover:bg-paper-2 disabled:opacity-30" aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button onClick={() => act(() => payrollService.generate(month))} disabled={busy} className="btn-ink">
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            {pay?.items?.length ? 'Update from attendance & tasks' : 'Make payroll'}
          </button>
        </div>

        {pay && !pay.locked && pay.items.length > 0 && (
          <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[12.5px] flex flex-wrap items-center gap-2" role="status">
            <AlertCircle className="w-3.5 h-3.5" />
            <span className="flex-1">{monthLabel(month)} isn't locked, so attendance can still change. Lock it before paying anyone.</span>
            <Link to="/attendance?tab=calendar" className="font-semibold underline">Lock the month</Link>
          </div>
        )}
        {pay && pay.locked && <p className="text-[12px] text-mute inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> {monthLabel(month)} is locked. Attendance and leave won't change.</p>}

        {pay && (
          <div className="panel overflow-hidden grid grid-cols-3">
            {[['Total', pay.totals.net], ['Paid', pay.totals.paid], ['Still to pay', pay.totals.pending]].map(([label, value]) => (
              <div key={label} className="px-4 py-3 border-r border-line last:border-r-0">
                <div className="eyebrow">{label}</div>
                <div className="font-display text-[22px] leading-none mt-2 font-semibold num text-ink">{formatMoney(value, currency)}</div>
              </div>
            ))}
          </div>
        )}

        {pay && pay.items.length === 0 && (
          <div className="panel border-dashed p-8 text-center text-[13px] text-mute">
            No payroll for {monthLabel(month)} yet. Set how each person is paid below, then press <strong className="text-ink">Make payroll</strong>.
          </div>
        )}

        {pay && pay.items.length > 0 && (
          <ul className="panel divide-y divide-line">
            {pay.items.map((row) => (
              <PayrollRow key={row.id} row={row} currency={currency} busy={busy} act={act} locked={pay.locked} />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-[18px] font-semibold text-ink">How each person is paid</h2>
          <p className="text-[12px] text-mute">Salaried: a monthly amount. Freelance: a rate per finished task of each kind. Leave someone empty if you don't pay them through Velnox.</p>
        </div>
        {salaries && (
          <ul className="panel divide-y divide-line">
            {salaries.members.map((m) => (
              <PayRow key={`${m.id}-${m.payType}-${m.monthlySalary}-${JSON.stringify(m.rates)}`} member={m} currency={currency} act={act} />
            ))}
          </ul>
        )}
      </section>

      <PayslipSettings act={act} />
    </div>
  );
};

const money = (n, c) => formatMoney(n, c);

const PayrollRow = ({ row, currency, busy, act, locked }) => {
  const [open, setOpen] = useState(false);
  const paid = row.status === 'paid';
  const freelance = row.payType === 'freelance';

  return (
    <li>
      <div className="px-4 py-3 flex flex-wrap items-center gap-3">
        <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-2 min-w-0 flex-1 text-left">
          <ChevronDown className={`w-4 h-4 text-mute transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
          <Avatar name={row.name} src={row.avatarUrl} size={28} />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-ink truncate">{row.name}</span>
            <span className="block text-[11.5px] text-mute num">
              {freelance
                ? `Freelance · ${row.pieces} piece${row.pieces === 1 ? '' : 's'} · ${money(row.pieceAmount, currency)}`
                : `Salary ${money(row.baseAmount, currency)} · absent ${row.absentDays} of ${row.workingDays} working days`}
            </span>
          </span>
        </button>
        <span className="num text-[14px] font-semibold text-ink">{money(row.netAmount, currency)}</span>
        {paid ? (
          <span className="inline-flex items-center gap-2">
            <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">Paid</span>
            <button onClick={() => act(() => payrollService.unpay(row.id))} disabled={busy} aria-label={`Mark ${row.name} unpaid`} title="Mark unpaid" className="p-1 rounded text-mute hover:bg-paper-2"><Undo2 className="w-3.5 h-3.5" /></button>
          </span>
        ) : (
          <button onClick={() => act(() => payrollService.pay(row.id))} disabled={busy || !locked} title={locked ? undefined : 'Lock the month first'} className="inline-flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-md bg-ink text-[#FFFDF8] hover:bg-black disabled:opacity-40">
            <Check className="w-3 h-3" /> Mark paid
          </button>
        )}
        <Link to={`/payslips/${row.id}`} className="inline-flex items-center gap-1 text-[11.5px] text-ink underline underline-offset-2"><FileText className="w-3 h-3" /> Payslip</Link>
      </div>
      {open && <RowDetail row={row} currency={currency} act={act} paid={paid} />}
    </li>
  );
};

const RowDetail = ({ row, currency, act, paid }) => {
  const [bonus, setBonus] = useState(String(row.bonus || ''));
  const [deduction, setDeduction] = useState(String(row.deduction || ''));
  const [note, setNote] = useState(row.note || '');
  const [line, setLine] = useState({ kind: 'advance', description: '', amount: '' });
  const freelance = row.payType === 'freelance';
  const c = currency;

  return (
    <div className="px-4 pb-4 pl-12 space-y-4 text-xs">
      {/* Earnings breakdown */}
      <table className="w-full max-w-xl text-[12.5px]">
        <tbody className="divide-y divide-line">
          {!freelance && <tr><td className="py-1.5">Monthly salary</td><td className="text-right num">{money(row.baseAmount, c)}</td></tr>}
          {!freelance && <tr><td className="py-1.5">Absent days ({row.absentDays} of {row.workingDays})</td><td className="text-right num text-signal-700">−{money(row.deduction, c)}</td></tr>}
          {freelance && row.piecesDetail.map((p) => <PieceRow key={p.taskId} p={p} c={c} act={act} paid={paid} />)}
          {freelance && row.piecesDetail.length === 0 && <tr><td className="py-1.5 text-mute" colSpan={2}>No tasks finished this month.</td></tr>}
          {row.bonus > 0 && <tr><td className="py-1.5">Bonus</td><td className="text-right num text-emerald-700">+{money(row.bonus, c)}</td></tr>}
          {row.adjustments.map((a) => (
            <tr key={a.id}>
              <td className="py-1.5">{a.kind === 'advance' ? 'Advance' : 'Reimbursement'}: {a.description}</td>
              <td className="text-right num whitespace-nowrap">
                <span className={a.kind === 'advance' ? 'text-signal-700' : 'text-emerald-700'}>{a.kind === 'advance' ? '−' : '+'}{money(a.amount, c)}</span>
                {!paid && (
                  <button onClick={() => act(() => payrollService.removeLine(a.id))} aria-label={`Remove ${a.description}`} className="ml-2 p-0.5 rounded text-red-600 hover:bg-red-50 align-middle"><Trash2 className="w-3 h-3" /></button>
                )}
              </td>
            </tr>
          ))}
          <tr className="font-semibold"><td className="py-1.5">To pay</td><td className="text-right num">{money(row.netAmount, c)}</td></tr>
        </tbody>
      </table>
      {row.note && <p className="text-mute">Note: {row.note}</p>}

      {!paid && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end max-w-3xl">
            {!freelance && (
              <div>
                <label htmlFor={`ded-${row.id}`} className="eyebrow block mb-1">Deduction</label>
                <input id={`ded-${row.id}`} inputMode="decimal" value={deduction} onChange={(e) => setDeduction(e.target.value)} className={inputClass} />
              </div>
            )}
            <div>
              <label htmlFor={`bonus-${row.id}`} className="eyebrow block mb-1">Bonus</label>
              <input id={`bonus-${row.id}`} inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} className={inputClass} />
            </div>
            <div className={freelance ? 'sm:col-span-2' : ''}>
              <label htmlFor={`note-${row.id}`} className="eyebrow block mb-1">Note</label>
              <input id={`note-${row.id}`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={inputClass} />
            </div>
            <button
              onClick={() => act(() => payrollService.update(row.id, { bonus: bonus || 0, ...(freelance ? {} : { deduction: deduction || 0 }), note }))}
              className="btn-ink"
            >
              Save
            </button>
          </div>
          <form
            onSubmit={async (e) => { e.preventDefault(); if (await act(() => payrollService.addLine(row.id, line))) setLine({ kind: line.kind, description: '', amount: '' }); }}
            className="grid grid-cols-1 sm:grid-cols-[150px_1fr_120px_auto] gap-2 items-end max-w-3xl"
          >
            <div>
              <label htmlFor={`kind-${row.id}`} className="eyebrow block mb-1">Add a line</label>
              <select id={`kind-${row.id}`} value={line.kind} onChange={(e) => setLine((l) => ({ ...l, kind: e.target.value }))} className={inputClass}>
                <option value="advance">Advance (taken off)</option>
                <option value="reimbursement">Reimbursement (added)</option>
              </select>
            </div>
            <div>
              <label htmlFor={`ldesc-${row.id}`} className="eyebrow block mb-1">What for</label>
              <input id={`ldesc-${row.id}`} required value={line.description} maxLength={200} onChange={(e) => setLine((l) => ({ ...l, description: e.target.value }))} placeholder={line.kind === 'advance' ? 'Advance on the 5th' : 'Cab to the shoot'} className={inputClass} />
            </div>
            <div>
              <label htmlFor={`lamt-${row.id}`} className="eyebrow block mb-1">Amount</label>
              <input id={`lamt-${row.id}`} required inputMode="decimal" value={line.amount} onChange={(e) => setLine((l) => ({ ...l, amount: e.target.value }))} className={inputClass} />
            </div>
            <button type="submit" className="btn-line"><Plus className="w-3.5 h-3.5" /> Add</button>
          </form>
          <p className="text-[11px] text-mute">"Update from attendance & tasks" works the deduction and pieces out again; bonus, lines and notes stay.</p>
        </>
      )}
    </div>
  );
};

// One finished task on a freelancer's row, with its own rate.
const PieceRow = ({ p, c, act, paid }) => {
  const [editing, setEditing] = useState(false);
  const [rate, setRate] = useState(String(p.rate));
  return (
    <tr>
      <td className="py-1.5">
        <span className="text-ink">{p.title}</span>
        <span className="text-mute"> · {TASK_TYPES[p.type]}{p.client ? ` · ${p.client}` : ''}{p.ownRate ? ' · own rate' : ''}</span>
      </td>
      <td className="text-right num whitespace-nowrap">
        {editing ? (
          <span className="inline-flex items-center gap-1">
            <label htmlFor={`rate-${p.taskId}`} className="sr-only">Rate for {p.title}</label>
            <input id={`rate-${p.taskId}`} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={`${inputClass} w-24 text-right`} />
            <button onClick={async () => { if (await act(() => payrollService.setTaskRate(p.taskId, rate))) setEditing(false); }} className="btn-ink">Save</button>
            {p.ownRate && <button onClick={() => act(() => payrollService.setTaskRate(p.taskId, null))} className="btn-line">Usual rate</button>}
          </span>
        ) : (
          <>
            {money(p.rate, c)}
            {!paid && <button onClick={() => setEditing(true)} className="ml-2 text-[11px] text-mute underline">Change</button>}
          </>
        )}
      </td>
    </tr>
  );
};

const PayRow = ({ member, currency, act }) => {
  const [type, setType] = useState(member.payType || 'salaried');
  const [salary, setSalary] = useState(member.monthlySalary === null || member.payType === 'freelance' ? '' : String(member.monthlySalary));
  const [rates, setRates] = useState(() => Object.fromEntries(Object.keys(TASK_TYPES).map((k) => [k, member.rates?.[k] !== undefined ? String(member.rates[k]) : ''])));
  const symbol = currency === 'INR' ? '₹' : currency;

  const save = (e) => {
    e.preventDefault();
    if (type === 'salaried') act(() => payrollService.setSalary(member.id, { payType: 'salaried', monthlySalary: salary.trim() === '' ? null : salary }));
    else act(() => payrollService.setSalary(member.id, { payType: 'freelance', rates }));
  };

  return (
    <li className="px-4 py-3">
      <form onSubmit={save} className="flex flex-wrap items-center gap-3">
        <Avatar name={member.name} src={member.avatarUrl} size={28} />
        <div className="min-w-0 flex-1 basis-40">
          <div className="text-[13px] font-medium text-ink truncate">{member.name}</div>
          <div className="text-[11px] text-mute truncate">{member.title || roleLabel(member.role)}</div>
        </div>
        <div className="inline-flex p-0.5 rounded-lg bg-paper-2 border border-line text-[12px]" role="radiogroup" aria-label={`How ${member.name} is paid`}>
          {[['salaried', 'Salaried'], ['freelance', 'Freelance']].map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={type === v} onClick={() => setType(v)}
              className={`px-2.5 py-1 rounded-md font-medium ${type === v ? 'bg-card text-ink shadow-sm' : 'text-mute'}`}>{l}</button>
          ))}
        </div>
        {type === 'salaried' ? (
          <div className="relative w-40">
            <label htmlFor={`sal-${member.id}`} className="sr-only">Monthly salary for {member.name}</label>
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-mute">{symbol}</span>
            <input id={`sal-${member.id}`} inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="Not set" className={`${inputClass} pl-6 text-right`} />
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(TASK_TYPES).map(([k, l]) => (
              <div key={k} className="w-28">
                <label htmlFor={`rate-${member.id}-${k}`} className="block text-[10.5px] text-mute">{l} ({symbol})</label>
                <input id={`rate-${member.id}-${k}`} inputMode="decimal" value={rates[k]} onChange={(e) => setRates((r) => ({ ...r, [k]: e.target.value }))} placeholder="—" className={`${inputClass} text-right`} />
              </div>
            ))}
          </div>
        )}
        <button type="submit" className="btn-line">Save</button>
      </form>
    </li>
  );
};

const PayslipSettings = ({ act }) => {
  const [v, setV] = useState(null);
  useEffect(() => { payrollService.settings().then(setV).catch(() => setV({ agencyName: '', agencyAddress: '' })); }, []);
  if (!v) return null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); act(() => payrollService.saveSettings(v)); }} className="panel p-4 space-y-3 text-xs max-w-2xl">
      <div>
        <h2 className="font-display text-[16px] font-semibold text-ink">On every payslip</h2>
        <p className="text-[12px] text-mute">Your agency's name and address, printed at the top.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="ps-name" className="eyebrow block mb-1">Agency name</label>
          <input id="ps-name" maxLength={120} value={v.agencyName} onChange={(e) => setV({ ...v, agencyName: e.target.value })} className={inputClass.replace(' num', '')} />
        </div>
        <div>
          <label htmlFor="ps-addr" className="eyebrow block mb-1">Address</label>
          <input id="ps-addr" maxLength={300} value={v.agencyAddress} onChange={(e) => setV({ ...v, agencyAddress: e.target.value })} className={inputClass.replace(' num', '')} />
        </div>
      </div>
      <div className="flex justify-end"><button type="submit" className="btn-ink">Save</button></div>
    </form>
  );
};

export default PayrollPage;
