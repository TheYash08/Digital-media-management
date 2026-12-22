import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts';
import { billingService, formatMoney, monthLabel } from '../../services/peopleService';

// Monthly profit and loss for the 6 months up to the chosen month:
// received − client costs − payroll − agency expenses = profit.

const short = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' });

export const ProfitAndLoss = ({ month }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    billingService.pnl(month, 6).then(setData).catch((err) => setError(err.message || 'Could not load the profit and loss.'));
  }, [month]);

  if (error) return <section className="panel p-4 text-xs text-red-700">{error}</section>;
  if (!data) return <section className="panel p-4"><div className="eyebrow">Loading profit and loss</div></section>;

  const cur = data.currency;
  const rows = data.months;
  const latest = rows[rows.length - 1];
  const money = (n) => formatMoney(n, cur);
  const lines = [
    ['Received from clients', 'received', 'text-emerald-700', ''],
    ['Client costs', 'clientCosts', 'text-signal-700', '−'],
    ['Payroll', 'payroll', 'text-signal-700', '−'],
    ['Agency expenses', 'agencyExpenses', 'text-signal-700', '−']
  ];

  return (
    <section className="panel overflow-hidden">
      <div className="px-4 pt-4">
        <h2 className="font-display text-[16px] font-semibold text-ink">Profit and loss</h2>
        <p className="text-[12px] text-mute">Money received, minus client costs, payroll and agency expenses. The last 6 months to {monthLabel(month)}.</p>
      </div>

      <div className="h-56 px-2 pt-3" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows.map((r) => ({ ...r, label: short(r.month) }))} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#EEE9DE" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
            <YAxis tickLine={false} axisLine={false} fontSize={11} width={64}
              tickFormatter={(v) => (Math.abs(v) >= 100000 ? `${(v / 100000).toFixed(1)}L` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
            <Tooltip formatter={(v, name) => [money(v), { received: 'Received', profit: 'Profit' }[name] || name]} labelFormatter={(l) => l} />
            <ReferenceLine y={0} stroke="#A29A89" />
            <Bar dataKey="received" fill="#CFE7D8" radius={[3, 3, 0, 0]} />
            <Bar dataKey="profit" fill="#17140F" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="px-4 text-[11px] text-mute"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#CFE7D8] align-middle" /> Received <span className="inline-block w-2.5 h-2.5 rounded-sm bg-ink align-middle ml-3" /> Profit</p>

      <div className="overflow-x-auto mt-3">
        <table className="w-full text-[12.5px]">
          <caption className="sr-only">Profit and loss by month</caption>
          <thead className="bg-paper-2/70">
            <tr>
              <th scope="col" className="px-4 py-2 text-left font-semibold">&nbsp;</th>
              {rows.map((r) => <th key={r.month} scope="col" className={`px-3 py-2 text-right font-semibold ${r.month === latest.month ? 'text-ink' : 'text-mute'}`}>{short(r.month)}</th>)}
              <th scope="col" className="px-4 py-2 text-right font-semibold">6 months</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map(([label, key, tone, sign]) => (
              <tr key={key}>
                <th scope="row" className="px-4 py-2 text-left font-normal text-ink whitespace-nowrap">{label}</th>
                {rows.map((r) => <td key={r.month} className={`px-3 text-right num whitespace-nowrap ${r[key] ? tone : 'text-faint'}`}>{r[key] ? `${sign}${money(r[key])}` : '—'}</td>)}
                <td className={`px-4 text-right num whitespace-nowrap ${data.total[key] ? tone : 'text-faint'}`}>{data.total[key] ? `${sign}${money(data.total[key])}` : '—'}</td>
              </tr>
            ))}
            <tr className="bg-paper-2/40">
              <th scope="row" className="px-4 py-2 text-left font-semibold text-ink">Profit</th>
              {rows.map((r) => <td key={r.month} className={`px-3 text-right num whitespace-nowrap font-semibold ${r.profit < 0 ? 'text-signal-600' : 'text-ink'}`}>{money(r.profit)}</td>)}
              <td className={`px-4 text-right num whitespace-nowrap font-semibold ${data.total.profit < 0 ? 'text-signal-600' : 'text-ink'}`}>{money(data.total.profit)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default ProfitAndLoss;
