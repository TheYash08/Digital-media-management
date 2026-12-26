import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, ChevronRight, FileText, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import PasswordHint, { passwordIsOk } from '../../components/common/PasswordHint';
import Avatar from '../../components/common/Avatar';
import PhotoDialog, { hasPhoto } from '../../components/common/PhotoDialog';
import { Card, Field } from '../../components/common/kit';
import { Dialog } from '../../components/ui/dialog';
import { payrollService, formatMoney, monthLabel } from '../../services/peopleService';
import { DEPARTMENTS } from '../../utils/formatters';
import { roleLabel } from '../../utils/roles';

const ACCOUNT_LABEL = { freelancer: 'Freelancer', agency: 'Agency owner' };
const Wrong = ({ children }) => (children ? <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{children}</p> : null);

export const ProfilePage = () => {
  const { user, logout } = useAuth();
  const [editing, setEditing] = useState(null); // 'photo' | 'details' | 'password'
  const [slips, setSlips] = useState([]);
  useEffect(() => { payrollService.mine().then((r) => setSlips(r.payslips || [])).catch(() => {}); }, []);
  const department = user?.role === 'employee' && DEPARTMENTS[user?.department]?.label;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4 pb-3">
        <button type="button" onClick={() => setEditing('photo')} aria-label={hasPhoto(user) ? 'Edit your photo' : 'Add a photo'} title={hasPhoto(user) ? 'Edit your photo' : 'Add a photo'} className="relative rounded-full shrink-0 group">
          <Avatar name={user?.name} src={user?.avatarUrl} size={80} />
          <span className="absolute -right-1 -bottom-1 w-8 h-8 rounded-full bg-purple text-white inline-flex items-center justify-center group-hover:bg-purple-deep transition-colors"><Camera className="w-4 h-4" aria-hidden="true" /></span>
        </button>
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="page-title break-words">{user?.name}</h1>
          <p className="text-read text-mute">{[user?.title, ACCOUNT_LABEL[user?.accountType] || roleLabel(user?.role)].filter((x, i, l) => x && l.indexOf(x) === i).join(', ')}</p>
        </div>
      </header>

      <Card title="Your details" action={<button type="button" onClick={() => setEditing('details')} className="btn-line btn-sm">Edit</button>}>
        <dl className="divide-y divide-line -my-3 text-body">
          {[['Name', user?.name], ['Email', user?.pendingEmail ? <>{user.email}<span className="block text-small text-mute">Changes to {user.pendingEmail} when you click the link we sent there.</span></> : user?.email], ['Job title', user?.title || 'Not added'], department && ['Works on', department]].filter(Boolean).map(([k, v]) => (
            <div key={k} className="py-3 flex gap-4"><dt className="w-28 shrink-0 text-mute">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>
          ))}
        </dl>
      </Card>

      {slips.length > 0 && (
        <Card title="Your payslips">
          <ul className="-my-1.5">
            {slips.map((p) => (
              <li key={p.id}>
                <Link to={`/payslips/${p.id}`} className="flex items-center gap-3 min-h-12 -mx-2 px-2 rounded-lg hover:bg-mist transition-colors text-body">
                  <FileText className="w-4 h-4 text-purple-deep" aria-hidden="true" /><span className="flex-1 font-semibold">{monthLabel(p.month)}</span><span className="num">{formatMoney(p.netAmount, p.currency)}</span><ChevronRight className="w-4 h-4 text-mute" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-section font-semibold">Password</h2><p className="text-body text-mute">Changing it signs you out on your other devices.</p></div>
          <button type="button" onClick={() => setEditing('password')} className="btn-line">Change password</button>
        </div>
      </Card>
      <button type="button" onClick={logout} className="btn-quiet"><LogOut className="w-4 h-4" /> Sign out</button>

      {editing === 'photo' && <PhotoDialog onClose={() => setEditing(null)} />}
      {editing === 'details' && <DetailsDialog onClose={() => setEditing(null)} />}
      {editing === 'password' && <PasswordDialog onClose={() => setEditing(null)} />}
    </div>
  );
};

const DetailsDialog = ({ onClose }) => {
  const { user, updateProfile } = useAuth();
  const { showToast } = useNotifications();
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', title: user?.title || '', currentPassword: '' });
  const newEmail = form.email.trim().toLowerCase() !== (user?.email || '').toLowerCase();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await updateProfile(form);
    setBusy(false);
    if (!res.success) { setError(res.message); return; }
    showToast(res.message || 'Profile saved', 'success');
    onClose();
  };
  return (
    <Dialog title="Edit your details" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Wrong>{error}</Wrong>
        <Field id="pf-name" label="Name"><input id="pf-name" data-autofocus required value={form.name} onChange={set('name')} autoComplete="name" className="field" /></Field>
        <Field id="pf-email" label="Email" hint="You sign in with this."><input id="pf-email" required type="email" value={form.email} onChange={set('email')} autoComplete="email" className="field" /></Field>
        {newEmail && <Field id="pf-password" label="Current password" hint="We need it to change your email."><input id="pf-password" required type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} className="field" /></Field>}
        <Field id="pf-title" label="Job title" optional><input id="pf-title" value={form.title} onChange={set('title')} placeholder="Video editor" className="field" /></Field>
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Dialog>
  );
};

// Needs the current password. Other devices are signed out afterwards.
const PasswordDialog = ({ onClose }) => {
  const { user, changePassword } = useAuth();
  const { showToast } = useNotifications();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (form.next !== form.confirm) { setError('The two new passwords are different.'); return; }
    if (!passwordIsOk(form.next, user)) { setError('Use at least 10 characters with a letter and a number, and not your name or email.'); return; }
    setBusy(true);
    const res = await changePassword(form.current, form.next);
    setBusy(false);
    if (!res.success) { setError(res.message); return; }
    showToast(res.message || 'Password changed', 'success');
    onClose();
  };
  return (
    <Dialog title="Change password" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Wrong>{error}</Wrong>
        <Field id="pw-current" label="Current password"><input id="pw-current" data-autofocus required type="password" autoComplete="current-password" value={form.current} onChange={set('current')} className="field" /></Field>
        <div><Field id="pw-next" label="New password"><input id="pw-next" required type="password" minLength={10} autoComplete="new-password" value={form.next} onChange={set('next')} className="field" /></Field>
          {form.next && <div className="mt-2"><PasswordHint password={form.next} name={user?.name} email={user?.email} /></div>}</div>
        <Field id="pw-confirm" label="New password again"><input id="pw-confirm" required type="password" minLength={10} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} className="field" /></Field>
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </Dialog>
  );
};

export default ProfilePage;
