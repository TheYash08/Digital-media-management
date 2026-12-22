import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Check, Undo2, Pencil, AlertCircle } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import PageHeader from '../../components/common/PageHeader';
import Avatar from '../../components/common/Avatar';
import { payrollService, formatMoney, monthKey, shiftMonth, monthLabel } from '../../services/peopleService';
import { roleLabel } from '../../utils/roles';

// Owner only. Set each member's monthly salary once; each month, make the
// payroll from attendance (absent days are taken off pro rata, half days
// count half, leave and holidays are paid), add bonuses and mark rows paid.

const inputClass = 'w-full text-[13px] px-2.5 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink num';

export const PayrollPage = () => {
  const { showToast } = useNotifications();
  const [month, setMonth] = useState(monthKey());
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
      if (res?.message) showToast(res.message, 'success');
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Payroll"
        title="Salary & payroll"
        note="Only you can see this page. Absent days come off pro rata (half days count half); leave and holidays are paid."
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
            {pay?.items?.length ? 'Update from attendance' : 'Make payroll'}
          </button>
        </div>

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
            No payroll for {monthLabel(month)} yet. Set salaries below, then press <strong className="text-ink">Make payroll</strong>.
          </div>
        )}

        {pay && pay.items.length > 0 && (
          <div className="panel overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="bg-paper-2/70 text-left">
                <tr>
                  <th className="px-4 py-2 font-semibold">Member</th>
                  <th className="px-3 py-2 font-semibold text-right">Salary</th>
                  <th className="px-3 py-2 font-semibold text-right">Absent days</th>
                  <th className="px-3 py-2 font-semibold text-right">Deduction</th>
                  <th className="px-3 py-2 font-semibold text-right">Bonus</th>
                  <th className="px-3 py-2 font-semibold text-right">To pay</th>
                  <th className="px-4 py-2 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pay.items.map((row) => (
                  <PayrollRow key={`${row.id}-${row.bonus}-${row.deduction}-${row.note}`} row={row} currency={currency} busy={busy} act={act} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-[18px] font-semibold text-ink">Monthly salaries</h2>
          <p className="text-[12px] text-mute">Leave a salary empty for people you don't pay through Velnox.</p>
        </div>
        {salaries && (
          <ul className="panel divide-y divide-line">
            {salaries.members.map((m) => (
              <SalaryRow key={m.id} member={m} currency={currency} onSaved={(msg) => { showToast(msg, 'success'); load(); }} onError={(msg) => showToast(msg, 'error')} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

const PayrollRow = ({ row, currency, busy, act }) => {
  const [editing, setEditing] = useState(false);
  const [bonus, setBonus] = useState(String(row.bonus || ''));
  const [deduction, setDeduction] = useState(String(row.deduction || ''));
  const [note, setNote] = useState(row.note || '');
  const paid = row.status === 'paid';

  const save = () => act(async () => {
    const res = await payrollService.update(row.id, { bonus: bonus || 0, deduction: deduction || 0, note });
    setEditing(false);
    return res;
  });

  return (
    <>
      <tr>
        <td className="px-4 py-2">
          <div className="flex items-center gap-2">
            <Avatar name={row.name} src={row.avatarUrl} size={26} />
            <div className="min-w-0">
              <div className="font-medium text-ink truncate">{row.name}</div>
              {row.note && <div className="text-[11px] text-mute truncate">{row.note}</div>}
            </div>
          </div>
        </td>
        <td className="px-3 text-right num">{formatMoney(row.baseAmount, currency)}</td>
        <td className="px-3 text-right num">{row.absentDays}</td>
        <td className="px-3 text-right num text-signal-700">{row.deduction ? `−${formatMoney(row.deduction, currency)}` : '—'}</td>
        <td className="px-3 text-right num text-emerald-700">{row.bonus ? `+${formatMoney(row.bonus, currency)}` : '—'}</td>
        <td className="px-3 text-right num font-semibold text-ink">{formatMoney(row.netAmount, currency)}</td>
        <td className="px-4 text-right whitespace-nowrap">
          {paid ? (
            <span className="inline-flex items-center gap-2">
              <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">Paid</span>
              <button onClick={() => act(() => payrollService.unpay(row.id))} disabled={busy} aria-label={`Mark ${row.name} unpaid`} title="Mark unpaid" className="p-1 rounded text-mute hover:bg-paper-2"><Undo2 className="w-3.5 h-3.5" /></button>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <button onClick={() => setEditing((v) => !v)} aria-label={`Adjust ${row.name}`} title="Adjust" className="p-1 rounded text-mute hover:bg-paper-2"><Pencil className="w-3.5 h-3.5" /></button>
              <button onClick={() => act(() => payrollService.pay(row.id))} disabled={busy} className="inline-flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-md bg-ink text-[#FFFDF8] hover:bg-black">
                <Check className="w-3 h-3" /> Mark paid
              </button>
            </span>
          )}
        </td>
      </tr>
      {editing && !paid && (
        <tr className="bg-paper-2/40">
          <td colSpan={7} className="px-4 py-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
              <div>
                <label htmlFor={`ded-${row.id}`} className="eyebrow block mb-1">Deduction</label>
                <input id={`ded-${row.id}`} inputMode="decimal" value={deduction} onChange={(e) => setDeduction(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor={`bonus-${row.id}`} className="eyebrow block mb-1">Bonus</label>
                <input id={`bonus-${row.id}`} inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor={`note-${row.id}`} className="eyebrow block mb-1">Note</label>
                <input id={`note-${row.id}`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={inputClass} />
              </div>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setEditing(false)} className="btn-line">Cancel</button>
                <button onClick={save} disabled={busy} className="btn-ink">Save</button>
              </div>
            </div>
            <p className="text-[11px] text-mute mt-2">"Update from attendance" works the deduction out again from absences.</p>
          </td>
        </tr>
      )}
    </>
  );
};

const SalaryRow = ({ member, currency, onSaved, onError }) => {
  const [value, setValue] = useState(member.monthlySalary === null ? '' : String(member.monthlySalary));
  const [busy, setBusy] = useState(false);
  const changed = value !== (member.monthlySalary === null ? '' : String(member.monthlySalary));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await payrollService.setSalary(member.id, value.trim() === '' ? null : value);
      onSaved(res.message);
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="px-4 py-2.5">
      <form onSubmit={save} className="flex items-center gap-3">
        <Avatar name={member.name} src={member.avatarUrl} size={28} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-ink truncate">{member.name}</div>
          <div className="text-[11px] text-mute truncate">{member.title || roleLabel(member.role)}</div>
        </div>
        <label htmlFor={`sal-${member.id}`} className="sr-only">Monthly salary for {member.name}</label>
        <div className="relative w-40">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-mute">{currency === 'INR' ? '₹' : currency}</span>
          <input id={`sal-${member.id}`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Not set" className={`${inputClass} pl-6 text-right`} />
        </div>
        <span className="text-[11px] text-mute w-14 hidden sm:inline">/ month</span>
        <button type="submit" disabled={!changed || busy} className="btn-line disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </li>
  );
};

export default PayrollPage;
