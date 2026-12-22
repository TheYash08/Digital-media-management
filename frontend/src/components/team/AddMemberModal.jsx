import React, { useState } from 'react';
import { X, AlertCircle, Link2, Copy, Check } from 'lucide-react';
import userService, { inviteService, inviteLink } from '../../services/userService';
import { useNotifications } from '../../context/NotificationContext';

export const DEPARTMENT_OPTIONS = [
  { value: 'video_editing', label: 'Video Editing' },
  { value: 'graphic_design', label: 'Graphic Design' },
  { value: 'motion_graphics', label: 'Motion Graphics' }
];

const inputClass =
  'w-full text-xs px-3 py-1.5 rounded border border-[#E3DCCD] focus:outline-none focus:border-brand-dark bg-card text-[#17140F]';

// Shows an invite link once it's made, with a copy button.
export const InviteLinkBox = ({ name, link }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-[#17140F]">
        Send this link to <strong>{name}</strong>. They'll see the details you filled in, can change them, and pick
        their own password. It works once and expires in 7 days.
      </p>
      <div className="flex items-stretch gap-2">
        <input
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
          aria-label="Invite link"
          className={`${inputClass} font-mono text-[11px]`}
        />
        <button
          type="button"
          onClick={copy}
          className="px-3 text-xs font-medium text-white bg-brand-dark hover:bg-[#000000] rounded inline-flex items-center gap-1.5 flex-shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy link'}</span>
        </button>
      </div>
      <p className="text-[11px] text-[#6F6758]">This is the only time the link is shown. If it's lost, make a new one from the team page.</p>
    </div>
  );
};

// Owner-only form: fill in a new member's details and get an invite link for them.
export const AddMemberModal = ({ managers = [], owners = [], allowManagers = true, onClose, onAdded }) => {
  const { showToast } = useNotifications();
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'employee',
    department: 'video_editing',
    title: '',
    managerId: ''
  });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [created, setCreated] = useState(null); // { name, link }

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const departmentManagers = managers.filter((m) => m.department === form.department);
  const otherManagers = managers.filter((m) => m.department !== form.department);
  const autoLabel = departmentManagers.length ? 'Auto (Project Leader of this department)' : 'You';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      const payload = { ...form };
      if (payload.role !== 'employee') payload.managerId = '';
      if (payload.role === 'employee' && !payload.managerId && departmentManagers[0]) {
        payload.managerId = departmentManagers[0].id;
      }
      const res = await inviteService.create(payload);
      setCreated({ name: res.invite.name, link: inviteLink(res.token) });
      showToast(res.message || 'Invite link ready', 'success');
      onAdded?.(res.invite);
    } catch (err) {
      setError(err.message || 'Could not make the invite.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl max-w-lg w-full p-5 border border-[#E3DCCD] shadow-lg relative max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-[#E3DCCD] mb-4">
          <div>
            <h3 className="text-sm font-bold text-[#17140F]">{created ? 'Invite link ready' : 'Add a team member'}</h3>
            <p className="text-[11px] text-[#6F6758]">
              {created ? 'Copy it and send it on WhatsApp, email or Slack' : 'Fill in their details. You get a link to send them.'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#6F6758] hover:text-[#17140F] hover:bg-gray-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {created ? (
          <div className="space-y-4">
            <InviteLinkBox name={created.name} link={created.link} />
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3DCCD]">
              <button
                type="button"
                onClick={() => { setCreated(null); setForm((f) => ({ ...f, name: '', email: '', title: '' })); }}
                className="px-3 py-1.5 text-xs font-medium text-[#17140F] border border-[#E3DCCD] rounded hover:bg-gray-50"
              >
                Invite someone else
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#000000] rounded"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="mb-3.5 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#17140F] mb-1">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input required value={form.name} onChange={set('name')} placeholder="e.g. Kavya Iyer" className={inputClass} />
                </div>
                <div>
                  <label className="block font-medium text-[#17140F] mb-1">
                    Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={set('email')}
                    placeholder="name@example.com"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#17140F] mb-1">
                    Role <span className="text-red-500">*</span>
                  </label>
                  <select value={form.role} onChange={set('role')} className={inputClass} disabled={!allowManagers}>
                    <option value="employee">Editor / designer</option>
                    {allowManagers && <option value="manager">Project Leader</option>}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#17140F] mb-1">Department</label>
                  <select value={form.department} onChange={set('department')} className={inputClass}>
                    {DEPARTMENT_OPTIONS.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#17140F] mb-1">Job Title</label>
                  <input value={form.title} onChange={set('title')} placeholder="e.g. Video Editor" className={inputClass} />
                </div>
                {form.role === 'employee' && (managers.length > 0 || owners.length > 1) ? (
                  <div>
                    <label className="block font-medium text-[#17140F] mb-1">Reports To</label>
                    <select value={form.managerId} onChange={set('managerId')} className={inputClass}>
                      <option value="">{autoLabel}</option>
                      {[...departmentManagers, ...otherManagers].map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#6F6758] self-end pb-2">They'll report to you.</div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E3DCCD]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-[#17140F] border border-[#E3DCCD] rounded hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#000000] rounded inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Making link...' : 'Get invite link'}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

// Confirmation step before an owner removes someone.
export const RemoveMemberModal = ({ member, onClose, onRemoved }) => {
  const { showToast } = useNotifications();
  const [error, setError] = useState('');
  const [isRemoving, setIsRemoving] = useState(false);

  const handleRemove = async () => {
    setError('');
    setIsRemoving(true);
    try {
      const res = await userService.removeUser(member.id);
      showToast(res.message || 'Member removed', 'success');
      onRemoved?.(member);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not remove this member.');
      setIsRemoving(false);
    }
  };

  const activeTasks = member.taskStats?.active || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl max-w-sm w-full p-5 border border-[#E3DCCD] shadow-lg">
        <h3 className="text-sm font-bold text-[#17140F]">Remove {member.name}?</h3>
        <p className="text-xs text-[#6F6758] mt-2 leading-relaxed">
          They will be signed out and won't be able to sign in again. Their tasks and history stay in the system.
          {activeTasks > 0 && (
            <span className="block mt-2 text-amber-800">
              They still have {activeTasks} unfinished task{activeTasks === 1 ? '' : 's'}.
            </span>
          )}
          {member.role === 'manager' && (
            <span className="block mt-2">
              Anyone who reports to them, and the reviews of their open tasks, will move to you.
            </span>
          )}
        </p>

        {error && (
          <div className="mt-3 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-[#17140F] border border-[#E3DCCD] rounded hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleRemove}
            disabled={isRemoving}
            className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded disabled:opacity-50"
          >
            {isRemoving ? 'Removing...' : 'Remove Member'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddMemberModal;
