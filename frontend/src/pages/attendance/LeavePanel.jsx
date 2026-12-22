import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Check, X, AlertCircle, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Avatar from '../../components/common/Avatar';
import { leaveService } from '../../services/peopleService';

// Ask for leave, see your balance and requests. The owner and Project
// Leaders also approve or reject the team's requests and see everyone's balance.

export const LEAVE_TYPES = { casual: 'Casual', sick: 'Sick', paid: 'Paid', unpaid: 'Unpaid' };
const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-800', approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-700', cancelled: 'bg-paper-2 text-mute'
};
const nice = (d) => format(new Date(`${d}T00:00:00`), 'd MMM yyyy');
const range = (r) => (r.startDate === r.endDate ? nice(r.startDate) : `${nice(r.startDate)} – ${nice(r.endDate)}`);
const inputClass = 'w-full text-[13px] px-2.5 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

export const LeavePanel = ({ toast }) => {
  const { user, isOwner, isManager } = useAuth();
  const lead = isOwner || isManager;
  const year = new Date().getFullYear();
  const [requests, setRequests] = useState(null);
  const [balances, setBalances] = useState(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, b] = await Promise.all([leaveService.requests(), leaveService.balances(year)]);
      setRequests(r.requests || []);
      setBalances(b);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load leave.');
    }
  }, [year]);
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

  const mine = (requests || []).filter((r) => r.userId === user?.id);
  const toDecide = lead ? (requests || []).filter((r) => r.status === 'pending' && r.userId !== user?.id) : [];
  const myBalance = balances?.members?.find((m) => m.id === user?.id)?.balance;

  if (error) return <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex gap-2"><AlertCircle className="w-3.5 h-3.5" />{error}</div>;
  if (!requests) return <div className="eyebrow p-6 text-center">Loading leave</div>;

  return (
    <div className="space-y-5">
      {/* My balance */}
      <section className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-ink">Your leave in {year}</h2>
            <p className="text-[12px] text-mute">Days left of each yearly allowance. Unpaid leave has no limit but is taken off pay.</p>
          </div>
          {!asking && <button onClick={() => setAsking(true)} className="btn-ink"><Plus className="w-3.5 h-3.5" /> Ask for leave</button>}
        </div>
        {myBalance && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-px bg-line rounded-xl overflow-hidden border border-line">
            {['casual', 'sick', 'paid', 'unpaid'].map((t) => (
              <div key={t} className="bg-card px-3 py-2.5">
                <div className="eyebrow">{LEAVE_TYPES[t]}</div>
                <div className="font-display text-[20px] leading-none mt-1.5 font-semibold num text-ink">
                  {t === 'unpaid' ? myBalance.unpaid.used : myBalance[t].left}
                </div>
                <div className="text-[11px] text-mute mt-0.5 num">
                  {t === 'unpaid' ? 'days taken' : `left of ${myBalance[t].allowance} · ${myBalance[t].used} used`}
                </div>
              </div>
            ))}
          </div>
        )}
        {asking && <AskForm onCancel={() => setAsking(false)} onSubmit={async (data) => { if (await run(() => leaveService.ask(data))) setAsking(false); }} />}
      </section>

      {/* To decide (leads) */}
      {lead && (
        <section className="panel p-4">
          <h2 className="font-display text-[16px] font-semibold text-ink">Waiting for you</h2>
          {toDecide.length === 0 ? <p className="text-[12px] text-mute mt-1">No leave requests waiting.</p> : (
            <ul className="mt-3 divide-y divide-line border border-line rounded-xl">
              {toDecide.map((r) => <DecideRow key={r.id} r={r} run={run} />)}
            </ul>
          )}
        </section>
      )}

      {/* My requests */}
      <section className="panel p-4">
        <h2 className="font-display text-[16px] font-semibold text-ink">Your requests</h2>
        {mine.length === 0 ? <p className="text-[12px] text-mute mt-1">You haven't asked for leave yet.</p> : (
          <ul className="mt-3 divide-y divide-line border border-line rounded-xl">
            {mine.map((r) => (
              <li key={r.id} className="px-3 py-2.5 flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-medium text-ink">{LEAVE_TYPES[r.leaveType]} leave · {r.days} day{r.days === 1 ? '' : 's'}</span>
                    <span className={`text-[10.5px] px-1.5 py-0.5 rounded font-semibold capitalize ${STATUS_STYLE[r.status]}`}>{r.status}</span>
                  </div>
                  <div className="text-[11.5px] text-mute">{range(r)}{r.reason ? ` · ${r.reason}` : ''}</div>
                  {r.decisionNote && <div className="text-[11.5px] text-ink/80">“{r.decisionNote}” — {r.decidedByName}</div>}
                </div>
                {(r.status === 'pending' || (r.status === 'approved' && lead)) && (
                  <button onClick={() => window.confirm('Cancel this leave?') && run(() => leaveService.cancel(r.id))} className="text-[12px] text-mute hover:text-signal-600">Cancel</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Team balances and history (leads) */}
      {lead && balances && (
        <section className="panel overflow-x-auto">
          <h2 className="font-display text-[16px] font-semibold text-ink px-4 pt-4 pb-2">Team leave in {year}</h2>
          <table className="w-full text-[12.5px]">
            <thead className="bg-paper-2/70 text-left">
              <tr>
                <th className="px-4 py-2 font-semibold">Member</th>
                {['casual', 'sick', 'paid'].map((t) => <th key={t} className="px-3 py-2 font-semibold text-right">{LEAVE_TYPES[t]} left</th>)}
                <th className="px-4 py-2 font-semibold text-right">Unpaid taken</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {balances.members.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2"><div className="flex items-center gap-2"><Avatar name={m.name} src={m.avatarUrl} size={24} /><span className="font-medium text-ink">{m.name}</span></div></td>
                  {['casual', 'sick', 'paid'].map((t) => (
                    <td key={t} className={`px-3 text-right num ${m.balance[t].left <= 0 ? 'text-signal-600' : ''}`}>{m.balance[t].left} / {m.balance[t].allowance}</td>
                  ))}
                  <td className="px-4 text-right num">{m.balance.unpaid.used}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <TeamHistory requests={(requests || []).filter((r) => r.status !== 'pending' && r.userId !== user?.id)} run={run} />
        </section>
      )}
    </div>
  );
};

const TeamHistory = ({ requests, run }) => {
  if (!requests.length) return null;
  return (
    <div className="px-4 py-3 border-t border-line">
      <h3 className="eyebrow mb-2">Decided</h3>
      <ul className="space-y-1.5 max-h-64 overflow-y-auto">
        {requests.slice(0, 50).map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="font-medium text-ink">{r.userName}</span>
            <span className="text-mute">{LEAVE_TYPES[r.leaveType]} · {range(r)} · {r.days}d</span>
            <span className={`text-[10.5px] px-1.5 py-0.5 rounded font-semibold capitalize ${STATUS_STYLE[r.status]}`}>{r.status}</span>
            {r.status === 'approved' && (
              <button onClick={() => window.confirm(`Cancel ${r.userName}'s approved leave? Those days are cleared from attendance.`) && run(() => leaveService.cancel(r.id))} className="text-mute hover:text-signal-600 ml-auto">Cancel</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

const DecideRow = ({ r, run }) => {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn) => { setBusy(true); await run(fn); setBusy(false); };
  return (
    <li className="px-3 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-semibold text-ink">{r.userName}</span>
        <span className="text-[12px] text-mute">{LEAVE_TYPES[r.leaveType]} leave · {r.days} day{r.days === 1 ? '' : 's'} · {range(r)}</span>
      </div>
      {r.reason && <p className="text-[12px] text-ink/80">“{r.reason}”</p>}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`note-${r.id}`} className="sr-only">Note for {r.userName}</label>
        <input id={`note-${r.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note (optional)" className={`${inputClass} flex-1 min-w-[160px]`} />
        <button disabled={busy} onClick={() => act(() => leaveService.reject(r.id, note))} className="btn-line"><X className="w-3.5 h-3.5" /> Reject</button>
        <button disabled={busy} onClick={() => act(() => leaveService.approve(r.id, note))} className="btn-ink"><Check className="w-3.5 h-3.5" /> Approve</button>
      </div>
    </li>
  );
};

const AskForm = ({ onCancel, onSubmit }) => {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [v, setV] = useState({ leaveType: 'casual', startDate: todayStr, endDate: todayStr, reason: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value, ...(k === 'startDate' && e.target.value > x.endDate ? { endDate: e.target.value } : {}) }));
  const submit = async (e) => { e.preventDefault(); setBusy(true); await onSubmit(v); setBusy(false); };
  return (
    <form onSubmit={submit} className="mt-4 rounded-xl border border-ink/20 bg-paper-2/40 p-4 space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="lv-type" className="eyebrow block mb-1">Type</label>
          <select id="lv-type" value={v.leaveType} onChange={set('leaveType')} className={inputClass}>
            {Object.entries(LEAVE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="lv-from" className="eyebrow block mb-1">From</label>
          <input id="lv-from" type="date" required value={v.startDate} onChange={set('startDate')} className={inputClass} />
        </div>
        <div>
          <label htmlFor="lv-to" className="eyebrow block mb-1">To</label>
          <input id="lv-to" type="date" required min={v.startDate} value={v.endDate} onChange={set('endDate')} className={inputClass} />
        </div>
      </div>
      <div>
        <label htmlFor="lv-reason" className="eyebrow block mb-1">Reason</label>
        <input id="lv-reason" value={v.reason} maxLength={500} onChange={set('reason')} placeholder="e.g. Family function" className={inputClass} />
      </div>
      <p className="text-[11px] text-mute">Weekly offs and holidays in between aren't counted.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-line">Cancel</button>
        <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Sending…' : 'Send request'}</button>
      </div>
    </form>
  );
};

export default LeavePanel;
