import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotifications } from '../../context/NotificationContext';
import ProfitAndLoss from './ProfitAndLoss';
import ExpensesPanel from './ExpensesPanel';
import { Card, MonthNav, Problem, Waiting } from '../../components/common/kit';
import { ClientMark } from '../../components/clients/clientUtils';
import { billingService, formatMoney, monthKey } from '../../services/peopleService';
import { CYCLES } from '../../components/clients/ClientBilling';
import { formatMinutes } from '../../services/timeService';

// Owner only: the month across every client. Money in (payments received),
// client costs, payroll, and what's left; plus bills coming due.

export const FinancePage = () => {
  const { showToast } = useNotifications();
  const [params] = useSearchParams();
  const expenses = params.get('tab') === 'expenses';
  const [month, setMonth] = useState(monthKey());
  return (
    <div className="space-y-6 max-w-[1280px]">
      {expenses ? <ExpensesPanel month={month} onMonth={setMonth} toast={showToast} /> : <Overview month={month} onMonth={setMonth} />}
    </div>
  );
};

const Overview = ({ month, onMonth }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setData({ ...(await billingService.overview(month)), forMonth: month });
    } catch (err) {
      setError(err.message || 'The overview did not load.');
    }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  const shown = data?.forMonth === month ? data : null;
  const money = (n) => formatMoney(n, shown?.currency || 'INR');
  const t = shown?.totals;
  const out = t && [
    ['Client costs', t.clientCosts, 'bg-purple-bright', null],
    ['Payroll', t.payroll, 'bg-purple', t.payroll ? `${money(t.payrollPaid)} paid so far` : 'Not made yet'],
    ['Agency expenses', t.agencyExpenses, 'bg-[#4C3A86]', null]
  ];
  const scale = t && Math.max(t.received, out.reduce((n, r) => n + r[1], 0), 1);

  return (
    <>
      <MonthNav month={month} onChange={onMonth} />
      {error && <Problem message={error} onRetry={load} />}
      {!shown && !error && <Waiting />}
      {shown && (
        <>
          <div className="grid lg:grid-cols-[1.7fr_1fr] gap-4 sm:gap-6">
            <Card>
              <h2 className="text-body font-normal tracking-normal text-mute">{t.profit < 0 ? 'Loss this month' : 'Profit this month'}</h2>
              <p className={cn('num mt-1 text-[44px] sm:text-[56px] leading-none font-semibold tracking-[-0.04em]', t.profit < 0 && 'text-bad')}>{money(t.profit)}</p>
              {/* Money in above money out, on one scale. */}
              <div className="mt-7 space-y-2" aria-hidden="true">
                <div className="h-3 rounded-full bg-ink-3"><div className="h-full rounded-full bg-ink/90" style={{ width: `${(t.received / scale) * 100}%` }} /></div>
                <div className="h-3 rounded-full bg-ink-3 flex gap-0.5 overflow-hidden">{out.map(([l, v, c]) => v > 0 && <div key={l} className={c} style={{ width: `${(v / scale) * 100}%` }} />)}</div>
              </div>
              <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-4">
                {[['Received', t.received, 'bg-ink/90', null], ...out].map(([l, v, c, hint]) => (
                  <div key={l}>
                    <dt className="flex items-center gap-2 text-body text-mute"><span className={cn('w-2.5 h-2.5 rounded-[3px] shrink-0', c)} aria-hidden="true" />{l}</dt>
                    <dd className="num mt-1 text-section font-semibold">{money(v)}</dd>
                    {hint && <dd className="num text-small text-mute">{hint}</dd>}
                  </div>
                ))}
              </dl>
            </Card>
            <Card title="Due soon">
              {!shown.upcoming.length ? <p className="text-body text-mute">No bills due in the next two weeks.</p> : (
                <ul className="-mx-2 -mt-1">
                  {shown.upcoming.map((s) => (
                    <li key={s.id}>
                      <Link to={`/clients/${s.clientId}`} className="flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-mist transition-colors">
                        <span className="min-w-0 flex-1">
                          <span className="block text-read font-semibold truncate">{s.clientName}</span>
                          <span className={cn('text-body flex items-center gap-1.5', s.overdue ? 'text-bad font-semibold' : 'text-mute')}>
                            {s.overdue && <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />}{s.overdue ? 'Overdue since' : 'Due'} {format(new Date(`${s.nextBillingDate}T00:00:00`), 'd MMM')}
                          </span>
                        </span>
                        <span className="num text-right"><span className="block text-read font-semibold">{money(s.amount)}</span><span className="block text-small text-mute">{CYCLES[s.billingCycle]}</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 pt-4 border-t border-line text-body text-mute flex justify-between gap-3">Subscriptions a month <span className="num text-ink font-semibold">{money(t.mrr)}</span></p>
            </Card>
          </div>

          <Card title="By client" note="Left over is what remains after costs and the team’s time on their work.">
            {!shown.clients.length ? <p className="text-body text-mute">No clients yet.</p> : (
              <>
                <table className="hidden md:table w-full text-body">
                  <thead><tr className="text-small text-mute">{['Client', 'Per month', 'Received', 'Costs', 'Team time', 'Left over'].map((h, i) => <th key={h} scope="col" className={cn('font-normal pb-2.5', i ? 'text-right pl-4' : 'text-left')}>{h}</th>)}</tr></thead>
                  <tbody>
                    {shown.clients.map((c) => (
                      <tr key={c.id} className="group">
                        <th scope="row" className="border-t border-line py-2.5 text-left font-semibold"><Link to={`/clients/${c.id}`} className="flex items-center gap-3 text-read group-hover:text-purple-deep"><ClientMark client={c} size={32} />{c.name}</Link></th>
                        <Amount v={c.mrr} f={money} /><Amount v={c.received} f={money} /><Amount v={c.costs} f={money} />
                        <td className="num border-t border-line text-right pl-4">{c.teamCost ? money(c.teamCost) : <span className="text-mute">None</span>}{c.teamMinutes ? <span className="block text-small text-mute">{formatMinutes(c.teamMinutes)}</span> : null}</td>
                        <td className={cn('num border-t border-line text-right pl-4 text-read font-semibold', c.trueProfit < 0 && 'text-bad')}>{money(c.trueProfit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="md:hidden divide-y divide-line -my-3">
                  {shown.clients.map((c) => (
                    <li key={c.id}><Link to={`/clients/${c.id}`} className="py-3 flex items-center gap-3">
                      <ClientMark client={c} size={36} />
                      <span className="min-w-0 flex-1"><span className="block text-read font-semibold truncate">{c.name}</span><span className="num block text-small text-mute">{money(c.received)} received, {money(c.costs + c.teamCost)} spent</span></span>
                      <span className={cn('num text-read font-semibold', c.trueProfit < 0 && 'text-bad')}>{money(c.trueProfit)}</span>
                    </Link></li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          <ProfitAndLoss month={month} />
        </>
      )}
    </>
  );
};

const Amount = ({ v, f }) => <td className="num border-t border-line text-right pl-4">{v ? f(v) : <span className="text-mute">None</span>}</td>;

export default FinancePage;
