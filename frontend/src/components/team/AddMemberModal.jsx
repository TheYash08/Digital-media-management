import React, { useState } from 'react';
import { X, AlertCircle, UserPlus } from 'lucide-react';
import userService from '../../services/userService';
import { useNotifications } from '../../context/NotificationContext';

export const DEPARTMENT_OPTIONS = [
  { value: 'video_editing', label: 'Video Editing' },
  { value: 'graphic_design', label: 'Graphic Design' },
  { value: 'motion_graphics', label: 'Motion Graphics' }
];

const inputClass =
  'w-full text-xs px-3 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]';

// Owner-only form for adding a manager or employee to the team.
export const AddMemberModal = ({ managers = [], owners = [], onClose, onAdded }) => {
  const { showToast } = useNotifications();
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'employee',
    department: 'video_editing',
    title: '',
    managerId: '',
    password: ''
  });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const departmentManagers = managers.filter((m) => m.department === form.department);
  const otherManagers = managers.filter((m) => m.department !== form.department);
  // With no manager for this department yet, "Auto" means the employee reports to the owner.
  const autoLabel = departmentManagers.length
    ? 'Auto (manager of this department)'
    : 'Auto (owner, no manager for this department yet)';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      const payload = { ...form };
      if (payload.role !== 'employee') payload.managerId = '';
      const res = await userService.createUser(payload);
      showToast(res.message || 'Member added', 'success');
      onAdded?.(res.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not add this member.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 backdrop-blur-[2px]">
      <div className="bg-white rounded-md max-w-lg w-full p-5 border border-[#E5E7EB] shadow-lg relative max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB] mb-4">
          <div>
            <h3 className="text-sm font-bold text-[#111111]">Add Team Member</h3>
            <p className="text-[11px] text-[#6B7280]">They can sign in with this email and password</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#6B7280] hover:text-[#111111] hover:bg-gray-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3.5 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#111111] mb-1">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input required value={form.name} onChange={set('name')} placeholder="e.g. Kavya Iyer" className={inputClass} />
            </div>
            <div>
              <label className="block font-medium text-[#111111] mb-1">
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
              <label className="block font-medium text-[#111111] mb-1">
                Role <span className="text-red-500">*</span>
              </label>
              <select value={form.role} onChange={set('role')} className={inputClass}>
                <option value="employee">Employee</option>
                <option value="manager">Manager</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#111111] mb-1">
                Department <span className="text-red-500">*</span>
              </label>
              <select value={form.department} onChange={set('department')} className={inputClass}>
                {DEPARTMENT_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#111111] mb-1">Job Title</label>
              <input value={form.title} onChange={set('title')} placeholder="e.g. Video Editor" className={inputClass} />
            </div>
            {form.role === 'employee' ? (
              <div>
                <label className="block font-medium text-[#111111] mb-1">Reports To</label>
                <select value={form.managerId} onChange={set('managerId')} className={inputClass}>
                  <option value="">{autoLabel}</option>
                  {[...departmentManagers, ...otherManagers].map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>{o.name} (Owner)</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="text-[11px] text-[#6B7280] self-end pb-2">Managers report to the owner.</div>
            )}
          </div>

          <div>
            <label className="block font-medium text-[#111111] mb-1">
              Temporary Password <span className="text-red-500">*</span>
            </label>
            <input
              required
              type="text"
              minLength={8}
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
              placeholder="At least 8 characters"
              className={inputClass}
            />
            <p className="text-[11px] text-[#6B7280] mt-1">Share it with them privately so they can sign in.</p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-[#111111] border border-[#E5E7EB] rounded hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#3B0764] rounded inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Adding...' : 'Add Member'}</span>
            </button>
          </div>
        </form>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 backdrop-blur-[2px]">
      <div className="bg-white rounded-md max-w-sm w-full p-5 border border-[#E5E7EB] shadow-lg">
        <h3 className="text-sm font-bold text-[#111111]">Remove {member.name}?</h3>
        <p className="text-xs text-[#6B7280] mt-2 leading-relaxed">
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
            className="px-3 py-1.5 text-xs font-medium text-[#111111] border border-[#E5E7EB] rounded hover:bg-gray-50"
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
