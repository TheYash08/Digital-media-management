import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import api from '../../services/api';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { X, AlertCircle, ListOrdered, FileText } from 'lucide-react';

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
          const [res, team] = await Promise.all([
            userService.getUsers({ role: 'employee' }),
            api.get('/users/team').catch(() => ({ employees: [] }))
          ]);
          if (res.success && res.users) {
            // Lightest workload first, so the default pick is whoever has the most room.
            const loadOf = {};
            (team.employees || []).forEach((e) => { loadOf[e.id] = e.taskStats || {}; });
            const list = res.users
              .map((u) => ({ ...u, open: loadOf[u.id]?.active ?? null, late: loadOf[u.id]?.overdue || 0 }))
              .sort((a, b) => (a.open ?? 0) - (b.open ?? 0) || a.name.localeCompare(b.name));
            setEmployees(list);
            if (list.length > 0 && !assignedTo) {
              setAssignedTo(list[0].id);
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
      // datetime-local wants local time; toISOString() would shift it to UTC (18:00 became 12:30 in India).
      setDeadline(format(defaultDate, "yyyy-MM-dd'T'HH:mm"));
    }
  }, [isOpen]);

  // Escape closes the form wherever the focus is.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/40 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="New task">
      <div className="bg-card rounded-2xl max-w-lg w-full p-6 shadow-modal relative max-h-[calc(100vh-24px)] overflow-y-auto">
        <div className="flex items-start justify-between pb-4 mb-4 border-b border-line">
          <div>
            <div className="eyebrow">New task</div>
            <h3 className="font-display text-[20px] font-semibold text-ink mt-1">What needs making?</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#6F6758] hover:text-[#17140F] hover:bg-gray-100 transition"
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
          {/* Title */}
          <div>
            <label className="block eyebrow mb-1.5">
              Task Title <span className="text-signal-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Client X Instagram Reel"
              className="w-full text-[13px] px-3 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 text-[#17140F]"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block eyebrow mb-1.5">
              Brief
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief details, required formats, asset locations..."
              className="w-full text-[13px] p-3 rounded-lg border border-line focus:outline-none focus:border-ink/50 text-[#17140F] resize-none"
            />
          </div>

          {/* Type & Assignee */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block eyebrow mb-1.5">
                Task Type <span className="text-signal-500">*</span>
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-[#17140F]"
              >
                <option value="video_editing">Video Editing</option>
                <option value="graphic_design">Graphic Design</option>
                <option value="motion_graphics">Motion Graphics</option>
              </select>
            </div>

            <div>
              <label className="block eyebrow mb-1.5">
                Who <span className="text-signal-500">*</span>
              </label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                required
                className="w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-[#17140F]"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}{emp.open !== null && emp.open !== undefined ? ` — ${emp.open} open${emp.late ? `, ${emp.late} late` : ''}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Client */}
          <div>
            <label className="block eyebrow mb-1.5">Client</label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              aria-label="Client"
              className="w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-[#17140F]"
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
              <label className="block eyebrow mb-1.5">
                Priority <span className="text-signal-500">*</span>
              </label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-[#17140F]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div>
              <label className="block eyebrow mb-1.5">
                Deadline <span className="text-signal-500">*</span>
              </label>
              <input
                type="datetime-local"
                required
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-[#17140F]"
              >
              </input>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-line">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-mute">
              <Link to={`/tasks/bulk${clientId ? `?clientId=${clientId}` : ''}`} onClick={onClose} className="inline-flex items-center gap-1 hover:text-ink">
                <ListOrdered className="w-3.5 h-3.5" /> Several at once
              </Link>
              <Link to={`/tasks/bulk?method=pdf${clientId ? `&clientId=${clientId}` : ''}`} onClick={onClose} className="inline-flex items-center gap-1 hover:text-ink">
                <FileText className="w-3.5 h-3.5" /> From a script PDF
              </Link>
            </div>
            <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-line"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-ink"
            >
              {isSubmitting ? 'Creating…' : 'Create task'}
            </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TaskCreateModal;
