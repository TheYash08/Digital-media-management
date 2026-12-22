import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Plus, Trash2, Repeat, Pencil, X, AlertCircle } from 'lucide-react';
import { expenseService, formatMoney, monthLabel, monthKey } from '../../services/peopleService';

// The agency's own expenses for a month (rent, software, internet...). Repeating
// ones are set up once and show up every month by themselves.

export const EXPENSE_CATEGORIES = {
  rent: 'Rent', software: 'Software', internet: 'Internet', equipment: 'Equipment',
  utilities: 'Electricity & utilities', marketing: 'Marketing', other: 'Other'
};
const inputClass = 'w-full text-[13px] px-2.5 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const nice = (d) => format(new Date(`${d}T00:00:00`), 'd MMM');

export const ExpensesPanel = ({ month, toast }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // 'oneoff' | 'recurring' | { edit: entry }

  const load = useCallback(async () => {
    try {
      setData(await expenseService.month(month));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load expenses.');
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

  if (error) return <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>;
  if (!data) return <div className="eyebrow p-6 text-center">Loading expenses</div>;
  const cur = data.currency;

  return (
    <div className="space-y-5">
      <section className="panel p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-ink">Agency expenses · {monthLabel(month)}</h2>
            <p className="text-[12px] text-mute">Money the agency spends that isn't for one client. Client costs go on the client's page.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setForm('recurring')} className="btn-line"><Repeat className="w-3.5 h-3.5" /> Repeating</button>
            <button onClick={() => setForm('oneoff')} className="btn-ink"><Plus className="w-3.5 h-3.5" /> Expense</button>
          </div>
        </div>

        {form && (
          <ExpenseForm
            kind={typeof form === 'string' ? form : 'edit'}
            entry={form.edit}
            month={month}
            currency={cur}
            onCancel={() => setForm(null)}
            onSubmit={async (v) => {
              const ok = await run(() => (form.edit ? expenseService.update(form.edit.id, v)
                : form === 'recurring' ? expenseService.addRecurring(v) : expenseService.add(v)));
              if (ok) setForm(null);
            }}
          />
        )}

        <div className="flex flex-wrap gap-2 text-[11.5px]">
          <span className="px-2 py-1 rounded-md bg-ink text-[#FFFDF8] num">Total {formatMoney(data.total, cur)}</span>
          {Object.entries(data.byCategory).map(([k, v]) => (
            <span key={k} className="px-2 py-1 rounded-md bg-paper-2 text-ink num">{EXPENSE_CATEGORIES[k]} {formatMoney(v, cur)}</span>
          ))}
        </div>

        {data.items.length === 0 ? <p className="text-[12px] text-mute">No expenses in {monthLabel(month)}.</p> : (
          <ul className="divide-y divide-line border border-line rounded-xl">
            {data.items.map((e) => (
              <li key={e.id} className="group px-3 py-2 flex items-center gap-3">
                <span className="num text-[12px] text-mute w-14">{nice(e.spentOn)}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] text-ink truncate">{e.description}</div>
                  <div className="text-[11px] text-mute">{EXPENSE_CATEGORIES[e.category]}{e.repeating ? ' · repeats monthly' : ''}</div>
                </div>
                <span className="num text-[13px] font-semibold text-ink">{formatMoney(e.amount, cur)}</span>
                <button onClick={() => setForm({ edit: e })} aria-label={`Edit ${e.description}`} className="p-1 rounded text-mute hover:bg-paper-2"><Pencil className="w-3.5 h-3.5" /></button>
                <button
                  onClick={() => window.confirm(e.repeating ? `Remove ${e.description} for ${monthLabel(month)} only? It keeps repeating in other months.` : `Remove ${e.description}?`) && run(() => expenseService.remove(e.id))}
                  aria-label={`Remove ${e.description}`} className="p-1 rounded text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel p-4">
        <h2 className="font-display text-[16px] font-semibold text-ink">Repeating expenses</h2>
        <p className="text-[12px] text-mute">Each one is added automatically every month. A new amount applies from the next month it's added.</p>
        {data.recurring.length === 0 ? <p className="text-[12px] text-mute mt-2">None yet. Add rent, software subscriptions or internet here.</p> : (
          <ul className="mt-3 divide-y divide-line border border-line rounded-xl">
            {data.recurring.map((r) => <RecurringRow key={`${r.id}-${r.amount}-${r.active}`} r={r} currency={cur} run={run} />)}
          </ul>
        )}
      </section>
    </div>
  );
};

const RecurringRow = ({ r, currency, run }) => {
  const [amount, setAmount] = useState(String(r.amount));
  const changed = amount !== String(r.amount);
  return (
    <li className={`px-3 py-2 flex flex-wrap items-center gap-3 ${r.active ? '' : 'opacity-60'}`}>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-ink">{r.description}</div>
        <div className="text-[11px] text-mute">{EXPENSE_CATEGORIES[r.category]} · on the {ordinal(r.dayOfMonth)} · since {monthLabel(r.startMonth)}{r.active ? '' : ' · paused'}</div>
      </div>
      <label htmlFor={`ramt-${r.id}`} className="sr-only">Monthly amount for {r.description}</label>
      <input id={`ramt-${r.id}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputClass} num w-28 text-right`} />
      {changed && <button onClick={() => run(() => expenseService.updateRecurring(r.id, { amount }))} className="btn-ink">Save</button>}
      <button onClick={() => run(() => expenseService.updateRecurring(r.id, { active: !r.active }))} className="btn-line">{r.active ? 'Pause' : 'Resume'}</button>
      <button
        onClick={() => window.confirm(`Stop ${r.description}? Months already added are kept.`) && run(() => expenseService.removeRecurring(r.id))}
        aria-label={`Stop ${r.description}`} className="p-1 rounded text-red-600 hover:bg-red-50"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </li>
  );
};

const ExpenseForm = ({ kind, entry, month, currency, onCancel, onSubmit }) => {
  const defaultDay = month === monthKey() ? format(new Date(), 'yyyy-MM-dd') : `${month}-01`;
  const [v, setV] = useState(() => entry
    ? { description: entry.description, category: entry.category, amount: String(entry.amount), spentOn: entry.spentOn }
    : kind === 'recurring'
      ? { description: '', category: 'rent', amount: '', dayOfMonth: '1', startMonth: month }
      : { description: '', category: 'software', amount: '', spentOn: defaultDay });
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
    <form onSubmit={submit} className="rounded-xl border border-ink/20 bg-paper-2/40 p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-ink">{entry ? 'Edit expense' : kind === 'recurring' ? 'New repeating expense' : 'New expense'}</h3>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="ex-desc" className="eyebrow block mb-1">What for</label>
          <input id="ex-desc" required maxLength={200} value={v.description} onChange={set('description')} placeholder={kind === 'recurring' ? 'e.g. Office rent' : 'e.g. Adobe Creative Cloud'} className={inputClass} />
        </div>
        <div>
          <label htmlFor="ex-amt" className="eyebrow block mb-1">Amount ({symbol}){kind === 'recurring' ? ' a month' : ''}</label>
          <input id="ex-amt" required inputMode="decimal" value={v.amount} onChange={set('amount')} className={`${inputClass} num`} />
        </div>
        <div>
          <label htmlFor="ex-cat" className="eyebrow block mb-1">Category</label>
          <select id="ex-cat" value={v.category} onChange={set('category')} className={inputClass}>
            {Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        {kind === 'recurring' ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ex-day" className="eyebrow block mb-1">Day of month</label>
              <input id="ex-day" type="number" min={1} max={28} required value={v.dayOfMonth} onChange={set('dayOfMonth')} className={`${inputClass} num`} />
            </div>
            <div>
              <label htmlFor="ex-start" className="eyebrow block mb-1">From</label>
              <input id="ex-start" type="month" required value={v.startMonth} onChange={set('startMonth')} className={inputClass} />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="ex-date" className="eyebrow block mb-1">Date</label>
            <input id="ex-date" type="date" required value={v.spentOn} onChange={set('spentOn')} className={inputClass} />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-line">Cancel</button>
        <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
};

export default ExpensesPanel;
