import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import { X, AlertCircle } from 'lucide-react';

// defaultClientId pre-selects a client, e.g. when creating work from a client's page.
export const TaskCreateModal = ({ isOpen, onClose, onTaskCreated, defaultClientId = '' }) => {
  const { user } = useAuth();
  const { showToast } = useNotifications();
  const [employees, setEmployees] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState('video_editing');
  const [assignedTo, setAssignedTo] = useState('');
  const [urgency, setUrgency] = useState('medium');
  const [deadline, setDeadline] = useState('');
  const [error, setError] = useState('');
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState(defaultClientId);

  // Fetch employees list
  useEffect(() => {
    if (isOpen) {
      const loadEmployees = async () => {
        try {
          const res = await userService.getUsers({ role: 'employee' });
          if (res.success && res.users) {
            setEmployees(res.users);
            if (res.users.length > 0 && !assignedTo) {
              setAssignedTo(res.users[0].id);
            }
          }
        } catch (err) {
          console.error('Failed to load employees:', err);
        }
      };
      loadEmployees();

      setClientId(defaultClientId);
      clientService.getClients()
        .then((res) => setClients((res.clients || []).filter((c) => c.status !== 'archived')))
        .catch(() => setClients([]));

      // Set default deadline to 3 days from today at 18:00
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 3);
      defaultDate.setHours(18, 0, 0, 0);
      setDeadline(defaultDate.toISOString().slice(0, 16));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !assignedTo || !deadline) {
      setError('Please fill in task title, assigned employee, and deadline.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const res = await taskService.createTask({
        title: title.trim(),
        description: description.trim(),
        type,
        assignedTo,
        urgency,
        deadline: new Date(deadline).toISOString(),
        clientId: clientId || null
      });

      if (res.success) {
        showToast('Task created and assigned successfully', 'success');
        onTaskCreated(res.task);
        onClose();
        // Reset form
        setTitle('');
        setDescription('');
      }
    } catch (err) {
      setError(err.message || 'Failed to create task');
      showToast(err.message || 'Failed to create task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 backdrop-blur-[2px]">
      <div className="bg-white rounded-md max-w-lg w-full p-5 border border-[#E5E7EB] shadow-lg relative">
        <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB] mb-4">
          <div>
            <h3 className="text-sm font-bold text-[#111111]">Create Task</h3>
            <p className="text-[11px] text-[#6B7280]">Assign a creative task to a team member</p>
          </div>
          <button
            onClick={onClose}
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
          {/* Task Title */}
          <div>
            <label className="block font-medium text-[#111111] mb-1">
              Task Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Client X Instagram Reel"
              className="w-full text-xs px-3 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark text-[#111111]"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block font-medium text-[#111111] mb-1">
              Description / Instructions
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief details, required formats, asset locations..."
              className="w-full text-xs p-2.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark text-[#111111] resize-none"
            />
          </div>

          {/* Task Type & Assignee */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#111111] mb-1">
                Task Type <span className="text-red-500">*</span>
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]"
              >
                <option value="video_editing">Video Editing</option>
                <option value="graphic_design">Graphic Design</option>
                <option value="motion_graphics">Motion Graphics</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#111111] mb-1">
                Assign To <span className="text-red-500">*</span>
              </label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                required
                className="w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.title || emp.department})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Client */}
          <div>
            <label className="block font-medium text-[#111111] mb-1">Client</label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              aria-label="Client"
              className="w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]"
            >
              <option value="">No client (internal work)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.status === 'paused' ? ' (paused)' : ''}</option>
              ))}
            </select>
          </div>

          {/* Urgency & Deadline */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#111111] mb-1">
                Priority <span className="text-red-500">*</span>
              </label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#111111] mb-1">
                Deadline <span className="text-red-500">*</span>
              </label>
              <input
                type="datetime-local"
                required
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]"
              >
              </input>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-[#6B7280] hover:bg-gray-100 rounded transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition disabled:opacity-50"
            >
              {isSubmitting ? 'Creating...' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TaskCreateModal;
