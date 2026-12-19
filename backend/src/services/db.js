const crypto = require('crypto');
const { pool, query, withTransaction } = require('../db/pool');
const { seedUsers, seedTasks, seedNotifications } = require('../models/seedData');

// Data access layer backed by PostgreSQL (Neon).
// Every method is async and returns plain objects in the same camelCase shape the
// API has always returned, so routes and the frontend don't need to know about SQL.

const newId = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

// ---------- Row mappers ----------

const toUser = (r) => r && ({
  id: r.id,
  name: r.name,
  email: r.email,
  passwordHash: r.password_hash,
  role: r.role,
  department: r.department,
  managerId: r.manager_id,
  avatarUrl: r.avatar_url,
  title: r.title,
  isActive: r.is_active,
  createdAt: r.created_at
});

const toTask = (r) => r && ({
  id: r.id,
  title: r.title,
  description: r.description,
  type: r.type,
  createdBy: r.created_by,
  managerId: r.manager_id,
  assignedTo: r.assigned_to,
  clientId: r.client_id || null,
  clientName: r.client_name || null,
  status: r.status,
  urgency: r.urgency,
  deadline: r.deadline,
  createdAt: r.created_at,
  startedAt: r.started_at,
  submittedAt: r.submitted_at,
  approvedAt: r.approved_at,
  finishedAt: r.finished_at,
  ...(r.comments !== undefined && {
    attachments: r.attachments || [],
    comments: r.comments || [],
    activity: r.activity || []
  }),
  // List rows carry counts instead of the full comment/attachment arrays.
  ...(r.comment_count !== undefined && {
    commentCount: r.comment_count,
    attachmentCount: r.attachment_count
  })
});

const toClient = (r) => r && ({
  id: r.id,
  name: r.name,
  industry: r.industry,
  contactName: r.contact_name,
  contactEmail: r.contact_email,
  contactPhone: r.contact_phone,
  website: r.website,
  socials: r.socials || {},
  notes: r.notes,
  status: r.status,
  monthlyTarget: r.monthly_target || 0,
  freeRevisions: r.free_revisions ?? null,
  revisionFee: r.revision_fee || '',
  createdBy: r.created_by,
  createdAt: r.created_at
});

// Months are counted in the agency's time zone, so "this month" matches the owner's calendar.
const AGENCY_TZ = /^[A-Za-z_]+\/[A-Za-z_]+$/.test(process.env.AGENCY_TIMEZONE || '') ? process.env.AGENCY_TIMEZONE : 'Asia/Kolkata';
const MONTH_START = `(date_trunc('month', NOW() AT TIME ZONE '${AGENCY_TZ}') AT TIME ZONE '${AGENCY_TZ}')`;
// Add the month in local time: adding it to a UTC instant goes wrong when the
// previous month is shorter (1 Dec IST = 30 Nov UTC, and 30 Nov + 1 month = 30 Dec).
const MONTH_END = `((date_trunc('month', NOW() AT TIME ZONE '${AGENCY_TZ}') + INTERVAL '1 month') AT TIME ZONE '${AGENCY_TZ}')`;

// Work numbers for each client, computed from its linked tasks.
const CLIENT_STATS = `
  SELECT cl.*,
    COUNT(t.id)::int AS total_tasks,
    COUNT(t.id) FILTER (WHERE t.status <> 'finished')::int AS active_tasks,
    COUNT(t.id) FILTER (WHERE t.status = 'shared_for_approval')::int AS review_tasks,
    COUNT(t.id) FILTER (WHERE t.status = 'finished')::int AS finished_tasks,
    COUNT(t.id) FILTER (WHERE t.status <> 'finished' AND t.deadline < NOW())::int AS overdue_tasks,
    MIN(t.deadline) FILTER (WHERE t.status <> 'finished' AND t.deadline >= NOW()) AS next_deadline,
    -- This calendar month (agency time zone): what was delivered, and what is planned.
    COUNT(t.id) FILTER (WHERE t.status = 'finished'
      AND COALESCE(t.finished_at, t.approved_at) >= ${MONTH_START})::int AS month_delivered,
    COUNT(t.id) FILTER (WHERE t.deadline >= ${MONTH_START}
      AND t.deadline < ${MONTH_END})::int AS month_planned,
    COUNT(t.id) FILTER (WHERE t.status <> 'finished' AND t.deadline >= ${MONTH_START}
      AND t.deadline < ${MONTH_END})::int AS month_open,
    COALESCE((
      SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'title', u.title,
                                        'avatarUrl', u.avatar_url, 'department', u.department,
                                        'activeTasks', w.active, 'totalTasks', w.total)
                      ORDER BY w.active DESC, u.name)
      FROM (SELECT t2.assigned_to AS uid,
                   COUNT(*) FILTER (WHERE t2.status <> 'finished') AS active,
                   COUNT(*) AS total
            FROM tasks t2 WHERE t2.client_id = cl.id AND t2.assigned_to IS NOT NULL
            GROUP BY t2.assigned_to) w
      JOIN users u ON u.id = w.uid
    ), '[]'::json) AS team
  FROM clients cl
  LEFT JOIN tasks t ON t.client_id = cl.id`;

const toClientWithStats = (r) => r && ({
  ...toClient(r),
  stats: {
    total: r.total_tasks,
    active: r.active_tasks,
    inReview: r.review_tasks,
    finished: r.finished_tasks,
    overdue: r.overdue_tasks,
    nextDeadline: r.next_deadline
  },
  month: {
    target: r.monthly_target || 0,
    delivered: r.month_delivered || 0,
    planned: r.month_planned || 0,
    open: r.month_open || 0
  },
  team: r.team || []
});

// Client fields a caller may set (camelCase -> column).
const CLIENT_COLUMNS = {
  name: 'name',
  industry: 'industry',
  contactName: 'contact_name',
  contactEmail: 'contact_email',
  contactPhone: 'contact_phone',
  website: 'website',
  socials: 'socials',
  notes: 'notes',
  status: 'status',
  monthlyTarget: 'monthly_target',
  freeRevisions: 'free_revisions',
  revisionFee: 'revision_fee'
};

const clientNameTaken = (err) => {
  if (err.code !== '23505') return err;
  const e = new Error('A client with this name already exists.');
  e.code = 'CLIENT_NAME_TAKEN';
  return e;
};

// Files with the client and task they belong to.
const FILE_SELECT = `f.*, c.name AS client_name, t.title AS task_title, t.assigned_to AS task_assigned_to
  FROM files f LEFT JOIN clients c ON c.id = f.client_id LEFT JOIN tasks t ON t.id = f.task_id`;

const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

const toFile = (r) => r && ({
  id: r.id,
  clientId: r.client_id,
  name: r.name,
  size: Number(r.size),
  mimeType: r.mime_type,
  storageKey: r.storage_key,
  storageUrl: r.storage_url,
  uploadedBy: r.uploaded_by,
  uploadedByName: r.uploaded_by_name,
  uploadedAt: r.uploaded_at,
  kind: r.kind || 'upload',
  linkUrl: r.link_url || null,
  category: r.category || 'other',
  taskId: r.task_id || null,
  clientName: r.client_name || null,
  taskTitle: r.task_title || null,
  taskAssignedTo: r.task_assigned_to || null
});

const toComment = (r) => ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  userRole: r.user_role,
  content: r.content,
  isChangeRequest: r.is_change_request,
  createdAt: r.created_at
});

const toAttachment = (r) => ({
  id: r.id,
  name: r.name,
  size: r.size,
  type: r.type,
  url: r.url,
  uploadedBy: r.uploaded_by,
  uploadedAt: r.uploaded_at
});

const toNotification = (r) => ({
  id: r.id,
  recipientId: r.recipient_id,
  type: r.type,
  title: r.title,
  message: r.message,
  taskId: r.task_id,
  link: r.link || null,
  read: r.read,
  createdAt: r.created_at
});

// Task with its comments, attachments and activity nested as JSON arrays.
const CLIENT_NAME = '(SELECT cl.name FROM clients cl WHERE cl.id = t.client_id) AS client_name';

const TASK_WITH_DETAILS = `
  SELECT t.*, ${CLIENT_NAME},
    COALESCE((SELECT json_agg(json_build_object(
        'id', c.id, 'userId', c.user_id, 'userName', c.user_name, 'userRole', c.user_role,
        'content', c.content, 'isChangeRequest', c.is_change_request, 'createdAt', c.created_at
      ) ORDER BY c.created_at, c.id) FROM task_comments c WHERE c.task_id = t.id), '[]'::json) AS comments,
    COALESCE((SELECT json_agg(json_build_object(
        'id', a.id, 'name', a.name, 'size', a.size, 'type', a.type, 'url', a.url,
        'uploadedBy', a.uploaded_by, 'uploadedAt', a.uploaded_at, 'fileId', a.file_id
      ) ORDER BY a.uploaded_at, a.id) FROM task_attachments a WHERE a.task_id = t.id), '[]'::json) AS attachments,
    COALESCE((SELECT json_agg(json_build_object(
        'id', act.id, 'userId', act.user_id, 'userName', act.user_name, 'action', act.action,
        'message', act.message, 'timestamp', act.occurred_at
      ) ORDER BY act.occurred_at, act.id) FROM task_activity act WHERE act.task_id = t.id), '[]'::json) AS activity
  FROM tasks t`;

// Columns a caller may change through updateTask (camelCase -> column).
const TASK_UPDATABLE = {
  title: 'title',
  description: 'description',
  type: 'type',
  assignedTo: 'assigned_to',
  managerId: 'manager_id',
  clientId: 'client_id',
  status: 'status',
  urgency: 'urgency',
  deadline: 'deadline',
  startedAt: 'started_at',
  submittedAt: 'submitted_at',
  approvedAt: 'approved_at',
  finishedAt: 'finished_at'
};

// ---------- Internal helpers that take a client (or the pool) ----------

const insertActivity = (q, taskId, user, action, message) =>
  q.query(
    `INSERT INTO task_activity (id, task_id, user_id, user_name, action, message)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [newId('act'), taskId, user ? user.id : 'system', user ? user.name : 'System', action, message]
  );

const insertNotification = async (q, data) => {
  const { rows } = await q.query(
    `INSERT INTO notifications (id, recipient_id, type, title, message, task_id, link)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [newId('notif'), data.recipientId, data.type || 'TASK_UPDATE', data.title, data.message, data.taskId || null,
     data.link || null]
  );
  return toNotification(rows[0]);
};

const fetchTask = async (q, id) => {
  const { rows } = await q.query(`${TASK_WITH_DETAILS} WHERE t.id = $1`, [id]);
  return toTask(rows[0]) || null;
};

// WHERE clauses for task lists: who may see what, then the filters.
// Adds its values to `params` and returns the conditions.
const taskWhere = (filter, params) => {
  const where = [];
  const p = (value) => { params.push(value); return `$${params.length}`; };
  if (filter.role === 'employee' && filter.userId) {
    where.push(`t.assigned_to = ${p(filter.userId)}`);
  } else if (filter.role === 'manager' && filter.userId) {
    const me = p(filter.userId);
    where.push(`(t.manager_id = ${me} OR t.created_by = ${me}
                 OR t.assigned_to IN (SELECT id FROM users WHERE manager_id = ${me}))`);
  }
  if (filter.status) where.push(`LOWER(t.status) = LOWER(${p(filter.status)})`);
  if (filter.urgency) where.push(`LOWER(t.urgency) = LOWER(${p(filter.urgency)})`);
  if (filter.type) where.push(`LOWER(t.type) = LOWER(${p(filter.type)})`);
  if (filter.assignedTo) where.push(`t.assigned_to = ${p(filter.assignedTo)}`);
  if (filter.managerId) where.push(`t.manager_id = ${p(filter.managerId)}`);
  if (filter.clientId === 'none') where.push('t.client_id IS NULL');
  else if (filter.clientId) where.push(`t.client_id = ${p(filter.clientId)}`);
  if (filter.search) {
    const s = p(filter.search.toLowerCase());
    where.push(`(POSITION(${s} IN LOWER(t.title)) > 0 OR POSITION(${s} IN LOWER(t.description)) > 0)`);
  }
  // One calendar day in the viewer's time zone, sent as an ISO range.
  if (filter.dateFrom && filter.dateTo) {
    const col = filter.dateBy === 'added' ? 't.created_at' : 't.deadline';
    where.push(`${col} >= ${p(filter.dateFrom)} AND ${col} < ${p(filter.dateTo)}`);
  }
  return where;
};

// ---------- Public API ----------

const db = {
  // Users
  async getUsers(filter = {}) {
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
    if (filter.role) add('role = ?', filter.role);
    if (filter.managerId) add('manager_id = ?', filter.managerId);
    if (filter.department) add('department = ?', filter.department);
    if (filter.isActive !== undefined) add('is_active = ?', filter.isActive);

    const { rows } = await query(
      `SELECT * FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, name, id`,
      params
    );
    return rows.map(toUser);
  },

  async getUserById(id) {
    if (!id) return null;
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
    return toUser(rows[0]) || null;
  },

  async getUserByIdOrEmail(identifier) {
    if (!identifier) return null;
    const clean = identifier.trim().toLowerCase();
    const { rows } = await query(
      'SELECT * FROM users WHERE LOWER(id) = $1 OR LOWER(email) = $1 LIMIT 1',
      [clean]
    );
    return toUser(rows[0]) || null;
  },

  // Creates a manager or employee. If the email belongs to a removed (inactive)
  // member, that account is brought back with the new details instead.
  // Throws an error with code 'EMAIL_TAKEN' if an active member already uses it.
  async createUser({ name, email, passwordHash, role, department, managerId, title, avatarUrl }) {
    return withTransaction(async (client) => {
      const { rows: existing } = await client.query(
        'SELECT id, is_active FROM users WHERE LOWER(email) = LOWER($1) FOR UPDATE',
        [email]
      );
      if (existing[0]?.is_active) {
        const err = new Error('An account with this email already exists.');
        err.code = 'EMAIL_TAKEN';
        throw err;
      }

      const values = [name, email, passwordHash, role, department || null, managerId || null, title || null, avatarUrl || null];
      const { rows } = existing[0]
        ? await client.query(
            `UPDATE users SET name = $1, email = $2, password_hash = $3, role = $4, department = $5,
                    manager_id = $6, title = $7, avatar_url = $8, is_active = TRUE
             WHERE id = $9 RETURNING *`,
            [...values, existing[0].id]
          )
        : await client.query(
            `INSERT INTO users (id, name, email, password_hash, role, department, manager_id, title, avatar_url)
             VALUES ($9, $1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
            [...values, newId(role === 'manager' ? 'user_mgr' : 'user_emp')]
          );
      return toUser(rows[0]);
    });
  },

  // Removes a member by deactivating the account: they can no longer sign in,
  // and their task history stays intact.
  // Removes someone from the team. Anyone who reported to them, and the reviews of
  // their unfinished tasks, move to handoverTo so nothing is left without a lead.
  async deactivateUser(id, handoverTo = null) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        'UPDATE users SET is_active = FALSE WHERE id = $1 AND is_active RETURNING *',
        [id]
      );
      if (!rows[0]) return null;
      let reports = 0;
      let tasks = 0;
      if (handoverTo) {
        reports = (await client.query(
          'UPDATE users SET manager_id = $2 WHERE manager_id = $1 AND is_active', [id, handoverTo]
        )).rowCount;
        tasks = (await client.query(
          "UPDATE tasks SET manager_id = $2 WHERE manager_id = $1 AND status <> 'finished'", [id, handoverTo]
        )).rowCount;
      }
      return { user: toUser(rows[0]), reports, tasks };
    });
  },

  // Tasks. Pass { details: false } to skip comments/attachments/activity.
  // Tasks visible to filter.role/userId, newest first.
  //   details: true      -> each task with its comments, attachments and activity
  //   details: false     -> plain rows
  //   details: 'summary' -> plain rows plus comment/attachment counts (task lists)
  //   limit/offset       -> one page
  async getTasks(filter = {}, { details = true, limit, offset = 0 } = {}) {
    const params = [];
    const where = taskWhere(filter, params);
    const base = details === true
      ? TASK_WITH_DETAILS
      : details === 'summary'
        ? `SELECT t.*, ${CLIENT_NAME},
                  (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = t.id)::int AS comment_count,
                  (SELECT COUNT(*) FROM task_attachments a WHERE a.task_id = t.id)::int AS attachment_count
             FROM tasks t`
        : `SELECT t.*, ${CLIENT_NAME} FROM tasks t`;
    let page = '';
    if (Number.isInteger(limit) && limit > 0) {
      params.push(limit, Math.max(0, offset | 0));
      page = ` LIMIT $${params.length - 1} OFFSET $${params.length}`;
    }
    const { rows } = await query(
      `${base} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.created_at DESC, t.id${page}`,
      params
    );
    return rows.map(toTask);
  },

  // How many tasks match, and how many per status (ignoring the status filter,
  // so the Tasks page tabs show their own counts).
  async countTasks(filter = {}) {
    const params = [];
    const where = taskWhere({ ...filter, status: undefined }, params);
    const { rows } = await query(
      `SELECT t.status, COUNT(*)::int AS n FROM tasks t ${where.length ? 'WHERE ' + where.join(' AND ') : ''} GROUP BY t.status`,
      params
    );
    const byStatus = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    const all = rows.reduce((sum, r) => sum + r.n, 0);
    return { all, byStatus, total: filter.status ? (byStatus[filter.status] || 0) : all };
  },

  // Numbers for the dashboards, computed in the database.
  async taskStats(filter = {}) {
    const params = [];
    const where = taskWhere(filter, params);
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const { rows } = await query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'not_started')::int AS not_started,
              COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
              COUNT(*) FILTER (WHERE status = 'shared_for_approval')::int AS shared_for_approval,
              COUNT(*) FILTER (WHERE status = 'changes_requested')::int AS changes_requested,
              COUNT(*) FILTER (WHERE status = 'finished')::int AS finished,
              COUNT(*) FILTER (WHERE status <> 'finished' AND deadline < NOW())::int AS overdue,
              COUNT(*) FILTER (WHERE status <> 'finished' AND urgency = 'high')::int AS urgent,
              COUNT(*) FILTER (WHERE urgency = 'low')::int AS u_low,
              COUNT(*) FILTER (WHERE urgency = 'medium')::int AS u_medium,
              COUNT(*) FILTER (WHERE urgency = 'high')::int AS u_high,
              COUNT(*) FILTER (WHERE type = 'video_editing')::int AS t_video,
              COUNT(*) FILTER (WHERE type = 'graphic_design')::int AS t_graphic,
              COUNT(*) FILTER (WHERE type = 'motion_graphics')::int AS t_motion
         FROM tasks t ${w}`,
      params
    );
    return rows[0];
  },

  // Per person: total, active, waiting for approval, finished and overdue tasks.
  async workloadByAssignee() {
    const { rows } = await query(
      `SELECT assigned_to,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status <> 'finished')::int AS active,
              COUNT(*) FILTER (WHERE status = 'shared_for_approval')::int AS review,
              COUNT(*) FILTER (WHERE status = 'finished')::int AS completed,
              COUNT(*) FILTER (WHERE status <> 'finished' AND deadline < NOW())::int AS overdue
         FROM tasks GROUP BY assigned_to`
    );
    return new Map(rows.map((r) => [r.assigned_to, r]));
  },

  // The latest activity across the tasks this person can see.
  async recentActivity(filter = {}, limit = 15) {
    const params = [];
    const where = taskWhere(filter, params);
    params.push(limit);
    const { rows } = await query(
      `SELECT act.id, act.user_id, act.user_name, act.action, act.message, act.occurred_at,
              t.id AS task_id, t.title AS task_title
         FROM task_activity act JOIN tasks t ON t.id = act.task_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY act.occurred_at DESC, act.id DESC LIMIT $${params.length}`,
      params
    );
    return rows.map((r) => ({
      id: r.id, userId: r.user_id, userName: r.user_name, action: r.action, message: r.message,
      timestamp: r.occurred_at, taskId: r.task_id, taskTitle: r.task_title
    }));
  },

  async getTaskById(id) {
    return fetchTask(pool, id);
  },

  async createTask(taskData, creatorUser) {
    return withTransaction(async (client) => {
      const id = newId('task');
      await client.query(
        `INSERT INTO tasks (id, title, description, type, created_by, manager_id, assigned_to, urgency, deadline, client_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          id,
          taskData.title,
          taskData.description || '',
          taskData.type || 'video_editing',
          creatorUser.id,
          taskData.managerId || creatorUser.id,
          taskData.assignedTo,
          taskData.urgency || 'medium',
          taskData.deadline,
          taskData.clientId || null
        ]
      );

      const { rows } = await client.query('SELECT name FROM users WHERE id = $1', [taskData.assignedTo]);
      const assigneeName = rows[0]?.name || 'employee';
      await insertActivity(client, id, creatorUser, 'TASK_CREATED', `Task created and assigned to ${assigneeName}.`);

      if (taskData.assignedTo) {
        await insertNotification(client, {
          recipientId: taskData.assignedTo,
          type: 'TASK_ASSIGNED',
          title: 'New Task Assigned',
          message: `${creatorUser.name} assigned you "${taskData.title}".`,
          taskId: id
        });
      }

      return fetchTask(client, id);
    });
  },

  async updateTask(id, updates, user, activityNote = null) {
    return withTransaction(async (client) => {
      const sets = [];
      const params = [];
      for (const [key, column] of Object.entries(TASK_UPDATABLE)) {
        if (updates[key] !== undefined) {
          params.push(updates[key]);
          sets.push(`${column} = $${params.length}`);
        }
      }

      if (sets.length) {
        params.push(id);
        const res = await client.query(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
        if (res.rowCount === 0) return null;
      } else {
        const res = await client.query('SELECT 1 FROM tasks WHERE id = $1', [id]);
        if (res.rowCount === 0) return null;
      }

      if (activityNote) {
        await insertActivity(
          client, id, user,
          activityNote.action || 'TASK_UPDATED',
          activityNote.message || 'Task details updated.'
        );
      }

      return fetchTask(client, id);
    });
  },

  async deleteTask(id) {
    const res = await query('DELETE FROM tasks WHERE id = $1', [id]);
    return res.rowCount > 0;
  },

  // Comments
  async addComment(taskId, commentData, user) {
    return withTransaction(async (client) => {
      const exists = await client.query('SELECT 1 FROM tasks WHERE id = $1', [taskId]);
      if (exists.rowCount === 0) return null;

      const { rows } = await client.query(
        `INSERT INTO task_comments (id, task_id, user_id, user_name, user_role, content, is_change_request)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [newId('com'), taskId, user.id, user.name, user.role, commentData.content, !!commentData.isChangeRequest]
      );

      await insertActivity(
        client, taskId, user,
        commentData.isChangeRequest ? 'CHANGES_REQUESTED' : 'COMMENT_ADDED',
        commentData.isChangeRequest
          ? `${user.name} requested changes: "${commentData.content}"`
          : `${user.name} commented: "${commentData.content}"`
      );

      return toComment(rows[0]);
    });
  },

  // Attachments
  async addAttachment(taskId, fileData, user) {
    return withTransaction(async (client) => {
      const exists = await client.query('SELECT 1 FROM tasks WHERE id = $1', [taskId]);
      if (exists.rowCount === 0) return null;

      const { rows } = await client.query(
        `INSERT INTO task_attachments (id, task_id, name, size, type, url, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
          newId('att'), taskId, fileData.name,
          fileData.size || '1.2 MB',
          fileData.type || 'application/octet-stream',
          fileData.url || '#',
          user.id
        ]
      );

      await insertActivity(client, taskId, user, 'FILE_UPLOADED', `${user.name} uploaded attachment: ${fileData.name}`);
      return toAttachment(rows[0]);
    });
  },

  // Notifications
  async getNotifications(userId) {
    const { rows } = await query(
      'SELECT * FROM notifications WHERE recipient_id = $1 ORDER BY created_at DESC, id',
      [userId]
    );
    return rows.map(toNotification);
  },

  async createNotification(data) {
    return insertNotification(pool, data);
  },

  async markNotificationRead(id, userId) {
    const res = await query('UPDATE notifications SET read = TRUE WHERE id = $1 AND recipient_id = $2', [id, userId]);
    return res.rowCount > 0;
  },

  async markAllNotificationsRead(userId) {
    const res = await query(
      'UPDATE notifications SET read = TRUE WHERE recipient_id = $1 AND read = FALSE',
      [userId]
    );
    return res.rowCount;
  },

  // Replace everything with a dataset ({ users, tasks, notifications }, same shape
  // as the old data.json). Defaults to the built-in demo seed. Runs in one transaction.
  // Creates many tasks in one go: all or nothing. Each assignee gets one notification
  // for the batch instead of one per task. `attachment` (optional) is added to every task.
  async createTasksBulk(tasks, creatorUser, { attachment = null, clientName = null } = {}) {
    return withTransaction(async (client) => {
      const created = [];
      const byAssignee = new Map();

      for (const t of tasks) {
        const id = newId('task');
        await client.query(
          `INSERT INTO tasks (id, title, description, type, created_by, manager_id, assigned_to, urgency, deadline, client_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [id, t.title, t.description || '', t.type, creatorUser.id, t.managerId || creatorUser.id,
           t.assignedTo, t.urgency || 'medium', t.deadline, t.clientId || null]
        );
        await insertActivity(client, id, creatorUser, 'TASK_CREATED', `Task created in a batch and assigned to ${t.assigneeName || 'employee'}.`);
        if (attachment) {
          await client.query(
            `INSERT INTO task_attachments (id, task_id, name, size, type, url, uploaded_by, file_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [newId('att'), id, attachment.name, attachment.size || '', attachment.type || '', attachment.url,
             creatorUser.name, attachment.fileId || null]
          );
        }
        created.push(id);
        if (!byAssignee.has(t.assignedTo)) byAssignee.set(t.assignedTo, []);
        byAssignee.get(t.assignedTo).push({ id, title: t.title });
      }

      for (const [recipientId, list] of byAssignee) {
        const forClient = clientName ? ` for ${clientName}` : '';
        await insertNotification(client, list.length === 1
          ? { recipientId, type: 'TASK_ASSIGNED', title: 'New Task Assigned',
              message: `${creatorUser.name} assigned you "${list[0].title}"${forClient}.`, taskId: list[0].id }
          : { recipientId, type: 'TASK_ASSIGNED', title: `${list.length} New Tasks Assigned`,
              message: `${creatorUser.name} assigned you ${list.length} tasks${forClient}, starting with "${list[0].title}".`,
              taskId: list[0].id });
      }

      const { rows } = await client.query(
        `SELECT t.*, ${CLIENT_NAME} FROM tasks t WHERE t.id = ANY($1) ORDER BY t.deadline, t.created_at`,
        [created]
      );
      return rows.map(toTask);
    });
  },

  // File library. Uploads keep their bytes in the storage service; links point
  // at a file kept elsewhere (Drive, Frame.io...). The row is the record.
  async createFile(data, user = null) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO files (id, client_id, name, size, mime_type, storage_key, storage_url, uploaded_by,
                            uploaded_by_name, kind, link_url, category, task_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [data.id, data.clientId || null, data.name, data.size || 0, data.mimeType || 'application/octet-stream',
         data.storageKey || '', data.storageUrl || null, data.uploadedBy, data.uploadedByName,
         data.kind || 'upload', data.linkUrl || null, data.category || 'other', data.taskId || null]
      );
      const { rows: full } = await client.query(`SELECT ${FILE_SELECT} WHERE f.id = $1`, [rows[0].id]);
      const file = toFile(full[0]);
      // A file added to a task also shows in the task's attachments.
      if (file.taskId) {
        const isLink = file.kind === 'link';
        await client.query(
          `INSERT INTO task_attachments (id, task_id, name, size, type, url, uploaded_by, file_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [newId('att'), file.taskId, file.name, isLink ? 'Link' : formatBytes(file.size),
           isLink ? 'link' : file.mimeType, isLink ? file.linkUrl : `/api/files/${file.id}`,
           user ? user.name : data.uploadedByName, file.id]
        );
        if (user) {
          await insertActivity(client, file.taskId, user, 'FILE_UPLOADED',
            `${user.name} ${isLink ? 'linked' : 'uploaded'} ${file.name}`);
        }
      }
      return file;
    });
  },

  async getFileById(id) {
    const { rows } = await query(`SELECT ${FILE_SELECT} WHERE f.id = $1`, [id]);
    return toFile(rows[0]) || null;
  },

  async getClientFiles(clientId) {
    const { rows } = await query(`SELECT ${FILE_SELECT} WHERE f.client_id = $1 ORDER BY f.uploaded_at DESC`, [clientId]);
    return rows.map(toFile);
  },

  // Every file a person may see. Owners and managers see the whole library;
  // employees see files on their own tasks and files they added.
  async getFilesForUser(user) {
    if (user.role === 'employee') {
      const { rows } = await query(
        `SELECT ${FILE_SELECT}
          WHERE f.uploaded_by = $1
             OR t.assigned_to = $1
             OR EXISTS (SELECT 1 FROM task_attachments a JOIN tasks tt ON tt.id = a.task_id
                         WHERE (a.file_id = f.id OR a.url = '/api/files/' || f.id) AND tt.assigned_to = $1)
          ORDER BY f.uploaded_at DESC`,
        [user.id]
      );
      return rows.map(toFile);
    }
    const { rows } = await query(`SELECT ${FILE_SELECT} ORDER BY f.uploaded_at DESC`);
    return rows.map(toFile);
  },

  // Rename, re-file under another client, or change the category.
  async updateFile(id, changes) {
    const map = { name: 'name', clientId: 'client_id', category: 'category' };
    const sets = [];
    const values = [];
    for (const [key, col] of Object.entries(map)) {
      if (changes[key] !== undefined) {
        values.push(changes[key]);
        sets.push(`${col} = $${values.length}`);
      }
    }
    if (sets.length === 0) return this.getFileById(id);
    values.push(id);
    return withTransaction(async (client) => {
      const { rowCount } = await client.query(`UPDATE files SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
      if (rowCount === 0) return null;
      if (changes.name !== undefined) {
        await client.query('UPDATE task_attachments SET name = $1 WHERE file_id = $2', [changes.name, id]);
      }
      const { rows } = await client.query(`SELECT ${FILE_SELECT} WHERE f.id = $1`, [id]);
      return toFile(rows[0]);
    });
  },

  async deleteFile(id) {
    // Task attachments that point at the file go with it.
    return withTransaction(async (client) => {
      await client.query(`DELETE FROM task_attachments WHERE file_id = $1 OR url = '/api/files/' || $1`, [id]);
      const { rows } = await client.query('DELETE FROM files WHERE id = $1 RETURNING *', [id]);
      return toFile(rows[0]) || null;
    });
  },

  // Whether an employee may open a file: it's on one of their tasks, or they added it.
  async canEmployeeSeeFile(fileId, userId) {
    const { rowCount } = await query(
      `SELECT 1 FROM files f LEFT JOIN tasks t ON t.id = f.task_id
        WHERE f.id = $1 AND (f.uploaded_by = $2 OR t.assigned_to = $2 OR EXISTS (
          SELECT 1 FROM task_attachments a JOIN tasks tt ON tt.id = a.task_id
           WHERE (a.file_id = f.id OR a.url = '/api/files/' || f.id) AND tt.assigned_to = $2))
        LIMIT 1`,
      [fileId, userId]
    );
    return rowCount > 0;
  },

  // Clients
  async getClients() {
    const { rows } = await query(
      `${CLIENT_STATS}
       GROUP BY cl.id
       ORDER BY CASE cl.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, LOWER(cl.name)`
    );
    return rows.map(toClientWithStats);
  },

  async getClientById(id) {
    const { rows } = await query(`${CLIENT_STATS} WHERE cl.id = $1 GROUP BY cl.id`, [id]);
    return toClientWithStats(rows[0]) || null;
  },

  async createClient(data, creatorUser) {
    const id = newId('client');
    const columns = ['id', 'created_by'];
    const params = [id, creatorUser?.id || null];
    for (const [key, column] of Object.entries(CLIENT_COLUMNS)) {
      if (data[key] !== undefined) {
        columns.push(column);
        params.push(key === 'socials' ? JSON.stringify(data[key]) : data[key]);
      }
    }
    const placeholders = params.map((_, i) => `$${i + 1}`).join(', ');
    try {
      await query(`INSERT INTO clients (${columns.join(', ')}) VALUES (${placeholders})`, params);
    } catch (err) {
      throw clientNameTaken(err);
    }
    return this.getClientById(id);
  },

  async updateClient(id, data) {
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(CLIENT_COLUMNS)) {
      if (data[key] !== undefined) {
        params.push(key === 'socials' ? JSON.stringify(data[key]) : data[key]);
        sets.push(`${column} = $${params.length}`);
      }
    }
    if (sets.length) {
      params.push(id);
      try {
        const res = await query(`UPDATE clients SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
        if (res.rowCount === 0) return null;
      } catch (err) {
        throw clientNameTaken(err);
      }
    }
    return this.getClientById(id);
  },

  // Deletes the client. Its tasks stay and just lose the link.
  async deleteClient(id) {
    return withTransaction(async (client) => {
      const unlinked = (await client.query('UPDATE tasks SET client_id = NULL WHERE client_id = $1', [id])).rowCount;
      const res = await client.query('DELETE FROM clients WHERE id = $1', [id]);
      return res.rowCount ? { unlinked } : null;
    });
  },

  async seed(dataset = { users: seedUsers, tasks: seedTasks, notifications: seedNotifications }) {
    const { users = [], tasks = [], notifications = [] } = dataset;

    await withTransaction(async (client) => {
      await client.query(
        // CASCADE also clears the review workspace and anything else that
        // points at these rows: the seed replaces the whole database.
        'TRUNCATE notifications, task_activity, task_attachments, task_comments, tasks, files, clients, users CASCADE'
      );

      for (const u of users) {
        await client.query(
          `INSERT INTO users (id, name, email, password_hash, role, department, manager_id, avatar_url, title, is_active, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, NOW()))`,
          [u.id, u.name, u.email, u.passwordHash, u.role, u.department || null, u.managerId || null,
           u.avatarUrl || null, u.title || null, u.isActive !== false, u.createdAt || null]
        );
      }

      const userIds = new Set(users.map(u => u.id));
      const ref = (id) => (id && userIds.has(id) ? id : null);

      for (const t of tasks) {
        await client.query(
          `INSERT INTO tasks (id, title, description, type, created_by, manager_id, assigned_to, status, urgency,
                              deadline, created_at, started_at, submitted_at, approved_at, finished_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, NOW()), $12, $13, $14, $15)`,
          [t.id, t.title, t.description || '', t.type, ref(t.createdBy), ref(t.managerId), ref(t.assignedTo),
           t.status || 'not_started', t.urgency || 'medium', t.deadline, t.createdAt || null,
           t.startedAt || null, t.submittedAt || null, t.approvedAt || null, t.finishedAt || null]
        );

        for (const c of t.comments || []) {
          await client.query(
            `INSERT INTO task_comments (id, task_id, user_id, user_name, user_role, content, is_change_request, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, NOW()))`,
            [c.id, t.id, c.userId, c.userName, c.userRole, c.content, !!c.isChangeRequest, c.createdAt || null]
          );
        }
        for (const a of t.attachments || []) {
          await client.query(
            `INSERT INTO task_attachments (id, task_id, name, size, type, url, uploaded_by, uploaded_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, NOW()))`,
            [a.id, t.id, a.name, a.size, a.type, a.url || '#', a.uploadedBy, a.uploadedAt || null]
          );
        }
        for (const act of t.activity || []) {
          await client.query(
            `INSERT INTO task_activity (id, task_id, user_id, user_name, action, message, occurred_at)
             VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW()))`,
            [act.id, t.id, act.userId, act.userName, act.action, act.message, act.timestamp || null]
          );
        }
      }

      const taskIds = new Set(tasks.map(t => t.id));
      for (const n of notifications) {
        if (!userIds.has(n.recipientId)) continue;
        await client.query(
          `INSERT INTO notifications (id, recipient_id, type, title, message, task_id, read, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, NOW()))`,
          [n.id, n.recipientId, n.type || 'TASK_UPDATE', n.title, n.message,
           n.taskId && taskIds.has(n.taskId) ? n.taskId : null, !!n.read, n.createdAt || null]
        );
      }
    });

    return { users: users.length, tasks: tasks.length, notifications: notifications.length };
  }
};

module.exports = db;
