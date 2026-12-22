import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Plus, Trash2, Check, X, AlertCircle, Pencil } from 'lucide-react';
import { billingService, formatMoney } from '../../services/peopleService';
import { formatMinutes } from '../../services/timeService';
import api from '../../services/api';

// A client's money, on the client page (owner only): subscriptions (what they
// pay you), payments received, and costs (what you spend on them).

export const CYCLES = { monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly', one_time: 'One time' };
export const COST_CATEGORIES = {
  freelancer: 'Freelancer', stock: 'Stock footage / music', ads: 'Ad spend', software: 'Software',
  travel: 'Travel', equipment: 'Equipment', other: 'Other'
};
const SUB_STATUS = {
  active: 'bg-emerald-100 text-emerald-800', paused: 'bg-amber-100 text-amber-800', cancelled: 'bg-paper-2 text-mute'
};

const ZOHO_STATUS = {
  paid: 'bg-emerald-100 text-emerald-800', sent: 'bg-sky-100 text-sky-800', overdue: 'bg-red-100 text-red-700',
  partially_paid: 'bg-amber-100 text-amber-800', draft: 'bg-paper-2 text-mute', void: 'bg-paper-2 text-mute'
};

const inputClass = 'w-full text-[13px] px-2.5 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';
const today = () => format(new Date(), 'yyyy-MM-dd');
const nice = (d) => (d ? format(new Date(`${d}T00:00:00`), 'd MMM yyyy') : '—');

export const ClientBilling = ({ clientId, toast }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // 'subscription' | 'cost' | 'payment' | { edit: sub }

  const load = useCallback(async () => {
    try {
      setData(await billingService.client(clientId));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load billing.');
    }
  }, [clientId]);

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

  if (error) return <section className="panel p-5 text-xs text-red-700 flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</section>;
  if (!data) return <section className="panel p-5"><div className="eyebrow">Loading billing</div></section>;

  const cur = data.currency;
  const s = data.summary;
  const todayStr = today();

  return (
    <section className="panel p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[17px] font-semibold">Billing</h2>
          <p className="text-[12px] text-mute">What this client pays you and what you spend on them. Team cost is hours logged on their tasks × each salaried member's hourly cost, plus freelance piece pay. Only you can see this.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setForm('subscription')} className="btn-line"><Plus className="w-3.5 h-3.5" /> Subscription</button>
          <button onClick={() => setForm('payment')} className="btn-line"><Plus className="w-3.5 h-3.5" /> Payment</button>
          <button onClick={() => setForm('cost')} className="btn-line"><Plus className="w-3.5 h-3.5" /> Cost</button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-line rounded-xl overflow-hidden border border-line">
        {[
          ['Monthly value', s.mrr],
          ['Received this month', s.receivedThisMonth],
          ['Spent this month', s.costsThisMonth],
          [`Team cost · ${formatMinutes(s.teamMinutesThisMonth)}`, s.teamCostThisMonth],
          ['True profit this month', s.trueProfitThisMonth],
          ['Profit (all time)', s.profitAllTime]
        ].map(([label, value]) => (
          <div key={label} className="bg-card px-3 py-2.5">
            <div className="eyebrow">{label}</div>
            <div className={`font-display text-[19px] leading-none mt-1.5 font-semibold num ${(label.startsWith('Profit') || label.startsWith('True')) && value < 0 ? 'text-signal-600' : 'text-ink'}`}>{formatMoney(value, cur)}</div>
          </div>
        ))}
      </div>

      {form && (
        <BillingForm
          kind={typeof form === 'string' ? form : 'subscription'}
          sub={form.edit}
          currency={cur}
          onCancel={() => setForm(null)}
          onSubmit={async (values) => {
            const ok = await run(() => {
              if (form.edit) return billingService.updateSubscription(form.edit.id, values);
              if (form === 'subscription') return billingService.addSubscription(clientId, values);
              if (form === 'payment') return billingService.addPayment(clientId, values);
              return billingService.addCost(clientId, values);
            });
            if (ok) setForm(null);
          }}
        />
      )}

      <div>
        <h3 className="eyebrow mb-2">Subscriptions</h3>
        {data.subscriptions.length === 0 ? (
          <p className="text-[12px] text-mute">No subscription yet. Add the retainer or plan this client pays for.</p>
        ) : (
          <ul className="divide-y divide-line border border-line rounded-xl">
            {data.subscriptions.map((sub) => {
              const overdue = sub.status === 'active' && sub.nextBillingDate && sub.nextBillingDate < todayStr;
              return (
                <li key={sub.id} className="px-3 py-2.5 flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-ink">{sub.planName}</span>
                      <span className={`text-[10.5px] px-1.5 py-0.5 rounded font-semibold capitalize ${SUB_STATUS[sub.status]}`}>{sub.status}</span>
                    </div>
                    <div className="text-[11.5px] text-mute num">
                      {formatMoney(sub.amount, cur)} · {CYCLES[sub.billingCycle]}
                      {sub.status === 'active' && sub.nextBillingDate && (
                        <> · <span className={overdue ? 'text-signal-600 font-semibold' : ''}>{overdue ? 'Overdue since' : 'Next bill'} {nice(sub.nextBillingDate)}</span></>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {data.zoho?.connected && sub.status === 'active' && sub.billingCycle !== 'one_time' && (
                      data.zoho.pushedSubscriptions.includes(sub.id)
                        ? <span className="text-[11px] text-emerald-700 font-semibold px-1.5">In Zoho</span>
                        : <button onClick={() => run(() => api.post(`/integrations/zoho/subscriptions/${sub.id}/push`, {}))} className="text-[11.5px] px-2 py-1 rounded-md border border-line hover:border-ink/40">Send to Zoho</button>
                    )}
                    {sub.status === 'active' && sub.nextBillingDate && (
                      <button onClick={() => run(() => billingService.recordPayment(sub.id))} className="inline-flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-md bg-ink text-[#FFFDF8] hover:bg-black">
                        <Check className="w-3 h-3" /> Record payment
                      </button>
                    )}
                    <button onClick={() => setForm({ edit: sub })} aria-label={`Edit ${sub.planName}`} className="p-1.5 rounded text-mute hover:bg-paper-2"><Pencil className="w-3.5 h-3.5" /></button>
                    <button
                      onClick={() => window.confirm(`Remove "${sub.planName}"? Payments already recorded stay.`) && run(() => billingService.removeSubscription(sub.id))}
                      aria-label={`Remove ${sub.planName}`}
                      className="p-1.5 rounded text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {data.zoho?.invoices?.length > 0 && (
        <div>
          <h3 className="eyebrow mb-2">Invoices in Zoho Books</h3>
          <ul className="divide-y divide-line border border-line rounded-xl">
            {data.zoho.invoices.map((i) => (
              <li key={i.id} className="px-3 py-2 flex flex-wrap items-center gap-3 text-[12.5px]">
                <span className="font-medium text-ink">{i.number}</span>
                <span className="text-mute">{nice(i.date)}{i.dueDate ? ` · due ${nice(i.dueDate)}` : ''}</span>
                <span className={`text-[10.5px] px-1.5 py-0.5 rounded font-semibold capitalize ${ZOHO_STATUS[i.status] || 'bg-paper-2 text-mute'}`}>{i.status}</span>
                <span className="ml-auto num">{formatMoney(i.total, cur)}</span>
                {i.balance > 0 && <span className="num text-signal-700">{formatMoney(i.balance, cur)} due</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Ledger
          title="Payments received"
          empty="No payments yet."
          rows={data.payments.map((p) => ({ id: p.id, date: p.paidOn, label: p.method || (p.subscriptionId ? 'Subscription' : 'Payment'), sub: p.note, amount: p.amount }))}
          currency={cur}
          tone="text-emerald-700"
          onRemove={(row) => window.confirm('Remove this payment?') && run(() => billingService.removePayment(row.id))}
        />
        <Ledger
          title="Costs"
          empty="No costs yet. Add freelancer fees, stock footage, ad spend and so on."
          rows={data.costs.map((c) => ({ id: c.id, date: c.spentOn, label: c.description, sub: COST_CATEGORIES[c.category], amount: c.amount }))}
          currency={cur}
          tone="text-signal-700"
          onRemove={(row) => window.confirm(`Remove "${row.label}"?`) && run(() => billingService.removeCost(row.id))}
        />
      </div>
    </section>
  );
};

const Ledger = ({ title, empty, rows, currency, tone, onRemove }) => (
  <div>
    <h3 className="eyebrow mb-2">{title}</h3>
    {rows.length === 0 ? <p className="text-[12px] text-mute">{empty}</p> : (
      <ul className="divide-y divide-line border border-line rounded-xl max-h-72 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id} className="group px-3 py-2 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] text-ink truncate">{r.label}</div>
              <div className="text-[11px] text-mute truncate">{nice(r.date)}{r.sub ? ` · ${r.sub}` : ''}</div>
            </div>
            <span className={`num text-[12.5px] font-semibold ${tone}`}>{formatMoney(r.amount, currency)}</span>
            <button onClick={() => onRemove(r)} aria-label={`Remove ${r.label}`} className="p-1 rounded text-red-600 hover:bg-red-50 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </li>
        ))}
      </ul>
    )}
  </div>
);

const BillingForm = ({ kind, sub, currency, onCancel, onSubmit }) => {
  const [v, setV] = useState(() => sub ? {
    planName: sub.planName, amount: String(sub.amount), billingCycle: sub.billingCycle, startDate: sub.startDate,
    nextBillingDate: sub.nextBillingDate || '', status: sub.status
  } : kind === 'subscription'
    ? { planName: '', amount: '', billingCycle: 'monthly', startDate: today() }
    : kind === 'payment'
      ? { amount: '', paidOn: today(), method: '', note: '' }
      : { description: '', amount: '', category: 'freelancer', spentOn: today() });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const field = (id, label, input) => (
    <div>
      <label htmlFor={id} className="eyebrow block mb-1">{label}</label>
      {input}
    </div>
  );
  const symbol = currency === 'INR' ? '₹' : currency;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-ink/20 bg-paper-2/40 p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-ink">
          {sub ? 'Edit subscription' : kind === 'subscription' ? 'New subscription' : kind === 'payment' ? 'Record a payment' : 'Add a cost'}
        </h3>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {kind === 'subscription' && <>
          {field('b-plan', 'Plan', <input id="b-plan" required value={v.planName} onChange={set('planName')} placeholder="e.g. 12 reels a month" className={inputClass} />)}
          {field('b-amount', `Amount (${symbol})`, <input id="b-amount" required inputMode="decimal" value={v.amount} onChange={set('amount')} className={`${inputClass} num`} />)}
          {field('b-cycle', 'Billed', (
            <select id="b-cycle" value={v.billingCycle} onChange={set('billingCycle')} className={inputClass}>
              {Object.entries(CYCLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          ))}
          {field('b-start', 'Starts', <input id="b-start" type="date" required value={v.startDate} onChange={set('startDate')} className={inputClass} />)}
          {sub && field('b-next', 'Next bill', <input id="b-next" type="date" value={v.nextBillingDate} onChange={set('nextBillingDate')} className={inputClass} />)}
          {sub && field('b-status', 'Status', (
            <select id="b-status" value={v.status} onChange={set('status')} className={inputClass}>
              <option value="active">Active</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option>
            </select>
          ))}
        </>}
        {kind === 'payment' && <>
          {field('b-amount', `Amount (${symbol})`, <input id="b-amount" required inputMode="decimal" value={v.amount} onChange={set('amount')} className={`${inputClass} num`} />)}
          {field('b-paid', 'Received on', <input id="b-paid" type="date" required value={v.paidOn} onChange={set('paidOn')} className={inputClass} />)}
          {field('b-method', 'How (optional)', <input id="b-method" value={v.method} onChange={set('method')} placeholder="UPI, bank transfer…" className={inputClass} />)}
          {field('b-note', 'Note (optional)', <input id="b-note" value={v.note} onChange={set('note')} className={inputClass} />)}
        </>}
        {kind === 'cost' && <>
          {field('b-desc', 'What for', <input id="b-desc" required value={v.description} onChange={set('description')} placeholder="e.g. Drone operator, 1 day" className={inputClass} />)}
          {field('b-amount', `Amount (${symbol})`, <input id="b-amount" required inputMode="decimal" value={v.amount} onChange={set('amount')} className={`${inputClass} num`} />)}
          {field('b-cat', 'Category', (
            <select id="b-cat" value={v.category} onChange={set('category')} className={inputClass}>
              {Object.entries(COST_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          ))}
          {field('b-spent', 'Date', <input id="b-spent" type="date" required value={v.spentOn} onChange={set('spentOn')} className={inputClass} />)}
        </>}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-line">Cancel</button>
        <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
};

export default ClientBilling;
