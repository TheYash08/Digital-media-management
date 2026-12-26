import React, { useState, useEffect } from 'react';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import api from '../../services/api';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { ListOrdered } from 'lucide-react';
import { Dialog } from '../ui/dialog';
import { Field } from '../common/kit';

// defaultClientId pre-selects a client, e.g. when creating work from a client's page.
// defaultDay is the due day to start with; otherwise it is in three days.
export const TaskCreateModal = ({ isOpen, onClose, onTaskCreated, defaultClientId = '', defaultDay = '' }) => {
  const { showToast } = useNotifications();
  const { user } = useAuth();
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
            userService.getAssignable(user),
            api.get('/users/team').catch(() => ({ all: [] }))
          ]);
          if (res.success && res.users) {
            // Lightest workload first, so the default pick is whoever has the most room.
            const loadOf = {};
            (team.all || []).forEach((e) => { loadOf[e.id] = e.taskStats || {}; });
            const list = res.users
              .map((u) => ({ ...u, open: loadOf[u.id]?.active ?? null, late: loadOf[u.id]?.overdue || 0 }))
              .sort((a, b) => !!a.isSelf - !!b.isSelf || (a.open ?? 0) - (b.open ?? 0) || a.name.localeCompare(b.name));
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
      const defaultDate = defaultDay ? new Date(`${defaultDay}T18:00`) : new Date();
      if (!defaultDay) defaultDate.setDate(defaultDate.getDate() + 3);
      defaultDate.setHours(18, 0, 0, 0);
      // datetime-local wants local time; toISOString() would shift it to UTC (18:00 became 12:30 in India).
      setDeadline(format(defaultDate, "yyyy-MM-dd'T'HH:mm"));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !assignedTo || !deadline) {
      setError('Add a name, a person and a due date.');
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
        showToast('Task created', 'success');
        onTaskCreated(res.task);
        onClose();
        // Reset form
        setTitle('');
        setDescription('');
      }
    } catch (err) {
      setError(err.message || 'The task was not created');
      showToast(err.message || 'The task was not created', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog title="New task" onClose={onClose} width="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        <Field id="tc-title" label="What needs making?"><input id="tc-title" data-autofocus required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Kesar launch reel, 30s" className="field" /></Field>
        <Field id="tc-brief" label="Brief" optional><textarea id="tc-brief" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Sizes, references, where the footage is" className="field resize-none" /></Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field id="tc-who" label="Who">
            <select id="tc-who" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} required className="field">
              {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}{emp.open === null || emp.open === undefined ? '' : emp.open ? ` (${emp.open} open${emp.late ? `, ${emp.late} late` : ''})` : ' (free)'}</option>)}
            </select>
          </Field>
          <Field id="tc-due" label="Due"><input id="tc-due" type="datetime-local" required value={deadline} onChange={(e) => setDeadline(e.target.value)} className="field" /></Field>
          <Field id="tc-client" label="Client">
            <select id="tc-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className="field"><option value="">No client, internal work</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status === 'paused' ? ' (paused)' : ''}</option>)}</select>
          </Field>
          <Field id="tc-type" label="Kind of work"><select id="tc-type" value={type} onChange={(e) => setType(e.target.value)} className="field"><option value="video_editing">Video editing</option><option value="graphic_design">Graphic design</option><option value="motion_graphics">Motion graphics</option></select></Field>
        </div>
        <label className="flex items-center gap-3 min-h-10 text-body cursor-pointer w-fit"><input type="checkbox" checked={urgency === 'high'} onChange={(e) => setUrgency(e.target.checked ? 'high' : 'medium')} className="w-[18px] h-[18px] accent-purple" /><span><span className="font-semibold">Urgent</span> <span className="text-mute">adds a flag</span></span></label>
        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <Link to={`/tasks/bulk${clientId ? `?clientId=${clientId}` : ''}`} onClick={onClose} className="btn-quiet !px-3 -ml-3"><ListOrdered className="w-4 h-4" /> Several at once</Link>
          <span className="flex gap-2 max-sm:w-full max-sm:justify-end"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={isSubmitting} className="btn-ink">{isSubmitting ? 'Creating…' : 'Create task'}</button></span>
        </div>
      </form>
    </Dialog>
  );
};

export default TaskCreateModal;
