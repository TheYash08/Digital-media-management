import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, FileText, Lock, Plus, Printer, RefreshCw, Trash2, Undo2, WalletMinimal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotifications } from '../../context/NotificationContext';
import Avatar from '../../components/common/Avatar';
import { Dialog } from '../../components/ui/dialog';
import { DropMenu } from '../../components/ui/menu';
import { Card, Field, MonthNav, Problem, Tag, Waiting } from '../../components/common/kit';
import { payrollService, formatMoney, monthKey, shiftMonth, monthLabel } from '../../services/peopleService';
import { roleLabel } from '../../utils/roles';

// Owner only. Members are paid a monthly salary or per piece (freelance).
// Each month: make payroll, check each row (pieces, bonus, advances,
// reimbursements), lock the month, mark rows paid, and share payslips.

export const TASK_TYPES = { video_editing: 'Video edit', graphic_design: 'Design', motion_graphics: 'Motion graphics' };
const signOf = (c) => (c === 'INR' ? '₹' : c);

export const PayrollPage = () => {
  const { showToast } = useNotifications();
  const [month, setMonth] = useState(shiftMonth(monthKey(), -1));
  const [pay, setPay] = useState(null);
  const [salaries, setSalaries] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [setting, setSetting] = useState(null); // a member, or 'payslip'

  const load = useCallback(async () => {
    setError('');
    try {
      const [p, s] = await Promise.all([payrollService.month(month), payrollService.salaries()]);
      setPay({ ...p, forMonth: month });
      setSalaries(s);
    } catch (err) {
      setError(err.message || 'Payroll did not load.');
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

  const shown = pay?.forMonth === month ? pay : null;
  const rows = shown?.items || [];
  const make = () => act(() => payrollService.generate(month));
  const paidCount = rows.filter((r) => r.status === 'paid').length;
  const over = month < monthKey();

  return (
    <div className="space-y-6 max-w-[1100px]">
      <div className="flex items-center justify-between gap-3">
        <MonthNav month={month} onChange={setMonth} />
        <div className="flex items-center gap-2">
          {shown && !rows.length && <button type="button" onClick={make} disabled={busy} className="btn-ink">{busy ? 'Working…' : 'Make payroll'}</button>}
          <DropMenu label="More for payroll" items={[
            rows.length > 0 && { label: 'Update amounts', hint: 'From attendance and finished tasks', icon: RefreshCw, disabled: busy, onClick: make },
            { label: 'Payslip details', hint: 'Agency name and address', icon: Printer, onClick: () => setSetting('payslip') }
          ]} />
        </div>
      </div>

      {error && <Problem message={error} onRetry={load} />}
      {!shown && !error && <Waiting />}

      {shown && rows.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 className="text-body font-normal tracking-normal text-mute">{shown.totals.pending > 0 ? 'Still to pay' : 'All paid'}</h2>
              <p className="num mt-1 text-[40px] leading-[46px] font-semibold tracking-[-0.035em]">{formatMoney(shown.totals.pending > 0 ? shown.totals.pending : shown.totals.net, currency)}</p>
            </div>
            <dl className="flex gap-8 text-body">
              <div><dt className="text-mute">Total</dt><dd className="num font-semibold">{formatMoney(shown.totals.net, currency)}</dd></div>
              <div><dt className="text-mute">Paid</dt><dd className="num font-semibold">{formatMoney(shown.totals.paid, currency)}</dd></div>
            </dl>
          </div>
          <div className="mt-5 h-2 rounded-full bg-ink-4 overflow-hidden" aria-hidden="true">
            <div className="h-full rounded-full bg-purple-bright origin-left transition-transform duration-300" style={{ transform: `scaleX(${shown.totals.net ? Math.min(1, shown.totals.paid / shown.totals.net) : 0})` }} />
          </div>
          <p className="mt-2.5 text-body text-mute">{paidCount} of {rows.length} people paid</p>
        </Card>
      )}

      {shown && !shown.locked && rows.length > 0 && (
        <div role="status" className="rounded-2xl border border-line-strong px-4 sm:px-5 py-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <Lock className="w-5 h-5 text-purple-deep shrink-0" aria-hidden="true" />
          <p className="flex-1 basis-60 text-body"><span className="font-semibold">Lock {monthLabel(month)} before you pay.</span> <span className="text-mute">{over ? 'Until then attendance can still change these amounts.' : 'You can lock it once the month is over.'}</span></p>
          {over && <Link to="/attendance?tab=calendar" className="btn-ink">Go to lock</Link>}
        </div>
      )}

      {shown && !rows.length && (
        <div className="rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
          <WalletMinimal className="w-8 h-8 mx-auto text-purple-deep" aria-hidden="true" />
          <p className="mt-3 text-section font-semibold">No payroll for {monthLabel(month)} yet</p>
          <p className="mt-1 text-body text-mute max-w-[46ch] mx-auto">Check how each person is paid below, then make payroll. Attendance, leave and finished tasks are counted for you.</p>
        </div>
      )}

      {rows.length > 0 && (
        <section aria-label="People">
          <ul className="rounded-2xl bg-ink-2 border border-line divide-y divide-line">
            {rows.map((row) => <PayrollRow key={row.id} row={row} currency={currency} busy={busy} act={act} locked={shown.locked} />)}
          </ul>
          {shown.locked && <p className="mt-3 text-body text-mute flex items-center gap-2"><Lock className="w-4 h-4" aria-hidden="true" /> {monthLabel(month)} is locked, so these amounts won’t change by themselves.</p>}
        </section>
      )}

      {salaries && (
        <Card title="How each person is paid">
          <ul className="divide-y divide-line -my-3">
            {salaries.members.map((m) => {
              const rates = Object.entries(TASK_TYPES).filter(([k]) => m.rates?.[k] !== undefined && m.rates[k] !== null);
              const freelance = m.payType === 'freelance';
              const set = freelance ? rates.length > 0 : m.monthlySalary !== null && m.monthlySalary !== undefined;
              return (
                <li key={m.id} className="py-3 flex items-center gap-3">
                  <Avatar name={m.name} src={m.avatarUrl} size={36} />
                  <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[1fr_1.3fr] sm:items-center sm:gap-4">
                    <div className="min-w-0"><p className="text-read font-semibold truncate">{m.name}</p><p className="hidden sm:block text-small text-mute truncate">{m.title || roleLabel(m.role)}</p></div>
                    <p className={cn('num text-body', !set && 'text-mute')}>
                      {!set ? 'Not set' : freelance ? rates.map(([k, l]) => `${l} ${formatMoney(m.rates[k], currency)}`).join(', ') : `${formatMoney(m.monthlySalary, currency)} a month`}
                    </p>
                  </div>
                  <button type="button" onClick={() => setSetting(m)} aria-label={`${set ? 'Change' : 'Set'} pay for ${m.name}`} className="btn-line btn-sm">{set ? 'Change' : 'Set pay'}</button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {setting === 'payslip' && <PayslipDialog act={act} onClose={() => setSetting(null)} />}
      {setting && setting !== 'payslip' && <PayDialog member={setting} currency={currency} act={act} onClose={() => setSetting(null)} />}
    </div>
  );
};

const PayrollRow = ({ row, currency: c, busy, act, locked }) => {
  const [open, setOpen] = useState(false);
  const paid = row.status === 'paid';
  const freelance = row.payType === 'freelance';
  return (
    <li>
      <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-3 min-w-0 flex-1 basis-60 text-left min-h-11 rounded-lg">
          <ChevronDown className={cn('w-4 h-4 shrink-0 text-mute transition-transform duration-150', !open && '-rotate-90')} aria-hidden="true" />
          <Avatar name={row.name} src={row.avatarUrl} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block text-read font-semibold truncate">{row.name}</span>
            <span className="num block text-body text-mute">{freelance ? `${row.pieces} piece${row.pieces === 1 ? '' : 's'}` : row.absentDays ? `Salary, absent ${row.absentDays} of ${row.workingDays} days` : 'Salary, full month'}</span>
          </span>
          <span className="num text-section font-semibold">{formatMoney(row.netAmount, c)}</span>
        </button>
        <span className="flex items-center gap-1.5 max-sm:w-full max-sm:pl-7 sm:w-[190px] justify-end">
          {paid ? <span className="flex-1 flex sm:justify-end"><Tag tone="ok" icon={Check}>Paid</Tag></span>
            : <button type="button" onClick={() => act(() => payrollService.pay(row.id))} disabled={busy || !locked} title={locked ? undefined : 'Lock the month first'} className="btn-line btn-sm max-sm:flex-1">Mark paid</button>}
          <Link to={`/payslips/${row.id}`} className="btn-icon" aria-label={`Payslip for ${row.name}`} title="Payslip"><FileText className="w-[18px] h-[18px]" /></Link>
          {paid ? <DropMenu label={`More for ${row.name}`} items={[{ label: 'Mark as not paid', icon: Undo2, disabled: busy, onClick: () => act(() => payrollService.unpay(row.id)) }]} /> : null}
        </span>
      </div>
      {open && <RowDetail row={row} c={c} act={act} paid={paid} />}
    </li>
  );
};

const Line = ({ children, amount, sign = '', strong }) => (
  <li className={cn('py-2.5 flex items-center gap-4 text-body', strong && 'font-semibold text-read')}>
    <span className="min-w-0 flex-1 break-words">{children}</span><span className="num whitespace-nowrap flex items-center gap-1">{sign}{amount}</span>
  </li>
);

const RowDetail = ({ row, c, act, paid }) => {
  const [editing, setEditing] = useState(null); // 'amounts' | 'line'
  const m = (n) => formatMoney(n, c);
  const freelance = row.payType === 'freelance';
  return (
    <div className="px-4 sm:pl-[84px] sm:pr-5 pb-5">
      <ul className="divide-y divide-line max-w-2xl">
        {!freelance && <Line amount={m(row.baseAmount)}>Monthly salary</Line>}
        {!freelance && row.deduction > 0 && <Line sign="−" amount={m(row.deduction)}>Absent {row.absentDays} of {row.workingDays} working days</Line>}
        {freelance && row.piecesDetail.map((p) => <PieceRow key={p.taskId} p={p} c={c} act={act} paid={paid} />)}
        {freelance && !row.piecesDetail.length && <li className="py-2.5 text-body text-mute">No tasks finished this month.</li>}
        {row.bonus > 0 && <Line sign="+" amount={m(row.bonus)}>Bonus</Line>}
        {row.adjustments.map((a) => (
          <Line key={a.id} sign={a.kind === 'advance' ? '−' : '+'} amount={<>{m(a.amount)}{!paid && <button type="button" onClick={() => act(() => payrollService.removeLine(a.id))} aria-label={`Remove ${a.description}`} className="btn-icon -my-2 -mr-2 hover:!text-bad"><Trash2 className="w-4 h-4" /></button>}</>}>
            {a.kind === 'advance' ? 'Advance' : 'Reimbursement'}: {a.description}
          </Line>
        ))}
        <Line strong amount={m(row.netAmount)}>To pay</Line>
      </ul>
      {row.note && <p className="mt-1 text-body text-mute">Note: {row.note}</p>}
      {!paid && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing('line')} className="btn-line btn-sm"><Plus className="w-4 h-4" /> Advance or reimbursement</button>
          <button type="button" onClick={() => setEditing('amounts')} className="btn-line btn-sm">{freelance ? 'Bonus and note' : 'Bonus, deduction and note'}</button>
        </div>
      )}
      {editing === 'line' && <LineDialog row={row} c={c} act={act} onClose={() => setEditing(null)} />}
      {editing === 'amounts' && <AmountsDialog row={row} c={c} act={act} freelance={freelance} onClose={() => setEditing(null)} />}
    </div>
  );
};

const Buttons = ({ onClose, label = 'Save' }) => (
  <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" className="btn-ink">{label}</button></div>
);
const Money = ({ id, c, value, onChange, ...rest }) => (
  <div className="relative">
    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-body text-mute" aria-hidden="true">{signOf(c)}</span>
    <input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={cn('field num', signOf(c).length > 1 ? '!pl-14' : '!pl-8')} {...rest} />
  </div>
);

const LineDialog = ({ row, c, act, onClose }) => {
  const [v, setV] = useState({ kind: 'advance', description: '', amount: '' });
  const advance = v.kind === 'advance';
  return (
    <Dialog title={`Add a line for ${row.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await act(() => payrollService.addLine(row.id, v))) onClose(); }}>
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Kind</legend>
          {[['advance', 'Advance', 'Taken off this pay'], ['reimbursement', 'Reimbursement', 'Added to this pay']].map(([k, l, hint]) => <Choice key={k} name="line-kind" on={v.kind === k} onPick={() => setV({ ...v, kind: k })} label={l} hint={hint} />)}
        </fieldset>
        <Field id="line-desc" label="What for"><input id="line-desc" data-autofocus required maxLength={200} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder={advance ? 'Advance on the 5th' : 'Cab to the shoot'} className="field" /></Field>
        <Field id="line-amt" label="Amount"><Money id="line-amt" required c={c} value={v.amount} onChange={(amount) => setV({ ...v, amount })} /></Field>
        <Buttons onClose={onClose} label="Add" />
      </form>
    </Dialog>
  );
};

const AmountsDialog = ({ row, c, act, freelance, onClose }) => {
  const [v, setV] = useState({ bonus: String(row.bonus || ''), deduction: String(row.deduction || ''), note: row.note || '' });
  return (
    <Dialog title={row.name} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await act(() => payrollService.update(row.id, { bonus: v.bonus || 0, ...(freelance ? {} : { deduction: v.deduction || 0 }), note: v.note }))) onClose(); }}>
        <Field id="am-bonus" label="Bonus"><Money id="am-bonus" data-autofocus c={c} value={v.bonus} onChange={(bonus) => setV({ ...v, bonus })} /></Field>
        {!freelance && <Field id="am-ded" label="Deduction" hint="Worked out from absent days. “Update amounts” works it out again."><Money id="am-ded" c={c} value={v.deduction} onChange={(deduction) => setV({ ...v, deduction })} /></Field>}
        <Field id="am-note" label="Note" optional hint="Shown on the payslip."><input id="am-note" maxLength={300} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} className="field" /></Field>
        <Buttons onClose={onClose} />
      </form>
    </Dialog>
  );
};

// One finished task on a freelancer's row, with its own rate.
const PieceRow = ({ p, c, act, paid }) => {
  const [editing, setEditing] = useState(false);
  const [rate, setRate] = useState(String(p.rate));
  return (
    <li className="py-2.5 flex items-center gap-4 text-body">
      <span className="min-w-0 flex-1"><span className="block break-words">{p.title}</span><span className="block text-small text-mute">{[TASK_TYPES[p.type], p.client, p.ownRate && 'own rate'].filter(Boolean).join(', ')}</span></span>
      <span className="num whitespace-nowrap">{formatMoney(p.rate, c)}</span>
      {!paid && <button type="button" onClick={() => setEditing(true)} aria-label={`Change the rate for ${p.title}`} className="btn-quiet btn-sm -mr-3">Change</button>}
      {editing && (
        <Dialog title="Rate for this task" onClose={() => setEditing(false)} width="max-w-sm">
          <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await act(() => payrollService.setTaskRate(p.taskId, rate))) setEditing(false); }}>
            <Field id="piece-rate" label={p.title} hint="Only this task. Their usual rate stays the same."><Money id="piece-rate" data-autofocus required c={c} value={rate} onChange={setRate} /></Field>
            <div className="pt-2 flex items-center gap-2">
              {p.ownRate && <button type="button" onClick={async () => { if (await act(() => payrollService.setTaskRate(p.taskId, null))) setEditing(false); }} className="btn-quiet !px-3 -ml-3">Use usual rate</button>}
              <button type="submit" className="btn-ink ml-auto">Save</button>
            </div>
          </form>
        </Dialog>
      )}
    </li>
  );
};

const Choice = ({ name, on, onPick, label, hint }) => (
  <label className={cn('px-4 py-3 rounded-xl border cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-purple-bright', on ? 'border-purple-bright bg-purple-soft' : 'border-line-strong hover:bg-mist')}>
    <input type="radio" name={name} checked={on} onChange={onPick} className="sr-only" />
    <span className="block text-read font-semibold">{label}</span><span className="block text-small text-mute">{hint}</span>
  </label>
);

const PayDialog = ({ member, currency, act, onClose }) => {
  const [type, setType] = useState(member.payType || 'salaried');
  const [salary, setSalary] = useState(member.monthlySalary === null || member.monthlySalary === undefined || member.payType === 'freelance' ? '' : String(member.monthlySalary));
  const [rates, setRates] = useState(() => Object.fromEntries(Object.keys(TASK_TYPES).map((k) => [k, member.rates?.[k] !== undefined ? String(member.rates[k]) : ''])));
  const save = async (e) => {
    e.preventDefault();
    const data = type === 'salaried' ? { payType: 'salaried', monthlySalary: salary.trim() === '' ? null : salary } : { payType: 'freelance', rates };
    if (await act(() => payrollService.setSalary(member.id, data))) onClose();
  };
  return (
    <Dialog title={`How ${member.name} is paid`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Kind of pay</legend>
          <Choice name="pay-type" on={type === 'salaried'} onPick={() => setType('salaried')} label="Salaried" hint="The same amount each month" />
          <Choice name="pay-type" on={type === 'freelance'} onPick={() => setType('freelance')} label="Freelance" hint="A rate per finished task" />
        </fieldset>
        {type === 'salaried'
          ? <Field id="pay-salary" label="Monthly salary" hint="Leave empty if you don’t pay them through Velnox."><Money id="pay-salary" c={currency} value={salary} onChange={setSalary} /></Field>
          : Object.entries(TASK_TYPES).map(([k, l]) => <Field key={k} id={`pay-${k}`} label={l}><Money id={`pay-${k}`} c={currency} value={rates[k]} onChange={(v) => setRates((r) => ({ ...r, [k]: v }))} /></Field>)}
        <Buttons onClose={onClose} />
      </form>
    </Dialog>
  );
};

const PayslipDialog = ({ act, onClose }) => {
  const [v, setV] = useState(null);
  useEffect(() => { payrollService.settings().then(setV).catch(() => setV({ agencyName: '', agencyAddress: '' })); }, []);
  return (
    <Dialog title="Payslip details" onClose={onClose}>
      {!v ? <Waiting rows={1} /> : (
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await act(() => payrollService.saveSettings(v))) onClose(); }}>
          <p className="text-body text-mute -mt-1">Printed at the top of every payslip.</p>
          <Field id="ps-name" label="Agency name"><input id="ps-name" maxLength={120} value={v.agencyName} onChange={(e) => setV({ ...v, agencyName: e.target.value })} className="field" /></Field>
          <Field id="ps-addr" label="Address"><input id="ps-addr" maxLength={300} value={v.agencyAddress} onChange={(e) => setV({ ...v, agencyAddress: e.target.value })} className="field" /></Field>
          <Buttons onClose={onClose} />
        </form>
      )}
    </Dialog>
  );
};

export default PayrollPage;
