import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Check, Pencil, Plus, Receipt, Repeat, Send, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { billingService, formatMoney } from '../../services/peopleService';
import api from '../../services/api';
import { Dialog, confirmDialog } from '../ui/dialog';
import { DropMenu } from '../ui/menu';
import { Card, Field, Problem, Tag, Waiting } from '../common/kit';

// A client's money, on the client page (owner only): subscriptions (what they
// pay you), payments received, and costs (what you spend on them).

export const CYCLES = { monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly', one_time: 'One time' };
const EVERY = { monthly: 'a month', quarterly: 'a quarter', yearly: 'a year', one_time: 'once' };
export const COST_CATEGORIES = {
  freelancer: 'Freelancer', stock: 'Stock footage or music', ads: 'Ad spend', software: 'Software',
  travel: 'Travel', equipment: 'Equipment', other: 'Other'
};
const SUB_TAG = { active: ['ok', 'Active'], paused: ['warn', 'Paused'], cancelled: ['plain', 'Cancelled'] };
const ZOHO_TAG = { paid: ['ok', 'Paid'], sent: ['purple', 'Sent'], overdue: ['bad', 'Overdue'], partially_paid: ['warn', 'Part paid'], draft: ['plain', 'Draft'], void: ['plain', 'Void'] };

const today = () => format(new Date(), 'yyyy-MM-dd');
const nice = (d) => (d ? format(new Date(`${d}T00:00:00`), 'd MMM yyyy') : '');

export const ClientBilling = ({ clientId, toast }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // 'subscription' | 'cost' | 'payment' | { edit: sub }

  const load = useCallback(async () => {
    try { setData(await billingService.client(clientId)); setError(''); } catch (err) { setError(err.message || 'Billing did not load.'); }
  }, [clientId]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => {
    try {
      const res = await fn();
      toast(res.message, 'success');
      await load();
      return true;
    } catch (err) { toast(err.message, 'error'); return false; }
  };

  if (error && !data) return <Problem message={error} onRetry={load} />;
  if (!data) return <Waiting rows={2} />;

  const money = (n) => formatMoney(n, data.currency);
  const s = data.summary;
  const todayStr = today();
  const spent = s.costsThisMonth + s.teamCostThisMonth;
  const ask = async (title, body, fn) => { if (await confirmDialog({ title, body, action: 'Remove', danger: true })) run(fn); };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-body font-normal tracking-normal text-mute">{s.trueProfitThisMonth < 0 ? 'Loss' : 'Profit'} from this client in {format(new Date(), 'MMMM')}</h2>
            <p className={cn('num mt-1 text-[40px] leading-[46px] font-semibold tracking-[-0.035em] whitespace-nowrap', s.trueProfitThisMonth < 0 && 'text-bad')}>{money(s.trueProfitThisMonth)}</p>
            <p className="mt-1 text-body text-mute">Before salaries. Only you can see this.</p>
          </div>
          <DropMenu label="Add" width="w-52" trigger={<button type="button" className="btn-ink"><Plus className="w-4 h-4" /> Add</button>} items={[
            { label: 'Payment', hint: 'Money they paid you', icon: Check, onClick: () => setForm('payment') },
            { label: 'Subscription', hint: 'What they pay regularly', icon: Repeat, onClick: () => setForm('subscription') },
            { label: 'Cost', hint: 'What you spent on them', icon: Receipt, onClick: () => setForm('cost') }
          ]} />
        </div>
        <dl className="mt-6 grid sm:grid-cols-3 gap-x-8 gap-y-4 border-t border-line pt-5">
          {[
            ['They paid', s.receivedThisMonth, s.mrr > 0 ? `${money(s.mrr)} a month expected` : 'No subscription'],
            ['You spent', spent, s.teamCostThisMonth > 0 ? `${money(s.teamCostThisMonth)} of it to freelancers for finished tasks` : 'Costs and freelancers'],
            ['Profit since the start', s.profitAllTime, 'Payments less costs, before freelancers and salaries']
          ].map(([label, value, note]) => (
            <div key={label}><dt className="text-body text-mute">{label}</dt><dd className={cn('num mt-0.5 text-[20px] leading-7 font-semibold whitespace-nowrap', value < 0 && 'text-bad')}>{money(value)}</dd><dd className="text-small text-mute">{note}</dd></div>
          ))}
        </dl>
      </Card>

      <Card title="Subscriptions" action={data.subscriptions.length > 0 && <button type="button" onClick={() => setForm('subscription')} className="btn-line btn-sm"><Plus className="w-4 h-4" /> Add</button>}>
        {!data.subscriptions.length ? (
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-body text-mute">Add the plan this client pays for, and Velnox tells you when the next bill is due.</p><button type="button" onClick={() => setForm('subscription')} className="btn-line"><Plus className="w-4 h-4" /> Add subscription</button></div>
        ) : (
          <ul className="divide-y divide-line -my-3">
            {data.subscriptions.map((sub) => {
              const overdue = sub.status === 'active' && sub.nextBillingDate && sub.nextBillingDate < todayStr;
              const [tone, word] = SUB_TAG[sub.status] || SUB_TAG.active;
              const inZoho = data.zoho?.connected && data.zoho.pushedSubscriptions.includes(sub.id);
              const canZoho = data.zoho?.connected && !inZoho && sub.status === 'active' && sub.billingCycle !== 'one_time';
              return (
                <li key={sub.id} className="py-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="flex flex-wrap items-center gap-2 text-read font-semibold">{sub.planName}{sub.status !== 'active' && <Tag tone={tone}>{word}</Tag>}{inZoho && <Tag tone="purple">In Zoho</Tag>}</p>
                    <p className="num text-body text-mute">{money(sub.amount)} {EVERY[sub.billingCycle]}{sub.status === 'active' && sub.nextBillingDate && <span className={overdue ? 'text-bad font-semibold' : ''}>, {overdue ? 'unpaid since' : 'next bill'} {nice(sub.nextBillingDate)}</span>}</p>
                  </div>
                  {sub.status === 'active' && sub.nextBillingDate && <button type="button" onClick={() => run(() => billingService.recordPayment(sub.id))} className="btn-line btn-sm"><Check className="w-4 h-4" /> Mark paid</button>}
                  <DropMenu label={`More for ${sub.planName}`} width="w-48" items={[
                    { label: 'Edit', icon: Pencil, onClick: () => setForm({ edit: sub }) },
                    canZoho && { label: 'Send to Zoho Books', icon: Send, onClick: () => run(() => api.post(`/integrations/zoho/subscriptions/${sub.id}/push`, {})) },
                    'line',
                    { label: 'Remove', icon: Trash2, danger: true, onClick: () => ask(`Remove ${sub.planName}?`, 'Velnox stops tracking its bills. Payments already recorded stay.', () => billingService.removeSubscription(sub.id)) }
                  ]} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {data.zoho?.invoices?.length > 0 && (
        <Card title="Invoices in Zoho Books">
          <ul className="divide-y divide-line -my-3">
            {data.zoho.invoices.map((i) => {
              const [tone, word] = ZOHO_TAG[i.status] || ['plain', i.status];
              return (
                <li key={i.id} className="py-3 flex items-center gap-3 text-body">
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{i.number}</span><span className="block text-mute">{nice(i.date)}{i.dueDate ? `, due ${nice(i.dueDate)}` : ''}</span></span>
                  <Tag tone={tone}>{word}</Tag>
                  <span className="num text-right"><span className="block font-semibold">{money(i.total)}</span>{i.balance > 0 && <span className="block text-bad">{money(i.balance)} due</span>}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <Ledger title="Payments" empty="Nothing received yet." onAdd={() => setForm('payment')} money={money}
          rows={data.payments.map((p) => ({ id: p.id, date: p.paidOn, label: p.method || (p.subscriptionId ? 'Subscription' : 'Payment'), sub: p.note, amount: p.amount }))}
          onRemove={(r) => ask('Remove this payment?', `${money(r.amount)} on ${nice(r.date)} is taken off this client’s income.`, () => billingService.removePayment(r.id))} />
        <Ledger title="Costs" empty="Freelancers, stock footage, ad spend and travel for this client go here." onAdd={() => setForm('cost')} money={money}
          rows={data.costs.map((c) => ({ id: c.id, date: c.spentOn, label: c.description, sub: COST_CATEGORIES[c.category], amount: c.amount }))}
          onRemove={(r) => ask(`Remove ${r.label}?`, `${money(r.amount)} on ${nice(r.date)} is taken off this client’s costs.`, () => billingService.removeCost(r.id))} />
      </div>

      {form && (
        <BillingDialog kind={typeof form === 'string' ? form : 'subscription'} sub={form.edit} currency={data.currency} onClose={() => setForm(null)}
          onSubmit={async (values) => {
            const ok = await run(() => {
              if (form.edit) return billingService.updateSubscription(form.edit.id, values);
              if (form === 'subscription') return billingService.addSubscription(clientId, values);
              if (form === 'payment') return billingService.addPayment(clientId, values);
              return billingService.addCost(clientId, values);
            });
            if (ok) setForm(null);
          }} />
      )}
    </div>
  );
};

const Ledger = ({ title, empty, rows, money, onAdd, onRemove }) => (
  <Card title={title} action={<button type="button" onClick={onAdd} className="btn-line btn-sm"><Plus className="w-4 h-4" /> Add</button>}>
    {!rows.length ? <p className="text-body text-mute">{empty}</p> : (
      <ul className="divide-y divide-line -my-2.5 max-h-96 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id} className="py-2.5 flex items-center gap-3">
            <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold first-letter:uppercase">{r.label}</span><span className="block truncate text-small text-mute">{nice(r.date)}{r.sub ? `, ${r.sub}` : ''}</span></span>
            <span className="num text-body font-semibold">{money(r.amount)}</span>
            <button type="button" onClick={() => onRemove(r)} aria-label={`Remove ${r.label}, ${money(r.amount)}`} className="btn-icon -mr-2"><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

const BillingDialog = ({ kind, sub, currency, onClose, onSubmit }) => {
  const [v, setV] = useState(() => (sub ? {
    planName: sub.planName, amount: String(sub.amount), billingCycle: sub.billingCycle, startDate: sub.startDate,
    nextBillingDate: sub.nextBillingDate || '', status: sub.status
  } : kind === 'subscription'
    ? { planName: '', amount: '', billingCycle: 'monthly', startDate: today() }
    : kind === 'payment'
      ? { amount: '', paidOn: today(), method: '', note: '' }
      : { description: '', amount: '', category: 'freelancer', spentOn: today() }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => { e.preventDefault(); setBusy(true); await onSubmit(v); setBusy(false); };
  const symbol = currency === 'INR' ? '₹' : currency;
  const amount = <Field id="b-amount" label={`Amount in ${symbol}`}><input id="b-amount" required inputMode="decimal" value={v.amount} onChange={set('amount')} className="field num" /></Field>;

  return (
    <Dialog title={sub ? 'Edit subscription' : kind === 'subscription' ? 'New subscription' : kind === 'payment' ? 'Record a payment' : 'Add a cost'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {kind === 'subscription' && (
          <>
            <Field id="b-plan" label="Plan"><input id="b-plan" data-autofocus required value={v.planName} onChange={set('planName')} placeholder="12 reels a month" className="field" /></Field>
            <div className="grid grid-cols-2 gap-4">
              {amount}
              <Field id="b-cycle" label="Billed"><select id="b-cycle" value={v.billingCycle} onChange={set('billingCycle')} className="field">{Object.entries(CYCLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field id="b-start" label="Starts"><input id="b-start" type="date" required value={v.startDate} onChange={set('startDate')} className="field" /></Field>
              {sub && <Field id="b-next" label="Next bill"><input id="b-next" type="date" value={v.nextBillingDate} onChange={set('nextBillingDate')} className="field" /></Field>}
              {sub && <Field id="b-status" label="Status"><select id="b-status" value={v.status} onChange={set('status')} className="field"><option value="active">Active</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option></select></Field>}
            </div>
          </>
        )}
        {kind === 'payment' && (
          <>
            <div className="grid grid-cols-2 gap-4">{amount}<Field id="b-paid" label="Received on"><input id="b-paid" type="date" required value={v.paidOn} onChange={set('paidOn')} className="field" /></Field></div>
            <Field id="b-method" label="How" optional><input id="b-method" value={v.method} onChange={set('method')} placeholder="UPI, bank transfer" className="field" /></Field>
            <Field id="b-note" label="Note" optional><input id="b-note" value={v.note} onChange={set('note')} className="field" /></Field>
          </>
        )}
        {kind === 'cost' && (
          <>
            <Field id="b-desc" label="What for"><input id="b-desc" data-autofocus required value={v.description} onChange={set('description')} placeholder="Drone operator, 1 day" className="field" /></Field>
            <div className="grid grid-cols-2 gap-4">{amount}<Field id="b-spent" label="Date"><input id="b-spent" type="date" required value={v.spentOn} onChange={set('spentOn')} className="field" /></Field></div>
            <Field id="b-cat" label="Kind"><select id="b-cat" value={v.category} onChange={set('category')} className="field">{Object.entries(COST_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          </>
        )}
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Dialog>
  );
};

export default ClientBilling;
