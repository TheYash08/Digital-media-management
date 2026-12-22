import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import { billingService, formatMoney, monthKey, shiftMonth, monthLabel } from '../../services/peopleService';
import { CYCLES } from '../../components/clients/ClientBilling';

// Owner only: the month across every client. Money in (payments received),
// client costs, payroll, and what's left; plus bills coming due.

export const FinancePage = () => {
  const [month, setMonth] = useState(monthKey());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await billingService.overview(month));
    } catch (err) {
      setError(err.message || 'Could not load the overview.');
    }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  const cur = data?.currency || 'INR';
  const t = data?.totals;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Finance"
        title="Money"
        note="Subscriptions, payments and costs come from each client's page; salaries from Payroll. Only you can see this."
      />

      <div className="flex items-center gap-1">
        <button onClick={() => setMonth(shiftMonth(month, -1))} className="p-1.5 rounded-md hover:bg-paper-2" aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
        <h2 className="font-display text-[18px] font-semibold text-ink min-w-[150px] text-center">{monthLabel(month)}</h2>
        <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= monthKey()} className="p-1.5 rounded-md hover:bg-paper-2 disabled:opacity-30" aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>}
      {!data && !error && <div className="eyebrow p-6 text-center">Loading</div>}

      {data && (
        <>
          <div className="panel overflow-hidden grid grid-cols-2 lg:grid-cols-5">
            {[
              ['Monthly recurring', t.mrr, 'From active subscriptions'],
              ['Received', t.received, 'Payments this month'],
              ['Client costs', t.clientCosts, 'Spent on clients'],
              ['Payroll', t.payroll, t.payroll ? `${formatMoney(t.payrollPaid, cur)} paid so far` : 'Not made yet'],
              ['Left over', t.profit, 'Received − costs − payroll']
            ].map(([label, value, hint]) => (
              <div key={label} className="px-4 py-3 border-line border-b lg:border-b-0 lg:border-r lg:last:border-r-0 odd:border-r">
                <div className="eyebrow">{label}</div>
                <div className={`font-display text-[22px] leading-none mt-2 font-semibold num ${label === 'Left over' && value < 0 ? 'text-signal-600' : 'text-ink'}`}>{formatMoney(value, cur)}</div>
                <div className="text-[11px] text-mute mt-1">{hint}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <section className="xl:col-span-2 panel overflow-x-auto">
              <h2 className="font-display text-[16px] font-semibold text-ink px-4 pt-4 pb-2">By client</h2>
              <table className="w-full text-[12.5px]">
                <thead className="bg-paper-2/70 text-left">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Client</th>
                    <th className="px-3 py-2 font-semibold text-right">Monthly value</th>
                    <th className="px-3 py-2 font-semibold text-right">Received</th>
                    <th className="px-3 py-2 font-semibold text-right">Costs</th>
                    <th className="px-4 py-2 font-semibold text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.clients.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2"><Link to={`/clients/${c.id}`} className="font-medium text-ink hover:underline">{c.name}</Link></td>
                      <td className="px-3 text-right num">{c.mrr ? formatMoney(c.mrr, cur) : '—'}</td>
                      <td className="px-3 text-right num text-emerald-700">{c.received ? formatMoney(c.received, cur) : '—'}</td>
                      <td className="px-3 text-right num text-signal-700">{c.costs ? formatMoney(c.costs, cur) : '—'}</td>
                      <td className={`px-4 text-right num font-semibold ${c.profit < 0 ? 'text-signal-600' : 'text-ink'}`}>{formatMoney(c.profit, cur)}</td>
                    </tr>
                  ))}
                  {data.clients.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-6 text-center text-mute">No clients yet.</td></tr>
                  )}
                </tbody>
              </table>
            </section>

            <section className="panel p-4">
              <h2 className="font-display text-[16px] font-semibold text-ink">Bills coming due</h2>
              <p className="text-[11.5px] text-mute mb-3">Active subscriptions due in the next two weeks, or overdue.</p>
              {data.upcoming.length === 0 ? <p className="text-[12px] text-mute">Nothing due.</p> : (
                <ul className="space-y-2">
                  {data.upcoming.map((s) => (
                    <li key={s.id}>
                      <Link to={`/clients/${s.clientId}`} className="block p-2.5 rounded-lg border border-line hover:border-ink/40">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-medium text-ink truncate">{s.clientName}</span>
                          <span className="num text-[12.5px] font-semibold">{formatMoney(s.amount, cur)}</span>
                        </div>
                        <div className="text-[11px] text-mute">
                          {s.planName} · {CYCLES[s.billingCycle]} ·{' '}
                          <span className={s.overdue ? 'text-signal-600 font-semibold' : ''}>
                            {s.overdue ? 'overdue since' : 'due'} {format(new Date(`${s.nextBillingDate}T00:00:00`), 'd MMM')}
                          </span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};

export default FinancePage;
