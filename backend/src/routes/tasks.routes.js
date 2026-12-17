const router = require("../utils/asyncRouter")();
const db = require('../services/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

// All task routes require authentication
router.use(authenticateToken);

// Whether a user may act on a task. Mirrors the scoping used for task lists:
// owners see everything, employees only their own tasks, and managers tasks
// they manage, created, or that are assigned to someone they manage.
const canAccessTask = async (user, task) => {
  if (user.role === 'owner') return true;
  if (user.role === 'employee') return task.assignedTo === user.id;
  if (user.role === 'manager') {
    if (task.managerId === user.id || task.createdBy === user.id) return true;
    const assignee = task.assignedTo ? await db.getUserById(task.assignedTo) : null;
    return !!assignee && assignee.managerId === user.id;
  }
  return false;
};

const denyTaskAccess = (res) =>
  res.status(403).json({ success: false, message: 'You do not have access to this task.' });

// An employee who can receive work: exists, is an employee, and hasn't been removed.
const getAssignableEmployee = async (id) => {
  const user = await db.getUserById(id);
  return user && user.role === 'employee' && user.isActive ? user : null;
};

// A task's client must exist; archived clients can't get new work.
// Returns an error message or null. clientId null/'' means "no client".
const checkClient = async (clientId) => {
  if (clientId === null || clientId === '' || clientId === undefined) return null;
  if (typeof clientId !== 'string') return 'Invalid client.';
  const client = await db.getClientById(clientId);
  if (!client) return 'That client does not exist.';
  if (client.status === 'archived') return 'That client is archived. Reactivate it to add work.';
  return null;
};

const TASK_TYPES = ['video_editing', 'graphic_design', 'motion_graphics'];
const URGENCIES = ['low', 'medium', 'high'];

// Checks the task fields that are present; returns an error message or null.
const validateTaskFields = (fields) => {
  if (fields.title !== undefined && (typeof fields.title !== 'string' || !fields.title.trim())) {
    return 'Title cannot be empty.';
  }
  if (fields.type !== undefined && !TASK_TYPES.includes(fields.type)) {
    return `Type must be one of: ${TASK_TYPES.join(', ')}.`;
  }
  if (fields.urgency !== undefined && !URGENCIES.includes(fields.urgency)) {
    return `Urgency must be one of: ${URGENCIES.join(', ')}.`;
  }
  if (fields.deadline !== undefined && Number.isNaN(new Date(fields.deadline).getTime())) {
    return 'Deadline must be a valid date.';
  }
  return null;
};

// GET /api/tasks (Filtered by role and query params)
// Rows are light: comment and attachment counts instead of the full lists
// (GET /api/tasks/:id has those). Pass limit/offset for one page; the reply
// then also has the total and per-status counts for the page's tabs.
router.get('/', async (req, res) => {
  const { status, urgency, type, assignedTo, managerId, search, clientId, dateBy } = req.query;
  const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  const filter = {
    role: req.user.role,
    userId: req.user.id,
    status,
    urgency,
    type,
    assignedTo,
    managerId,
    search,
    clientId,
    dateFrom: isoOrNull(req.query.dateFrom),
    dateTo: isoOrNull(req.query.dateTo),
    dateBy: dateBy === 'added' ? 'added' : 'due'
  };
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 0, 0), 200);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

  const [tasks, counts] = await Promise.all([
    db.getTasks(filter, { details: 'summary', limit: limit || undefined, offset }),
    limit ? db.countTasks(filter) : null
  ]);

  return res.json({
    success: true,
    count: tasks.length,
    tasks,
    ...(counts && { total: counts.total, counts: { all: counts.all, ...counts.byStatus } })
  });
});

// GET /api/tasks/:id
router.get('/:id', async (req, res) => {
  const task = await db.getTaskById(req.params.id);

  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }

  // Same scoping as the task list: employees see their own tasks, managers their team's.
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  return res.json({
    success: true,
    task
  });
});

// POST /api/tasks (Manager and Owner only)
router.post('/', requireRole(['owner', 'manager']), async (req, res) => {
  const { title, description, type, assignedTo, deadline, urgency, clientId } = req.body;

  if (!title || !type || !assignedTo || !deadline) {
    return res.status(400).json({
      success: false,
      message: 'Required fields missing. Title, type, assignedTo, and deadline are required.'
    });
  }

  const invalid = validateTaskFields({ title, type, deadline, urgency: urgency || 'medium' });
  if (invalid) {
    return res.status(400).json({ success: false, message: invalid });
  }

  // Verify assigned employee exists
  const clientError = await checkClient(clientId);
  if (clientError) {
    return res.status(400).json({ success: false, message: clientError });
  }

  const employee = await getAssignableEmployee(assignedTo);
  if (!employee) {
    return res.status(400).json({ success: false, message: 'Choose an active employee to assign this task to.' });
  }

  const newTask = await db.createTask({
    title,
    description,
    type,
    assignedTo,
    deadline,
    urgency: urgency || 'medium',
    clientId: clientId || null,
    managerId: req.user.role === 'manager' ? req.user.id : (employee.managerId || req.user.id)
  }, req.user);

  return res.status(201).json({
    success: true,
    message: 'Task created successfully.',
    task: newTask
  });
});

// POST /api/tasks/bulk (Manager and Owner): create up to 50 tasks at once.
// Body: { tasks: [{ title, description, type, assignedTo, deadline, urgency, clientId }], attachFileId? }
// Every row is checked first; if any row is invalid nothing is created.
const BULK_LIMIT = 50;
router.post('/bulk', requireRole(['owner', 'manager']), async (req, res) => {
  const rows = Array.isArray(req.body?.tasks) ? req.body.tasks : null;
  if (!rows || rows.length === 0) {
    return res.status(400).json({ success: false, message: 'Add at least one task.' });
  }
  if (rows.length > BULK_LIMIT) {
    return res.status(400).json({ success: false, message: `You can create up to ${BULK_LIMIT} tasks at a time.` });
  }

  const employees = new Map();
  const clientChecks = new Map();
  const prepared = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || {};
    const fail = (message) => res.status(400).json({ success: false, row: i + 1, message: `Row ${i + 1}: ${message}` });
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    if (!title) return fail('Title is required.');
    if (title.length > 200) return fail('Title is too long (max 200 characters).');
    if (!row.type || !row.assignedTo || !row.deadline) return fail('Type, assignee and deadline are required.');
    if (row.description !== undefined && typeof row.description !== 'string') return fail('Description must be text.');
    if ((row.description || '').length > 20000) return fail('Description is too long.');
    const invalid = validateTaskFields({ title, type: row.type, deadline: row.deadline, urgency: row.urgency || 'medium' });
    if (invalid) return fail(invalid);

    if (!employees.has(row.assignedTo)) employees.set(row.assignedTo, await getAssignableEmployee(row.assignedTo));
    const employee = employees.get(row.assignedTo);
    if (!employee) return fail('Choose an active employee to assign this task to.');

    const clientId = row.clientId || null;
    if (clientId) {
      if (!clientChecks.has(clientId)) clientChecks.set(clientId, await checkClient(clientId));
      if (clientChecks.get(clientId)) return fail(clientChecks.get(clientId));
    }

    prepared.push({
      title,
      description: (row.description || '').trim(),
      type: row.type,
      assignedTo: employee.id,
      assigneeName: employee.name,
      deadline: new Date(row.deadline).toISOString(),
      urgency: row.urgency || 'medium',
      clientId,
      managerId: req.user.role === 'manager' ? req.user.id : (employee.managerId || req.user.id)
    });
  }

  // Optionally attach one uploaded file (e.g. the client's script PDF) to every task.
  let attachment = null;
  if (req.body.attachFileId) {
    const file = await db.getFileById(req.body.attachFileId);
    if (!file) return res.status(400).json({ success: false, message: 'The file to attach was not found.' });
    attachment = { name: file.name, size: formatBytes(file.size), type: file.mimeType, url: `/api/files/${file.id}`, fileId: file.id };
  }

  const clientIds = [...new Set(prepared.map((t) => t.clientId).filter(Boolean))];
  const clientName = clientIds.length === 1 ? (await db.getClientById(clientIds[0]))?.name : null;

  const tasks = await db.createTasksBulk(prepared, req.user, { attachment, clientName });
  return res.status(201).json({
    success: true,
    message: `${tasks.length} task${tasks.length === 1 ? '' : 's'} created.`,
    count: tasks.length,
    tasks
  });
});

const formatBytes = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// PATCH /api/tasks/:id (Edit metadata: Title, description, deadline, urgency, assignee)
router.patch('/:id', requireRole(['owner', 'manager']), async (req, res) => {
  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  // Only task specifications can change here; status moves through the workflow endpoints.
  const allowedUpdates = {};
  for (const field of ['title', 'description', 'type', 'assignedTo', 'deadline', 'urgency']) {
    if (req.body[field] !== undefined) allowedUpdates[field] = req.body[field];
  }
  if (req.body.clientId !== undefined && req.body.clientId !== task.clientId) {
    const clientError = await checkClient(req.body.clientId);
    if (clientError) {
      return res.status(400).json({ success: false, message: clientError });
    }
    allowedUpdates.clientId = req.body.clientId || null;
  }

  const invalid = validateTaskFields(allowedUpdates);
  if (invalid) {
    return res.status(400).json({ success: false, message: invalid });
  }
  let newAssignee = null;
  if (allowedUpdates.assignedTo !== undefined && allowedUpdates.assignedTo !== task.assignedTo) {
    newAssignee = await getAssignableEmployee(allowedUpdates.assignedTo);
    if (!newAssignee) {
      return res.status(400).json({ success: false, message: 'Choose an active employee to assign this task to.' });
    }
  }

  const updatedTask = await db.updateTask(req.params.id, allowedUpdates, req.user, {
    action: newAssignee ? 'TASK_REASSIGNED' : 'TASK_UPDATED',
    message: newAssignee
      ? `${req.user.name} reassigned this task to ${newAssignee.name}.`
      : `${req.user.name} updated task specifications.`
  });

  if (newAssignee) {
    await db.createNotification({
      recipientId: newAssignee.id,
      type: 'TASK_ASSIGNED',
      title: 'New Task Assigned',
      message: `${req.user.name} assigned you "${updatedTask.title}".`,
      taskId: task.id
    });
  }

  return res.json({
    success: true,
    message: 'Task updated successfully.',
    task: updatedTask
  });
});

// DELETE /api/tasks/:id (Owner & creator manager only)
router.delete('/:id', requireRole(['owner', 'manager']), async (req, res) => {
  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }

  if (req.user.role === 'manager' && task.createdBy !== req.user.id && task.managerId !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only delete tasks created by you.' });
  }

  // Review videos live in the Reviews workspace on their own; deleting the
  // task only unlinks them (review_items.task_id is set to NULL).
  await db.deleteTask(req.params.id);
  return res.json({ success: true, message: 'Task removed successfully.' });
});

// -------------------------------------------------------------
// STRICT TASK WORKFLOW LIFECYCLE ENDPOINTS
// -------------------------------------------------------------

// POST /api/tasks/:id/start (Employee starts work)
router.post('/:id/start', async (req, res) => {
  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }

  if (req.user.role === 'employee' && task.assignedTo !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only start tasks assigned to you.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  if (task.status !== 'not_started' && task.status !== 'changes_requested') {
    return res.status(400).json({
      success: false,
      message: `Cannot start task from current status '${task.status}'. Task must be 'not_started' or 'changes_requested'.`
    });
  }

  const updatedTask = await db.updateTask(task.id, {
    status: 'in_progress',
    startedAt: task.startedAt || new Date().toISOString()
  }, req.user, {
    action: 'TASK_STARTED',
    message: `${req.user.name} started working on this task.`
  });

  return res.json({
    success: true,
    message: 'Task is now In Progress.',
    task: updatedTask
  });
});

// POST /api/tasks/:id/submit (Employee shares work for approval)
router.post('/:id/submit', async (req, res) => {
  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }

  if (req.user.role === 'employee' && task.assignedTo !== req.user.id) {
    return res.status(403).json({ success: false, message: 'You can only submit tasks assigned to you.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  if (task.status !== 'in_progress') {
    return res.status(400).json({
      success: false,
      message: `Task must be 'in_progress' to submit for approval. Current status is '${task.status}'.`
    });
  }

  const now = new Date().toISOString();
  const submissionNote = req.body.note || 'Work completed and submitted for review.';

  // Add optional comment if employee provided note
  if (req.body.note) {
    await db.addComment(task.id, { content: req.body.note }, req.user);
  }

  const updatedTask = await db.updateTask(task.id, {
    status: 'shared_for_approval',
    submittedAt: now
  }, req.user, {
    action: 'TASK_SUBMITTED',
    message: `${req.user.name} shared task for approval. Note: "${submissionNote}"`
  });

  // Notify manager
  const reviewerId = task.managerId || task.createdBy;
  if (reviewerId) {
    await db.createNotification({
      recipientId: reviewerId,
      type: 'TASK_SUBMITTED',
      title: 'Task Submitted for Review',
      message: `${req.user.name} submitted "${task.title}" for approval.`,
      taskId: task.id
    });
  }

  return res.json({
    success: true,
    message: 'Task submitted for approval.',
    task: updatedTask
  });
});

// POST /api/tasks/:id/request-changes (Manager / Owner requests changes)
router.post('/:id/request-changes', requireRole(['owner', 'manager']), async (req, res) => {
  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  if (task.status !== 'shared_for_approval') {
    return res.status(400).json({
      success: false,
      message: `Changes can only be requested on tasks in 'shared_for_approval' status. Current is '${task.status}'.`
    });
  }

  const { reason } = req.body;
  if (!reason || !reason.trim()) {
    return res.status(400).json({
      success: false,
      message: 'A clear reason/comment is strictly required when requesting changes.'
    });
  }

  // Add change request comment
  await db.addComment(task.id, {
    content: reason.trim(),
    isChangeRequest: true
  }, req.user);

  const updatedTask = await db.updateTask(task.id, {
    status: 'changes_requested'
  }, req.user, {
    action: 'CHANGES_REQUESTED',
    message: `${req.user.name} requested changes: "${reason.trim()}"`
  });

  // Notify employee
  if (task.assignedTo) {
    await db.createNotification({
      recipientId: task.assignedTo,
      type: 'CHANGES_REQUESTED',
      title: 'Changes Requested',
      message: `${req.user.name} requested changes on "${task.title}": "${reason.trim()}"`,
      taskId: task.id
    });
  }

  return res.json({
    success: true,
    message: 'Changes requested successfully.',
    task: updatedTask
  });
});

// POST /api/tasks/:id/approve (Manager / Owner approves work -> marks FINISHED)
router.post('/:id/approve', requireRole(['owner', 'manager']), async (req, res) => {
  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  if (task.status !== 'shared_for_approval') {
    return res.status(400).json({
      success: false,
      message: `Only tasks in 'shared_for_approval' can be approved. Current status is '${task.status}'.`
    });
  }

  const now = new Date().toISOString();
  const approvalComment = req.body.comment || 'Approved!';

  await db.addComment(task.id, {
    content: `Approval Note: ${approvalComment}`,
    isChangeRequest: false
  }, req.user);

  const updatedTask = await db.updateTask(task.id, {
    status: 'finished',
    approvedAt: now,
    finishedAt: now
  }, req.user, {
    action: 'TASK_APPROVED',
    message: `${req.user.name} approved the submission. Task completed.`
  });

  // Notify assigned employee
  if (task.assignedTo) {
    await db.createNotification({
      recipientId: task.assignedTo,
      type: 'TASK_APPROVED',
      title: 'Task Approved 🎉',
      message: `Your work on "${task.title}" was approved by ${req.user.name}!`,
      taskId: task.id
    });
  }

  return res.json({
    success: true,
    message: 'Task approved and marked finished.',
    task: updatedTask
  });
});

// POST /api/tasks/:id/comments
router.post('/:id/comments', async (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ success: false, message: 'Comment content cannot be empty.' });
  }

  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  const comment = await db.addComment(req.params.id, { content: content.trim() }, req.user);
  if (!comment) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }

  return res.status(201).json({ success: true, comment });
});

// POST /api/tasks/:id/attachments
router.post('/:id/attachments', async (req, res) => {
  const { name, size, type, url } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, message: 'File name is required.' });
  }

  const task = await db.getTaskById(req.params.id);
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }
  if (!(await canAccessTask(req.user, task))) return denyTaskAccess(res);

  // Only allow safe link targets: '#', site-relative paths, or http(s) URLs.
  // Blocks javascript:, data: and similar schemes that would run in the viewer's browser.
  if (url !== undefined && url !== null && url !== '') {
    const isSafeUrl = typeof url === 'string' && (
      url === '#' ||
      (url.startsWith('/') && !url.startsWith('//')) ||
      /^https?:\/\//i.test(url.trim())
    );
    if (!isSafeUrl) {
      return res.status(400).json({ success: false, message: 'Attachment URL must be an http(s) link or a relative path.' });
    }
  }

  const attachment = await db.addAttachment(req.params.id, { name, size, type, url }, req.user);
  if (!attachment) {
    return res.status(404).json({ success: false, message: 'Task not found.' });
  }

  return res.status(201).json({ success: true, attachment });
});

module.exports = router;
