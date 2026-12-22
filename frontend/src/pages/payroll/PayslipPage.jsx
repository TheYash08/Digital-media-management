import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Printer, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { payrollService, formatMoney, monthLabel } from '../../services/peopleService';
import { TASK_TYPES } from './PayrollPage';

// A printable payslip. "Print or save as PDF" uses the browser's print dialog,
// where "Save as PDF" makes the file. Members open their own paid payslips;
// the owner opens any.

export const PayslipPage = () => {
  const { id } = useParams();
  const { isOwner } = useAuth();
  const [slip, setSlip] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    payrollService.payslip(id).then((r) => setSlip(r.payslip)).catch((err) => setError(err.message || 'Payslip not found.'));
  }, [id]);

  useEffect(() => {
    if (slip) document.title = `Payslip ${slip.member.name} ${slip.month}`;
    return () => { document.title = 'Velnox'; };
  }, [slip]);

  const back = isOwner ? '/payroll' : '/profile';
  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-body text-ink">{error}</p>
        <Link to={back} className="btn-line">Go back</Link>
      </div>
    );
  }
  if (!slip) return <div className="min-h-screen flex items-center justify-center text-body text-mute">Loading payslip</div>;

  const c = slip.currency;
  const m = (n) => formatMoney(n, c);
  const freelance = slip.payType === 'freelance';
  const earnings = [
    ...(freelance ? [] : [['Monthly salary', slip.baseAmount]]),
    ...(freelance ? slip.piecesDetail.map((p) => [`${p.title} (${TASK_TYPES[p.type] || p.type}${p.doneOn ? `, ${format(new Date(`${p.doneOn}T00:00:00`), 'd MMM')}` : ''})`, p.rate]) : []),
    ...(slip.bonus ? [['Bonus', slip.bonus]] : []),
    ...slip.adjustments.filter((a) => a.kind === 'reimbursement').map((a) => [`Reimbursement: ${a.description}`, a.amount])
  ];
  const deductions = [
    ...(slip.deduction ? [[`Absent days (${slip.absentDays} of ${slip.workingDays} working days)`, slip.deduction]] : []),
    ...slip.adjustments.filter((a) => a.kind === 'advance').map((a) => [`Advance: ${a.description}`, a.amount])
  ];
  const sum = (rows) => rows.reduce((n, r) => n + r[1], 0);

  return (
    <div className="min-h-screen bg-mist print:bg-white py-6 px-3 print:p-0">
      <div className="max-w-2xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <Link to={back} className="btn-quiet !px-3 -ml-3"><ArrowLeft className="w-4 h-4" /> Back</Link>
        <button onClick={() => window.print()} className="btn-ink"><Printer className="w-4 h-4" /> Print or save as PDF</button>
      </div>

      <article className="max-w-2xl mx-auto bg-white border border-line print:border-0 rounded-2xl print:rounded-none p-6 sm:p-10 text-body text-ink">
        <header className="flex flex-wrap justify-between gap-4 pb-5 border-b border-line">
          <div>
            <h1 className="text-title font-semibold">{slip.agencyName}</h1>
            {slip.agencyAddress && <p className="text-mute text-small">{slip.agencyAddress}</p>}
          </div>
          <div className="sm:text-right">
            <div className="text-small text-mute">Payslip</div>
            <div className="font-semibold">{monthLabel(slip.month)}</div>
            <div className="text-small text-mute">{slip.status === 'paid' && slip.paidAt ? `Paid ${format(new Date(slip.paidAt), 'd MMM yyyy')}` : 'Not paid yet'}</div>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-4 py-5 border-b border-line">
          <div>
            <div className="text-small text-mute">Paid to</div>
            <div className="font-semibold">{slip.member.name}</div>
            {slip.member.title && <div className="text-small text-mute">{slip.member.title}</div>}
            {slip.member.email && <div className="text-small text-mute">{slip.member.email}</div>}
          </div>
          <div className="text-right">
            <div className="text-small text-mute">Pay</div>
            <div>{freelance ? `Freelance, ${slip.pieces} piece${slip.pieces === 1 ? '' : 's'}` : 'Monthly salary'}</div>
            {!freelance && <div className="text-small text-mute">{slip.workingDays} working days, {slip.absentDays} absent</div>}
          </div>
        </section>

        <Lines title="Earnings" rows={earnings} total={sum(earnings)} money={m} />
        {deductions.length > 0 && <Lines title="Deductions" rows={deductions} total={sum(deductions)} money={m} negative />}

        <div className="flex justify-between items-baseline pt-5 mt-2 border-t-2 border-ink">
          <span className="font-semibold text-read">Net pay</span>
          <span className="text-[32px] leading-9 tracking-[-0.03em] font-semibold num">{m(slip.netAmount)}</span>
        </div>
        {slip.note && <p className="mt-3 text-small text-mute">Note: {slip.note}</p>}
        <p className="mt-8 text-small text-mute">Made with Velnox. This payslip was generated from the agency's payroll records.</p>
      </article>
    </div>
  );
};

const Lines = ({ title, rows, total, money, negative = false }) => (
  <section className="py-4">
    <h2 className="text-section font-semibold mb-1">{title}</h2>
    <table className="w-full">
      <tbody>
        {rows.map(([label, amount], i) => (
          <tr key={i} className="border-b border-line">
            <td className="py-2.5 pr-4 break-words">{label}</td>
            <td className="py-2.5 text-right num whitespace-nowrap">{negative ? '−' : ''}{money(amount)}</td>
          </tr>
        ))}
        <tr>
          <td className="pt-2 font-semibold">Total {title.toLowerCase()}</td>
          <td className="pt-2 text-right num font-semibold whitespace-nowrap">{negative ? '−' : ''}{money(total)}</td>
        </tr>
      </tbody>
    </table>
  </section>
);

export default PayslipPage;
