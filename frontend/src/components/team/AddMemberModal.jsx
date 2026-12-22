import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import userService, { inviteService, inviteLink } from '../../services/userService';
import { useNotifications } from '../../context/NotificationContext';
import { Dialog } from '../ui/dialog';
import { Field } from '../common/kit';

export const DEPARTMENT_OPTIONS = [
  { value: 'video_editing', label: 'Video editing' },
  { value: 'graphic_design', label: 'Graphic design' },
  { value: 'motion_graphics', label: 'Motion graphics' }
];

// Shows an invite link once it's made, with a copy button.
export const InviteLinkBox = ({ name, link, note }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  };
  return (
    <div>
      <p className="text-body text-mute">Send this to <strong className="text-ink">{name}</strong> on WhatsApp or email. They check their details and pick a password. It works once, for 7 days.</p>
      <div className="mt-4 flex gap-2">
        <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" className="field min-w-0" />
        <button type="button" data-autofocus onClick={copy} className="btn-ink shrink-0">{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}<span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span></button>
      </div>
      <p className="mt-3 text-small text-mute">{note ? `${note} ` : ''}The link is only shown now. If it gets lost, make a new one from the Team page.</p>
    </div>
  );
};

const EMPTY = { name: '', email: '', role: 'employee', department: 'video_editing', title: '', managerId: '' };

// Owner-only form: fill in a new member's details and get an invite link for them.
export const AddMemberModal = ({ managers = [], owners = [], allowManagers = true, onClose, onAdded }) => {
  const { showToast } = useNotifications();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [created, setCreated] = useState(null); // { name, link }

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const departmentManagers = managers.filter((m) => m.department === form.department);
  const otherManagers = managers.filter((m) => m.department !== form.department);
  const pickLeader = form.role === 'employee' && (managers.length > 0 || owners.length > 1);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      const payload = { ...form };
      if (payload.role !== 'employee') payload.managerId = '';
      if (payload.role === 'employee' && !payload.managerId && departmentManagers[0]) payload.managerId = departmentManagers[0].id;
      const res = await inviteService.create(payload);
      setCreated({ name: res.invite.name, link: inviteLink(res.token) });
      showToast(res.message || 'Invite link ready', 'success');
      onAdded?.(res.invite);
    } catch (err) { setError(err.message || 'The invite was not made.'); } finally { setIsSaving(false); }
  };

  if (created) {
    return (
      <Dialog title="Invite link ready" onClose={onClose} footer={(
        <><button type="button" onClick={() => { setCreated(null); setForm((f) => ({ ...f, name: '', email: '', title: '' })); }} className="btn-line">Invite someone else</button><button type="button" onClick={onClose} className="btn-line">Done</button></>
      )}><InviteLinkBox name={created.name} link={created.link} /></Dialog>
    );
  }
  return (
    <Dialog title="Add a team member" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-body text-mute">Fill in what you know. You get a link to send them, and they can correct it.</p>
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        <Field id="am-name" label="Name"><input id="am-name" data-autofocus required value={form.name} onChange={set('name')} className="field" /></Field>
        <Field id="am-email" label="Email"><input id="am-email" required type="email" value={form.email} onChange={set('email')} className="field" /></Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field id="am-role" label="Role">
            <select id="am-role" value={form.role} onChange={set('role')} disabled={!allowManagers} className="field disabled:opacity-60">
              <option value="employee">Editor or designer</option>{allowManagers && <option value="manager">Project Leader</option>}
            </select>
          </Field>
          <Field id="am-dept" label="Works on"><select id="am-dept" value={form.department} onChange={set('department')} className="field">{DEPARTMENT_OPTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></Field>
          <Field id="am-title" label="Job title" optional><input id="am-title" value={form.title} onChange={set('title')} placeholder="Senior editor" className="field" /></Field>
          {pickLeader ? (
            <Field id="am-lead" label="Reports to">
              <select id="am-lead" value={form.managerId} onChange={set('managerId')} className="field">
                <option value="">{departmentManagers[0] ? `${departmentManagers[0].name}, their Project Leader` : 'You'}</option>
                {[...departmentManagers.slice(1), ...otherManagers].map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
          ) : <p className="self-end pb-2.5 text-body text-mute">They’ll report to you.</p>}
        </div>
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={isSaving} className="btn-ink">{isSaving ? 'Making the link…' : 'Get invite link'}</button></div>
      </form>
    </Dialog>
  );
};

// Confirmation step before an owner removes someone.
export const RemoveMemberModal = ({ member, onClose, onRemoved }) => {
  const { showToast } = useNotifications();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = member.taskStats?.active || 0;
  const remove = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await userService.removeUser(member.id);
      showToast(res.message || `${member.name} removed`, 'success');
      onRemoved?.(member);
      onClose();
    } catch (err) { setError(err.message || 'They were not removed.'); setBusy(false); }
  };
  return (
    <Dialog title={`Remove ${member.name}?`} onClose={onClose} footer={(
      <><button type="button" data-autofocus onClick={onClose} className="btn-line">Cancel</button><button type="button" onClick={remove} disabled={busy} className="btn-bad">{busy ? 'Removing…' : 'Remove'}</button></>
    )}>
      <div className="space-y-2 text-body text-mute">
        <p>They’re signed out and can’t sign in again. Their tasks and history stay.</p>
        {active > 0 && <p className="text-warn font-semibold">They still have {active} unfinished task{active === 1 ? '' : 's'}.</p>}
        {member.role === 'manager' && <p>People who report to them, and their open approvals, move to you.</p>}
        {error && <p role="alert" className="text-bad">{error}</p>}
      </div>
    </Dialog>
  );
};

export default AddMemberModal;
