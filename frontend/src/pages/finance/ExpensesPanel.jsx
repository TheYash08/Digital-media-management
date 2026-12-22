import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Pause, Pencil, Play, Plus, Receipt, Repeat, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { DropMenu } from '../../components/ui/menu';
import { Card, Field, MonthNav, Problem, Tag, Waiting } from '../../components/common/kit';
import { expenseService, formatMoney, monthLabel, monthKey } from '../../services/peopleService';

// The agency's own expenses for a month (rent, software, internet...). Repeating
// ones are set up once and show up every month by themselves.

export const EXPENSE_CATEGORIES = {
  rent: 'Rent', software: 'Software', internet: 'Internet', equipment: 'Equipment',
  utilities: 'Electricity and utilities', marketing: 'Marketing', other: 'Other'
};
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const nice = (d) => format(new Date(`${d}T00:00:00`), 'd MMM');

export const ExpensesPanel = ({ month, onMonth, toast }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // 'oneoff' | 'recurring' | { edit: entry } | { amount: recurring }

  const load = useCallback(async () => {
    try {
      setData({ ...(await expenseService.month(month)), forMonth: month });
      setError('');
    } catch (err) {
      setError(err.message || 'Expenses did not load.');
    }
  }, [month]);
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
  const remove = async (e) => {
    if (await confirmDialog({ title: `Remove ${e.description}?`, body: e.repeating ? `Only for ${monthLabel(month)}. It keeps repeating in other months.` : `${money(e.amount)} on ${nice(e.spentOn)} is taken off this month’s total.`, action: 'Remove', danger: true })) run(() => expenseService.remove(e.id));
  };
  const stop = async (r) => {
    if (await confirmDialog({ title: `Stop ${r.description}?`, body: 'It won’t be added to new months. Months already added stay as they are.', action: 'Stop it', danger: true })) run(() => expenseService.removeRecurring(r.id));
  };

  const shown = data?.forMonth === month ? data : null;
  const money = (n) => formatMoney(n, data?.currency);
  const kinds = shown ? Object.entries(shown.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <MonthNav month={month} onChange={onMonth} />
        <button type="button" onClick={() => setForm('oneoff')} disabled={!shown} className="btn-ink"><Plus className="w-4 h-4" /> Add<span className="max-sm:hidden -ml-1">expense</span></button>
      </div>
      {error && <Problem message={error} onRetry={load} />}
      {!shown && !error && <Waiting />}
      {shown && (
        <div className="grid lg:grid-cols-[1.7fr_1fr] gap-4 sm:gap-6 items-start">
          <Card>
            <h2 className="text-body font-normal tracking-normal text-mute">Spent this month</h2>
            <p className="num mt-1 text-[40px] leading-[46px] font-semibold tracking-[-0.035em]">{money(shown.total)}</p>
            {!shown.items.length ? (
              <div className="mt-6 rounded-xl border border-dashed border-line-strong px-6 py-10 text-center"><Receipt className="w-7 h-7 mx-auto text-purple-deep" aria-hidden="true" /><p className="mt-3 text-read font-semibold">Nothing spent in {monthLabel(month)}</p><p className="mt-1 text-body text-mute">Add rent, software or internet. Costs for one client go on that client’s page.</p></div>
            ) : (
              <ul className="mt-5 divide-y divide-line border-t border-line -mb-3">
                {shown.items.map((e) => (
                  <li key={e.id} className="py-3 flex items-center gap-3 sm:gap-4">
                    <span className="num w-12 shrink-0 text-body text-mute">{nice(e.spentOn)}</span>
                    <span className="min-w-0 flex-1"><span className="block text-read font-semibold truncate">{e.description}</span><span className="flex items-center gap-1.5 text-body text-mute">{EXPENSE_CATEGORIES[e.category]}{e.repeating && <Repeat className="w-3.5 h-3.5" aria-label="Repeats every month" />}</span></span>
                    <span className="num text-read font-semibold">{money(e.amount)}</span>
                    <DropMenu label={`More for ${e.description}`} width="w-44" items={[{ label: 'Edit', icon: Pencil, onClick: () => setForm({ edit: e }) }, { label: 'Remove', icon: Trash2, danger: true, onClick: () => remove(e) }]} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="space-y-4 sm:space-y-6">
            {kinds.length > 1 && (
              <Card title="Where it went">
                <ul className="space-y-3.5">
                  {kinds.map(([k, v]) => (
                    <li key={k}><p className="flex justify-between gap-3 text-body"><span>{EXPENSE_CATEGORIES[k]}</span><span className="num font-semibold">{money(v)}</span></p><div className="mt-1.5 h-1.5 rounded-full bg-ink-4" aria-hidden="true"><div className="h-full rounded-full bg-purple-bright" style={{ width: `${(v / shown.total) * 100}%` }} /></div></li>
                  ))}
                </ul>
              </Card>
            )}
            <Card title="Every month" action={<button type="button" onClick={() => setForm('recurring')} className="btn-line btn-sm"><Plus className="w-4 h-4" /> Add</button>}>
              {!shown.recurring.length ? <p className="text-body text-mute">Add rent or subscriptions once and they show up every month.</p> : (
                <ul className="divide-y divide-line -my-3">
                  {shown.recurring.map((r) => (
                    <li key={r.id} className="py-3 flex items-center gap-3">
                      <span className="min-w-0 flex-1"><span className={cn('block text-read font-semibold truncate', !r.active && 'text-mute')}>{r.description}</span><span className="num block text-body text-mute">{money(r.amount)} on the {ordinal(r.dayOfMonth)}</span></span>
                      {!r.active && <Tag icon={Pause}>Paused</Tag>}
                      <DropMenu label={`More for ${r.description}`} items={[
                        { label: 'Change amount', icon: Pencil, onClick: () => setForm({ amount: r }) },
                        { label: r.active ? 'Pause' : 'Start again', icon: r.active ? Pause : Play, onClick: () => run(() => expenseService.updateRecurring(r.id, { active: !r.active })) },
                        'line', { label: 'Stop for good', icon: Trash2, danger: true, onClick: () => stop(r) }
                      ]} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
      {form && (
        <ExpenseDialog
          kind={form.amount ? 'amount' : typeof form === 'string' ? form : 'edit'} entry={form.edit || form.amount} month={month} currency={data.currency} onClose={() => setForm(null)}
          onSubmit={async (v) => {
            const ok = await run(() => (form.amount ? expenseService.updateRecurring(form.amount.id, { amount: v.amount })
              : form.edit ? expenseService.update(form.edit.id, v) : form === 'recurring' ? expenseService.addRecurring(v) : expenseService.add(v)));
            if (ok) setForm(null);
          }}
        />
      )}
    </>
  );
};

const TITLES = { oneoff: 'Add expense', recurring: 'Add a monthly expense', edit: 'Edit expense' };
const ExpenseDialog = ({ kind, entry, month, currency, onClose, onSubmit }) => {
  const [v, setV] = useState(() => (kind === 'amount' ? { amount: String(entry.amount) }
    : entry ? { description: entry.description, category: entry.category, amount: String(entry.amount), spentOn: entry.spentOn }
      : kind === 'recurring' ? { description: '', category: 'rent', amount: '', dayOfMonth: '1', startMonth: month }
        : { description: '', category: 'software', amount: '', spentOn: month === monthKey() ? format(new Date(), 'yyyy-MM-dd') : `${month}-01` }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit(kind === 'recurring' ? { ...v, dayOfMonth: Number(v.dayOfMonth) } : v);
    setBusy(false);
  };
  const symbol = currency === 'INR' ? '₹' : currency;
  return (
    <Dialog title={kind === 'amount' ? entry.description : TITLES[kind]} onClose={onClose} width={kind === 'amount' ? 'max-w-sm' : undefined}>
      <form onSubmit={submit} className="space-y-4">
        {kind !== 'amount' && <Field id="ex-desc" label="What for"><input id="ex-desc" data-autofocus required maxLength={200} value={v.description} onChange={set('description')} placeholder={kind === 'recurring' ? 'Office rent' : 'Adobe Creative Cloud'} className="field" /></Field>}
        <div className={cn('grid gap-3', kind !== 'amount' && 'grid-cols-2')}>
          <Field id="ex-amt" label={`Amount (${symbol})`} hint={kind === 'amount' ? 'Used from the next month it’s added.' : undefined}><input id="ex-amt" data-autofocus={kind === 'amount' ? '' : undefined} required inputMode="decimal" value={v.amount} onChange={set('amount')} className="field num" /></Field>
          {kind !== 'amount' && <Field id="ex-cat" label="Kind"><select id="ex-cat" value={v.category} onChange={set('category')} className="field">{Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
        </div>
        {kind === 'recurring' && (
          <div className="grid grid-cols-2 gap-3">
            <Field id="ex-day" label="Day of the month"><input id="ex-day" type="number" min={1} max={28} required value={v.dayOfMonth} onChange={set('dayOfMonth')} className="field num" /></Field>
            <Field id="ex-start" label="Starting"><input id="ex-start" type="month" required value={v.startMonth} onChange={set('startMonth')} className="field" /></Field>
          </div>
        )}
        {(kind === 'oneoff' || kind === 'edit') && <Field id="ex-date" label="Date"><input id="ex-date" type="date" required value={v.spentOn} onChange={set('spentOn')} className="field" /></Field>}
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Dialog>
  );
};

export default ExpensesPanel;
