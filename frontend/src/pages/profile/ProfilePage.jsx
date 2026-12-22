import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { LogOut, AlertCircle, Pencil, KeyRound } from 'lucide-react';
import PasswordHint, { passwordIsOk } from '../../components/common/PasswordHint';
import { Link } from 'react-router-dom';
import { payrollService, formatMoney, monthLabel } from '../../services/peopleService';
import { roleLabel } from '../../utils/roles';

const inputClass =
  'w-full text-xs px-3 py-1.5 rounded border border-[#E3DCCD] focus:outline-none focus:border-brand-dark bg-card text-[#17140F]';

const ACCOUNT_LABEL = { freelancer: 'Freelancer', agency: 'Agency owner' };

export const ProfilePage = () => {
  const { user, logout, updateProfile } = useAuth();
  const { showToast } = useNotifications();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', title: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (user && !isEditing) setForm({ name: user.name || '', email: user.email || '', title: user.title || '' });
  }, [user, isEditing]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    const res = await updateProfile(form);
    setIsSaving(false);
    if (res.success) {
      showToast(res.message || 'Profile saved', 'success');
      setIsEditing(false);
    } else {
      setError(res.message);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">

      {/* Header */}
      <div className="pb-3 border-b border-[#E3DCCD]">
        <h1 className="page-title">Profile</h1>
      </div>

      <div className="bg-card rounded-xl border border-line p-5 space-y-5">

        {/* Summary */}
        <div className="flex items-center gap-4">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user?.name}
              className="w-14 h-14 rounded-full object-cover border border-[#E3DCCD]"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-brand-light/30 text-brand-dark font-bold text-xl flex items-center justify-center">
              {user?.name?.charAt(0) || 'U'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-[#17140F]">{user?.name}</h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F0EADF] text-brand-dark border border-brand-light">
                {ACCOUNT_LABEL[user?.accountType] || roleLabel(user?.role)}
              </span>
            </div>
            <p className="text-xs text-[#6F6758]">{user?.title || 'Creative Professional'}</p>
            <p className="text-xs text-[#6F6758] truncate">{user?.email}</p>
          </div>
          {!isEditing && (
            <button
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-card border border-[#E3DCCD] text-[#17140F] hover:bg-gray-50 text-xs font-medium rounded transition flex-shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          )}
        </div>

        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-3.5 text-xs pt-3 border-t border-[#E3DCCD]">
            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pf-name" className="block font-medium text-[#17140F] mb-1">Name</label>
                <input id="pf-name" required value={form.name} onChange={set('name')} className={inputClass} />
              </div>
              <div>
                <label htmlFor="pf-email" className="block font-medium text-[#17140F] mb-1">Email</label>
                <input id="pf-email" required type="email" value={form.email} onChange={set('email')} className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="pf-title" className="block font-medium text-[#17140F] mb-1">Job title</label>
              <input id="pf-title" value={form.title} onChange={set('title')} placeholder="e.g. Video Editor" className={inputClass} />
            </div>
            <p className="text-[11px] text-[#6F6758]">If you change your email, sign in with the new one next time.</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setIsEditing(false); setError(''); }}
                className="px-3 py-1.5 text-xs font-medium text-[#17140F] border border-[#E3DCCD] rounded hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#000000] rounded disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        ) : (
          user?.department && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E3DCCD] text-xs">
              <div className="p-3 bg-[#F7F6F3] rounded border border-[#E3DCCD]">
                <span className="text-[#6F6758] text-[11px] block mb-0.5">Department</span>
                <div className="font-semibold text-[#17140F] capitalize">{user.department.replace('_', ' ')}</div>
              </div>
            </div>
          )
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#E3DCCD]">
          <button
            onClick={logout}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-card border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <ChangePassword />
      <MyPayslips />
    </div>
  );
};

// Payslips the owner has paid you, newest first.
const MyPayslips = () => {
  const [slips, setSlips] = useState(null);
  useEffect(() => { payrollService.mine().then((r) => setSlips(r.payslips || [])).catch(() => setSlips([])); }, []);
  if (!slips || slips.length === 0) return null;
  return (
    <div className="bg-card rounded-xl border border-line p-5">
      <h2 className="text-sm font-bold text-[#17140F]">Your payslips</h2>
      <ul className="mt-3 divide-y divide-[#E3DCCD] text-xs">
        {slips.map((p) => (
          <li key={p.id} className="py-2 flex items-center justify-between gap-3">
            <span className="text-[#17140F]">{monthLabel(p.month)}</span>
            <span className="num font-semibold">{formatMoney(p.netAmount, p.currency)}</span>
            <Link to={`/payslips/${p.id}`} className="text-brand-dark underline underline-offset-2">Open</Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

// Needs the current password. Other devices are signed out afterwards.
const ChangePassword = () => {
  const { user, changePassword } = useAuth();
  const { showToast } = useNotifications();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const close = () => { setOpen(false); setError(''); setForm({ current: '', next: '', confirm: '' }); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.next !== form.confirm) return setError('The two new passwords are different.');
    if (!passwordIsOk(form.next, user)) {
      return setError('Your new password needs at least 10 characters, a letter and a number, and not your name or email.');
    }
    setIsSaving(true);
    const res = await changePassword(form.current, form.next);
    setIsSaving(false);
    if (!res.success) return setError(res.message);
    showToast(res.message || 'Password changed', 'success');
    close();
  };

  return (
    <div className="bg-card rounded-xl border border-line p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#17140F]">Password</h2>
          <p className="text-xs text-[#6F6758]">Changing it signs you out on your other devices.</p>
        </div>
        {!open && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-card border border-[#E3DCCD] text-[#17140F] hover:bg-gray-50 text-xs font-medium rounded transition"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Change password</span>
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={handleSubmit} className="space-y-3 text-xs pt-4 mt-4 border-t border-[#E3DCCD]">
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex items-center gap-2" role="alert">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div>
            <label htmlFor="pw-current" className="block font-medium text-[#17140F] mb-1">Current password</label>
            <input id="pw-current" required type="password" autoComplete="current-password" value={form.current} onChange={set('current')} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pw-next" className="block font-medium text-[#17140F] mb-1">New password</label>
              <input id="pw-next" required type="password" minLength={10} autoComplete="new-password" value={form.next} onChange={set('next')} className={inputClass} />
            </div>
            <div>
              <label htmlFor="pw-confirm" className="block font-medium text-[#17140F] mb-1">New password again</label>
              <input id="pw-confirm" required type="password" minLength={10} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} className={inputClass} />
            </div>
          </div>
          {form.next && <PasswordHint password={form.next} name={user?.name} email={user?.email} />}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} className="px-3 py-1.5 text-xs font-medium text-[#17140F] border border-[#E3DCCD] rounded hover:bg-gray-50">
              Cancel
            </button>
            <button type="submit" disabled={isSaving} className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#000000] rounded disabled:opacity-50">
              {isSaving ? 'Saving...' : 'Change password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default ProfilePage;
