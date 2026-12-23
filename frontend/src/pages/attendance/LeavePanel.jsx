import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Check, Clock, Plus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Avatar from '../../components/common/Avatar';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { DropMenu } from '../../components/ui/menu';
import { Card, Field, Problem, Tag, Waiting } from '../../components/common/kit';
import { leaveService } from '../../services/peopleService';

// Ask for leave, see your balance and requests. The owner and Project
// Leaders also approve or reject the team's requests and see everyone's balance.

export const LEAVE_TYPES = { casual: 'Casual', sick: 'Sick', paid: 'Paid', unpaid: 'Unpaid' };
const STATE = { pending: ['warn', Clock, 'Waiting'], approved: ['ok', Check, 'Approved'], rejected: ['bad', X, 'Rejected'], cancelled: ['plain', undefined, 'Cancelled'] };
const nice = (d) => format(new Date(`${d}T00:00:00`), 'd MMM yyyy');
const range = (r) => (r.startDate === r.endDate ? nice(r.startDate) : `${nice(r.startDate)} to ${nice(r.endDate)}`);
const daysOf = (n) => `${n} day${n === 1 ? '' : 's'}`;
const State = ({ status }) => { const [tone, icon, label] = STATE[status]; return <Tag tone={tone} icon={icon}>{label}</Tag>; };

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
      setError(err.message || 'Leave did not load.');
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
  const cancel = async (r, mine) => {
    const ok = await confirmDialog({
      title: mine ? 'Cancel this leave?' : `Cancel ${r.userName}’s leave?`,
      body: r.status === 'approved' ? `${range(r)} goes back to normal working days in attendance.` : `Your request for ${range(r)} is withdrawn.`,
      action: 'Cancel leave', cancel: 'Keep it', danger: true
    });
    if (ok) run(() => leaveService.cancel(r.id));
  };

  const mine = (requests || []).filter((r) => r.userId === user?.id);
  const toDecide = lead ? (requests || []).filter((r) => r.status === 'pending' && r.userId !== user?.id) : [];
  const decided = lead ? (requests || []).filter((r) => r.status !== 'pending' && r.userId !== user?.id).slice(0, 50) : [];
  const balance = balances?.members?.find((m) => m.id === user?.id)?.balance;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Leave</h1>
        <button type="button" onClick={() => setAsking(true)} disabled={!requests} className="btn-ink"><Plus className="w-4 h-4" /> Ask for leave</button>
      </div>
      {error && <Problem message={error} onRetry={load} />}
      {!requests && !error && <Waiting />}

      {toDecide.length > 0 && (
        <Card title={toDecide.length === 1 ? 'One request needs your answer' : `${toDecide.length} requests need your answer`} className="!border-purple/60">
          <ul className="divide-y divide-line -my-4">{toDecide.map((r) => <DecideRow key={r.id} r={r} run={run} />)}</ul>
        </Card>
      )}

      {balance && (
        <section aria-label={`Your leave in ${year}`} className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {['casual', 'sick', 'paid', 'unpaid'].map((t) => {
            const free = t === 'unpaid';
            const b = balance[t];
            const share = free || !b.allowance ? 0 : Math.max(0, Math.min(1, b.left / b.allowance));
            return (
              <div key={t} className="rounded-2xl bg-ink-2 border border-line p-4 sm:p-5">
                <p className="text-body font-semibold">{LEAVE_TYPES[t]}</p>
                <p className="mt-3 text-body text-mute"><span className="num text-[34px] leading-9 font-semibold text-ink tracking-[-0.03em]">{free ? b.used : b.left}</span> {free ? 'days taken' : `of ${b.allowance} left`}</p>
                {free ? <p className="mt-3 text-small text-mute">Comes off your pay</p>
                  : <div className="mt-4 h-1.5 rounded-full bg-ink-4 overflow-hidden" aria-hidden="true"><div className="h-full rounded-full bg-purple-bright origin-left" style={{ transform: `scaleX(${share})` }} /></div>}
              </div>
            );
          })}
        </section>
      )}

      {requests && (
        <Card title="Your requests">
          {!mine.length ? <p className="text-body text-mute">You haven’t asked for any leave yet.</p> : (
            <ul className="divide-y divide-line -my-3">
              {mine.map((r) => (
                <li key={r.id} className="py-3 flex items-center gap-3 flex-wrap">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="text-read font-semibold">{range(r)}</p>
                    <p className="text-body text-mute break-words">{LEAVE_TYPES[r.leaveType]}, {daysOf(r.days)}{r.reason ? `. ${r.reason}` : ''}</p>
                    {r.decisionNote && <p className="text-body text-ink mt-1">{r.decidedByName}: “{r.decisionNote}”</p>}
                  </div>
                  <State status={r.status} />
                  {(r.status === 'pending' || (r.status === 'approved' && lead)) && <button type="button" onClick={() => cancel(r, true)} className="btn-quiet btn-sm">Cancel</button>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {lead && balances && (
        <Card title={`Team leave in ${year}`} note="Days left of each yearly allowance.">
          <div className="hidden sm:grid grid-cols-[1fr_repeat(4,96px)] text-small text-mute pb-2 border-b border-line" aria-hidden="true">
            <span>Person</span>{['Casual', 'Sick', 'Paid', 'Unpaid taken'].map((h) => <span key={h} className="text-right">{h}</span>)}
          </div>
          <ul className="divide-y divide-line">
            {balances.members.map((m) => (
              <li key={m.id} className="py-3 grid sm:grid-cols-[1fr_repeat(4,96px)] sm:items-center gap-y-2">
                <span className="flex items-center gap-3 min-w-0"><Avatar name={m.name} src={m.avatarUrl} size={30} /><span className="truncate text-read font-semibold">{m.name}</span></span>
                <span className="contents max-sm:grid max-sm:grid-cols-4">
                  {['casual', 'sick', 'paid', 'unpaid'].map((t) => (
                    <span key={t} className="num sm:text-right text-body">
                      <span className="sm:sr-only block text-small text-mute">{LEAVE_TYPES[t]}{' '}</span>
                      {t === 'unpaid' ? <span className={m.balance.unpaid.used ? '' : 'text-mute'}>{m.balance.unpaid.used}</span>
                        : <><span className="font-semibold">{m.balance[t].left}</span><span className="text-mute">/{m.balance[t].allowance}</span></>}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {decided.length > 0 && (
        <Card title="Already answered">
          <ul className="divide-y divide-line -my-3">
            {decided.map((r) => (
              <li key={r.id} className="py-3 flex items-center gap-3">
                <div className="min-w-0 flex-1"><p className="text-body font-semibold truncate">{r.userName}</p><p className="text-body text-mute">{LEAVE_TYPES[r.leaveType]}, {range(r)}</p></div>
                <State status={r.status} />
                {r.status === 'approved' ? <DropMenu label={`More for ${r.userName}’s leave`} width="w-44" items={[{ label: 'Cancel leave', icon: X, danger: true, onClick: () => cancel(r) }]} /> : <span className="w-9 pointer-coarse:w-11" />}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {asking && <AskDialog onClose={() => setAsking(false)} onSubmit={async (v) => { if (await run(() => leaveService.ask(v))) setAsking(false); }} />}
    </div>
  );
};

const DecideRow = ({ r, run }) => {
  const [note, setNote] = useState('');
  const [noting, setNoting] = useState(false);
  const [busy, setBusy] = useState(false);
  const act = async (fn) => { setBusy(true); await run(fn); setBusy(false); };
  return (
    <li className="py-4">
      <div className="flex items-center gap-3 flex-wrap">
        <Avatar name={r.userName} src={r.avatarUrl} size={36} />
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-read"><span className="font-semibold">{r.userName}</span> <span className="text-mute">asks for {daysOf(r.days)}</span></p>
          <p className="text-body text-mute break-words">{LEAVE_TYPES[r.leaveType]}, {range(r)}{r.reason ? `. “${r.reason}”` : ''}</p>
        </div>
        <div className="flex items-center gap-2 max-sm:w-full">
          {!noting && <button type="button" onClick={() => setNoting(true)} className="btn-quiet !px-3 max-sm:order-last">Add note</button>}
          <button type="button" disabled={busy} onClick={() => act(() => leaveService.reject(r.id, note))} className="btn-line max-sm:flex-1">Reject</button>
          <button type="button" disabled={busy} onClick={() => act(() => leaveService.approve(r.id, note))} className="btn-ink max-sm:flex-1"><Check className="w-4 h-4" /> Approve</button>
        </div>
      </div>
      {noting && <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label={`Note for ${r.userName}`} placeholder={`Note for ${r.userName.split(' ')[0]}`} className="field mt-3" />}
    </li>
  );
};

const AskDialog = ({ onClose, onSubmit }) => {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [v, setV] = useState({ leaveType: 'casual', startDate: today, endDate: today, reason: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value, ...(k === 'startDate' && e.target.value > x.endDate ? { endDate: e.target.value } : {}) }));
  return (
    <Dialog title="Ask for leave" onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSubmit(v); setBusy(false); }} className="space-y-4">
        <Field id="lv-type" label="Kind of leave">
          <select id="lv-type" data-autofocus value={v.leaveType} onChange={set('leaveType')} className="field">{Object.entries(LEAVE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="lv-from" label="First day"><input id="lv-from" type="date" required value={v.startDate} onChange={set('startDate')} className="field" /></Field>
          <Field id="lv-to" label="Last day"><input id="lv-to" type="date" required min={v.startDate} value={v.endDate} onChange={set('endDate')} className="field" /></Field>
        </div>
        <p className="!mt-2 text-small text-mute">Weekly offs and holidays in between aren’t counted.</p>
        <Field id="lv-reason" label="Reason" optional><input id="lv-reason" value={v.reason} maxLength={500} onChange={set('reason')} placeholder="Family function" className="field" /></Field>
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Sending…' : 'Send request'}</button></div>
      </form>
    </Dialog>
  );
};

export default LeavePanel;
