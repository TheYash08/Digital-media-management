import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { Card, Problem, Waiting } from '../../components/common/kit';
import { billingService, formatMoney } from '../../services/peopleService';

// Monthly profit and loss for the 6 months up to the chosen month:
// received − client costs − payroll − agency expenses = profit.

const short = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' });
const LINES = [['Received', 'received'], ['Client costs', 'clientCosts'], ['Payroll', 'payroll'], ['Agency expenses', 'agencyExpenses']];

export const ProfitAndLoss = ({ month }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    setData(null);
    setError('');
    billingService.pnl(month, 6).then((r) => on && setData(r)).catch((err) => on && setError(err.message || 'Profit and loss did not load.'));
    return () => { on = false; };
  }, [month]);

  if (error) return <Problem message={error} />;
  if (!data) return <Waiting rows={1} />;
  const rows = data.months;
  const money = (n) => formatMoney(n, data.currency);
  const spent = (r) => r.clientCosts + r.payroll + r.agencyExpenses;
  const top = Math.max(1, ...rows.map((r) => Math.max(r.received, spent(r))));
  const sign = (key, v) => (key !== 'received' && v ? '−' : '');

  return (
    <Card title="The last 6 months">
      <ul className="flex gap-2 sm:gap-6">
        {rows.map((r) => (
          <li key={r.month} title={`${short(r.month)}: ${money(r.received)} received, ${money(spent(r))} spent`} className="flex-1 min-w-0 text-center">
            <div className="h-36 flex items-end justify-center gap-1 border-b border-line" aria-hidden="true">
              <div className="w-1/3 max-w-9 rounded-t-md bg-ink/90" style={{ height: `${(r.received / top) * 100}%` }} />
              <div className="w-1/3 max-w-9 rounded-t-md bg-purple" style={{ height: `${(spent(r) / top) * 100}%` }} />
            </div>
            <p className={cn('mt-2 text-body', r.month === month ? 'font-semibold' : 'text-mute')}>{short(r.month)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex gap-5 text-body text-mute" aria-hidden="true">
        <span className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-[3px] bg-ink/90" />Received</span>
        <span className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-[3px] bg-purple" />Spent</span>
      </p>

      <table className="hidden lg:table w-full mt-6 text-body">
        <caption className="sr-only">Profit and loss by month</caption>
        <thead><tr className="text-small text-mute"><td />{rows.map((r) => <th key={r.month} scope="col" className="font-normal text-right pb-2 pl-3">{short(r.month)}</th>)}<th scope="col" className="font-normal text-right pb-2 pl-3">6 months</th></tr></thead>
        <tbody>
          {[...LINES, ['Profit', 'profit']].map(([label, key]) => {
            const last = key === 'profit';
            const cell = (v, k) => <td key={k} className={cn('num border-t border-line py-2.5 pl-3 text-right whitespace-nowrap', last && 'font-semibold text-read', last && v < 0 && 'text-bad', !v && !last && 'text-mute')}>{sign(last ? 'received' : key, v)}{money(v)}</td>;
            return <tr key={key}><th scope="row" className={cn('border-t border-line text-left whitespace-nowrap', last ? 'font-semibold text-read' : 'font-normal text-mute')}>{label}</th>{rows.map((r) => cell(r[key], r.month))}{cell(data.total[key], 'total')}</tr>;
          })}
        </tbody>
      </table>
      <ul className="lg:hidden mt-5 divide-y divide-line">
        {[...rows].reverse().map((r) => (
          <li key={r.month} className="py-3 flex justify-between gap-3">
            <span><span className="block text-read font-semibold">{short(r.month)}</span><span className="num block text-small text-mute">{money(r.received)} received, {money(spent(r))} spent</span></span>
            <span className={cn('num text-read font-semibold whitespace-nowrap', r.profit < 0 && 'text-bad')}>{money(r.profit)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
};

export default ProfitAndLoss;
