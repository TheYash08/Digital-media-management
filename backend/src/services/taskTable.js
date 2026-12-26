// What the Tasks table does to many tasks at once: change cells, import rows,
// and write a CSV. Each does its work in a handful of queries, however many
// tasks there are.
const crypto = require('crypto');
const { withTransaction } = require('../db/pool');
const fields = require('./taskFields');
const { clientsFor } = require('./importClients');
const calendar = require('./contentCalendar');
const sheets = require('./taskSheets');
const { AGENCY_TZ } = require('./money');
const { toCsv } = require('../utils/csv');

const { bad } = fields;
const TYPES = { video_editing: 'Video editing', graphic_design: 'Graphic design', motion_graphics: 'Motion graphics' };
const URGENCIES = { low: 'Low', medium: 'Medium', high: 'High' };
const STATUSES = { not_started: 'Not started', in_progress: 'In progress', shared_for_approval: 'Needs approval', changes_requested: 'Changes asked', finished: 'Approved' };
const MAX_CHANGE = 200;
const MAX_IMPORT = 1000;

const id = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
const json = (rows) => JSON.stringify(rows);
const s = (n) => (n === 1 ? '' : 's');

// ---------- Checks shared by editing and importing ----------

const day = (v) => {
  const t = typeof v === 'string' ? new Date(v) : null;
  // Postgres keeps far more, but a year like 20261 is a typing mistake.
  if (!t || Number.isNaN(t.getTime()) || t.getFullYear() < 2000 || t.getFullYear() > 2100) throw bad('The due date must be a real date.');
  return t.toISOString();
};
const title = (v) => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!t) throw bad('A task needs a name.');
  if (t.length > 200) throw bad('That name is too long (max 200 characters).');
  return t;
};
const oneOf = (map, what) => (v) => { if (typeof v !== 'string' || !Object.hasOwn(map, v)) throw bad(`Choose ${what} from the list.`); return v; };
const type = oneOf(TYPES, 'the kind of work');
const urgency = oneOf(URGENCIES, 'how urgent it is');
const status = oneOf(STATUSES, 'the status');

// Active people and usable clients, looked up once for the whole request.
const peopleOf = async (client, ids) => new Map((await client.query('SELECT id, name, manager_id FROM users WHERE is_active AND id = ANY($1)', [ids])).rows.map((u) => [u.id, u]));
const clientsOf = async (client, ids) => new Map((await client.query('SELECT id, name, status FROM clients WHERE id = ANY($1)', [ids])).rows.map((c) => [c.id, c]));
const checkPerson = (people, v) => { if (typeof v !== 'string' || !people.has(v)) throw bad('Choose someone on your team.'); return v; };
const checkClient = (clients, v) => {
  const c = typeof v === 'string' ? clients.get(v) : null;
  if (!c) throw bad('That client does not exist.');
  if (c.status === 'archived') throw bad(`${c.name} is archived. Reactivate it to add work.`);
  return v;
};

// ---------- Changing cells ----------

const notify = (client, list) => (list.length ? client.query(
  `INSERT INTO notifications (id, recipient_id, type, title, message, task_id)
   SELECT id, recipient_id, type, title, message, task_id
     FROM json_to_recordset($1) AS x(id text, recipient_id text, type text, title text, message text, task_id text)`, [json(list)]
) : null);
const log = (client, list) => (list.length ? client.query(
  `INSERT INTO task_activity (id, task_id, user_id, user_name, action, message)
   SELECT id, task_id, user_id, user_name, action, message
     FROM json_to_recordset($1) AS x(id text, task_id text, user_id text, user_name text, action text, message text)`, [json(list)]
) : null);

// What each cell holds now, and how a new value is checked. `look` has the people,
// clients and added columns this request is about; `back` is true for undo and
// redo, which may put back what the task really had: nobody, an archived client,
// or "Changes asked".
const same = (a, b) => (a ?? null) === (b ?? null);
const CELLS = {
  title: { read: (t) => t.title, clean: title },
  type: { read: (t) => t.type, clean: type },
  urgency: { read: (t) => t.urgency, clean: urgency },
  deadline: { read: (t) => (t.deadline ? t.deadline.toISOString() : null), clean: day },
  assignedTo: { read: (t) => t.assigned_to, clean: (v, look, back) => (back && v === null ? null : checkPerson(look.people, v)) },
  clientId: { read: (t) => t.client_id, clean: (v, look, back) => (!v ? null : back && typeof v === 'string' && look.clients.has(v) ? v : checkClient(look.clients, v)) },
  status: {
    read: (t) => t.status,
    clean: (v, look, back) => {
      if (status(v) === 'changes_requested' && !back) throw bad('Open the task to ask for changes, so the person knows what to fix.');
      return v;
    }
  }
};
const customCell = (id) => ({
  read: (t) => t.custom[id],
  clean: (v, look) => {
    const field = look.fields.find((f) => f.id === id);
    if (!field) throw bad('That column does not exist any more. Reload the page.', 409);
    return fields.cleanValue(field, v);
  }
});

// Every change made in the table goes through here: one cell, a block that was
// filled, pasted or cleared, the bar for ticked tasks, and undo.
//   rows    [{ id, changes, was }]. `was` is for undo and redo: what the cell must
//           still hold. If it doesn't, somebody changed it since, and it is left alone.
//   strict  true: the first problem stops everything. false: the cells that can be
//           saved are, and the rest come back in `problems`, one by one.
// Owners and Project Leaders may change anything, team members only the added
// columns of their own tasks.
// Returns { ids, done: [{ id, before, after }], problems: [{ id, key, message, code }] }.
const changeRows = (rows, user, { strict = false } = {}) => withTransaction(async (client) => {
  const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!Array.isArray(rows) || !rows.length || rows.some((r) => !isMap(r) || typeof r.id !== 'string')) throw bad('Choose at least one task.');
  if (rows.length > MAX_CHANGE) throw bad(`You can change up to ${MAX_CHANGE} tasks at a time.`);
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw bad('Each task can be in the list once.');
  const lead = user.role !== 'employee';
  const problems = [];

  // The changes, cell by cell.
  const cells = rows.flatMap((r) => {
    if (!isMap(r.changes)) throw bad('There is nothing to change.');
    return Object.entries(r.changes).filter(([, v]) => v !== undefined).flatMap(([key, value]) => {
      const allowed = key === 'custom' || (lead && Object.hasOwn(CELLS, key));
      if (!allowed) {
        const no = bad(lead ? 'That can’t be changed here.' : 'Only the owner or a Project Leader can change that.', lead ? 400 : 403);
        if (strict || (lead && !Object.hasOwn(CELLS, key))) throw no;
        problems.push({ id: r.id, key, message: no.message });
        return [];
      }
      const back = isMap(r.was) && Object.hasOwn(r.was, key);
      if (key !== 'custom') return [{ id: r.id, key, cell: CELLS[key], value, back, was: back ? r.was[key] : undefined }];
      if (!isMap(value)) throw bad('Those values could not be read.');
      const was = back && isMap(r.was.custom) ? r.was.custom : null;
      return Object.entries(value).map(([id, v]) => ({ id: r.id, key: id, custom: true, cell: customCell(id), value: v, back: !!was, was: was && Object.hasOwn(was, id) ? was[id] : null }));
    });
  });
  if (!cells.length && !problems.length) throw bad('There is nothing to change.');

  // Locked in one fixed order, so two people changing overlapping tasks wait for
  // each other instead of getting stuck.
  const { rows: tasks } = await client.query(
    'SELECT id, title, type, urgency, status, deadline, assigned_to, client_id, custom FROM tasks WHERE id = ANY($1) ORDER BY id FOR UPDATE', [rows.map((r) => r.id)]
  );
  if (!tasks.length) throw bad('Those tasks are not there any more.', 404);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const asked = (key) => [...new Set(cells.filter((c) => !c.custom && c.key === key && typeof c.value === 'string' && c.value).map((c) => c.value))];
  const [who, which, custom] = [asked('assignedTo'), asked('clientId'), cells.some((c) => c.custom)];
  const look = {
    people: who.length ? await peopleOf(client, who) : new Map(),
    clients: which.length ? await clientsOf(client, which) : new Map(),
    fields: custom ? await fields.list(client) : []
  };

  const plan = new Map(); // id -> { before, after, back }
  for (const c of cells) {
    const t = byId.get(c.id);
    try {
      if (!t) { if (strict) continue; throw bad('This task is not there any more.', 404); }
      if (!lead && t.assigned_to !== user.id) throw bad('You do not have access to this task.', 403);
      const value = c.cell.clean(c.value, look, c.back);
      const now = c.cell.read(t);
      if (c.back) {
        const was = c.key === 'deadline' && typeof c.was === 'string' && !Number.isNaN(Date.parse(c.was)) ? new Date(c.was).toISOString() : c.was;
        if (!same(now, was)) throw Object.assign(bad('Somebody changed it since, so it was left as it is.', 409), { code: 'NEWER' });
      }
      if (same(now, value)) continue;
      const p = plan.get(c.id) || { before: {}, after: {}, back: false };
      if (c.custom) { (p.before.custom ||= {})[c.key] = now ?? null; (p.after.custom ||= {})[c.key] = value; } else { p.before[c.key] = now; p.after[c.key] = value; }
      p.back ||= c.back;
      plan.set(c.id, p);
    } catch (err) {
      if (strict || !err.expected) throw err;
      problems.push({ id: c.id, key: c.key, message: err.message, ...(err.code && { code: err.code }) });
    }
  }
  const ids = tasks.map((t) => t.id);
  if (!plan.size) return { ids, done: [], problems };

  await client.query(
    `UPDATE tasks t SET
       title = COALESCE(x.title, t.title), type = COALESCE(x.type, t.type), urgency = COALESCE(x.urgency, t.urgency), deadline = COALESCE(x.deadline, t.deadline),
       assigned_to = CASE WHEN x.new_person THEN x.assigned_to ELSE t.assigned_to END,
       client_id = CASE WHEN x.new_client THEN x.client_id ELSE t.client_id END,
       custom = (t.custom || x.put) - ARRAY(SELECT jsonb_array_elements_text(x.clear)),
       status = COALESCE(x.status, t.status),
       started_at = CASE WHEN x.status IS NULL THEN t.started_at WHEN x.status = 'not_started' THEN NULL ELSE COALESCE(t.started_at, NOW()) END,
       submitted_at = CASE WHEN x.status IS NULL OR x.status = 'finished' THEN t.submitted_at WHEN x.status = 'shared_for_approval' THEN NOW() END,
       -- Pay for freelancers goes by finished_at. Undo gives a task back the day it had.
       approved_at = CASE WHEN x.status IS NULL THEN t.approved_at WHEN x.status = 'finished' THEN COALESCE(CASE WHEN x.back THEN t.last_finished_at END, NOW()) END,
       finished_at = CASE WHEN x.status IS NULL THEN t.finished_at WHEN x.status = 'finished' THEN COALESCE(CASE WHEN x.back THEN t.last_finished_at END, NOW()) END,
       last_finished_at = CASE WHEN x.status IS NOT NULL AND t.status = 'finished' THEN COALESCE(t.finished_at, t.approved_at) ELSE t.last_finished_at END
      FROM jsonb_to_recordset($1::jsonb) AS x(id text, title text, type text, urgency text, deadline timestamptz, new_person boolean, assigned_to text,
           new_client boolean, client_id text, status text, back boolean, put jsonb, clear jsonb)
     WHERE t.id = x.id`,
    [json([...plan].map(([taskId, { after, back }]) => {
      const values = Object.entries(after.custom || {});
      return {
        id: taskId, title: after.title, type: after.type, urgency: after.urgency, deadline: after.deadline, status: after.status, back,
        new_person: after.assignedTo !== undefined, assigned_to: after.assignedTo ?? null, new_client: after.clientId !== undefined, client_id: after.clientId ?? null,
        put: Object.fromEntries(values.filter(([, v]) => v !== null)), clear: values.filter(([, v]) => v === null).map(([k]) => k)
      };
    }))]
  );
  const approved = [...plan].filter(([, p]) => p.after.status === 'finished').map(([taskId]) => taskId);
  if (approved.length) await calendar.taskApproved(approved, client);

  // The history and the notifications people would get from doing it one by one,
  // but only one notification each. Undo and redo tell nobody again.
  const said = [];
  const given = new Map(); // person -> tasks
  const passed = new Map();
  const put = (map, key, t) => map.set(key, [...(map.get(key) || []), t]);
  for (const [taskId, { after, back }] of plan) {
    const t = { ...byId.get(taskId), title: after.title || byId.get(taskId).title };
    const say = (action, message) => said.push({ id: id('act'), task_id: taskId, user_id: user.id, user_name: user.name, action, message });
    if (after.status) {
      say(after.status === 'finished' ? 'TASK_APPROVED' : 'TASK_UPDATED', `${user.name} moved this task to ${STATUSES[after.status]}.`);
      if (after.status === 'finished' && !back) put(passed, t.assigned_to, t);
    }
    if (after.assignedTo !== undefined) {
      say('TASK_REASSIGNED', after.assignedTo ? `${user.name} reassigned this task to ${look.people.get(after.assignedTo).name}.` : `${user.name} took this task off its person.`);
      if (!back) put(given, after.assignedTo, t);
    }
    if (Object.keys(after).some((k) => !['status', 'assignedTo'].includes(k))) say('TASK_UPDATED', `${user.name} updated this task.`);
  }
  await log(client, said);
  const news = [];
  const tell = (recipient, kind, list, heading, one, many) => {
    if (!recipient || recipient === user.id) return;
    news.push({ id: id('notif'), recipient_id: recipient, type: kind, title: heading, message: list.length === 1 ? one : many, task_id: list[0].id });
  };
  given.forEach((list, person) => tell(person, 'TASK_ASSIGNED', list, 'New Task Assigned', `${user.name} assigned you "${list[0].title}".`, `${user.name} assigned you ${list.length} tasks, starting with "${list[0].title}".`));
  passed.forEach((list, person) => tell(person, 'TASK_APPROVED', list, 'Task Approved 🎉', `Your work on "${list[0].title}" was approved by ${user.name}!`, `${user.name} approved ${list.length} of your tasks, starting with "${list[0].title}".`));
  await notify(client, news);
  return { ids, done: [...plan].map(([taskId, { before, after }]) => ({ id: taskId, before, after })), problems };
});

// The same changes on every task in `ids`; all or nothing. Tasks that are gone
// are passed over.
const change = (ids, changes, user) => {
  if (!Array.isArray(ids) || !ids.length || ids.some((x) => typeof x !== 'string')) throw bad('Choose at least one task.');
  const wanted = [...new Set(ids)];
  if (changes?.title !== undefined && wanted.length > 1) throw bad('Names are changed one at a time.');
  return changeRows(wanted.map((taskId) => ({ id: taskId, changes })), user, { strict: true });
};

// ---------- Adding many ----------

// Writes checked rows with one query per table.
//   attachment   one file to put on every task (the script PDF)
//   note         what the history says, before the person's name
const insertMany = async (client, tasks, user, { attachment = null, clientName = null, note = 'Task created in a batch and assigned to' } = {}) => {
  const now = Date.now();
  const rows = tasks.map((t, i) => ({
    id: id('task'), title: t.title, description: t.description || '', type: t.type, created_by: user.id, manager_id: t.managerId || user.id,
    assigned_to: t.assignedTo, status: t.status || 'not_started', urgency: t.urgency || 'medium', deadline: t.deadline, client_id: t.clientId || null,
    custom: t.custom || {},
    // A moment apart, so lists show them in the order they were given.
    created_at: new Date(now - i).toISOString(), assignee: t.assigneeName
  }));
  await client.query(
    `INSERT INTO tasks (id, title, description, type, created_by, manager_id, assigned_to, status, urgency, deadline, client_id, custom, created_at,
                        started_at, submitted_at, approved_at, finished_at)
     SELECT id, title, description, type, created_by, manager_id, assigned_to, status, urgency, deadline, client_id, custom, created_at,
            CASE WHEN status <> 'not_started' THEN created_at END, CASE WHEN status = 'shared_for_approval' THEN created_at END,
            -- Old work that is brought in as approved counts for the month it was due, not for this one.
            CASE WHEN status = 'finished' THEN LEAST(deadline, created_at) END, CASE WHEN status = 'finished' THEN LEAST(deadline, created_at) END
       FROM json_to_recordset($1) AS x(id text, title text, description text, type text, created_by text, manager_id text, assigned_to text,
            status text, urgency text, deadline timestamptz, client_id text, custom jsonb, created_at timestamptz)`, [json(rows)]
  );
  await log(client, rows.map((t) => ({ id: id('act'), task_id: t.id, user_id: user.id, user_name: user.name, action: 'TASK_CREATED', message: `${note} ${t.assignee || 'employee'}.` })));
  if (attachment) {
    await client.query(
      `INSERT INTO task_attachments (id, task_id, name, size, type, url, uploaded_by, file_id)
       SELECT x.id, x.task_id, $2, $3, $4, $5, $6, $7 FROM json_to_recordset($1) AS x(id text, task_id text)`,
      [json(rows.map((t) => ({ id: id('att'), task_id: t.id }))), attachment.name, attachment.size || '', attachment.type || '', attachment.url, user.name, attachment.fileId || null]
    );
  }
  // One notification each, however many tasks they got. Work that is already done needs none.
  const by = new Map();
  rows.forEach((t) => { if (t.assigned_to !== user.id && t.status !== 'finished') by.set(t.assigned_to, [...(by.get(t.assigned_to) || []), t]); });
  const forClient = clientName ? ` for ${clientName}` : '';
  await notify(client, [...by].map(([who, list]) => ({
    id: id('notif'), recipient_id: who, type: 'TASK_ASSIGNED', task_id: list[0].id,
    title: list.length === 1 ? 'New Task Assigned' : `${list.length} New Tasks Assigned`,
    message: list.length === 1 ? `${user.name} assigned you "${list[0].title}"${forClient}.`
      : `${user.name} assigned you ${list.length} tasks${forClient}, starting with "${list[0].title}".`
  })));
  return rows.map((t) => t.id);
};

// Rows from a spreadsheet, already matched to Velnox's fields by the browser.
//   rows        [{ title, description, type, assignedTo, deadline, urgency, status, clientId | clientName, custom }]
//   newFields   [{ key, name, type }]: columns to add; rows use the key in `custom`
//   sheet       the sheet they are added in, which then shows the new columns
//   newClients  true: names in clientName that don't exist yet become clients (owner)
// Everything is checked first. If a row is wrong, nothing at all is added.
const importRows = (body, user) => withTransaction(async (client) => {
  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (!rows.length) throw bad('There are no rows to add.');
  if (rows.length > MAX_IMPORT) throw bad(`You can add up to ${MAX_IMPORT} tasks at a time. Split the file in two.`);
  if (rows.some((r) => !r || typeof r !== 'object')) throw bad('Those rows could not be read.');
  const text = (list) => [...new Set(list.filter((v) => typeof v === 'string' && v))];

  const people = await peopleOf(client, text(rows.map((r) => r.assignedTo)));
  const clients = await clientsFor(client, rows, { newClients: !!body.newClients, user });

  // Columns: the new ones first, so rows can use them.
  const keys = new Map();
  const wantedFields = Array.isArray(body.newFields) ? body.newFields : [];
  if (wantedFields.length > 30) throw bad('That is too many new columns.');
  for (const f of wantedFields) {
    const made = await fields.create({ name: f?.name, type: f?.type }, client);
    keys.set(String(f.key), made.id);
  }
  await sheets.show(body.sheet, [...keys.values()], client);
  const known = await fields.list(client);
  const byId = new Map(known.map((f) => [f.id, f]));

  // A dropdown learns the choices the file brings.
  const learned = new Set();
  for (const r of rows) {
    for (const [key, value] of Object.entries(r.custom && typeof r.custom === 'object' ? r.custom : {})) {
      const f = byId.get(keys.get(key) || key);
      const v = typeof value === 'string' ? value.trim().slice(0, 60) : '';
      if (f?.type === 'select' && v && !f.options.some((o) => o.toLowerCase() === v.toLowerCase())) {
        f.options.push(v);
        learned.add(f);
        if (f.options.length > fields.MAX_OPTIONS) throw bad(`“${f.name}” would get more than ${fields.MAX_OPTIONS} choices. Bring it in as text instead.`);
      }
    }
  }
  for (const f of learned) await fields.update(f.id, { options: f.options }, client);

  const problems = [];
  const ready = [];
  rows.forEach((r, i) => {
    try {
      const custom = {};
      for (const [key, value] of Object.entries(r.custom && typeof r.custom === 'object' ? r.custom : {})) {
        const f = byId.get(keys.get(key) || key);
        if (!f) throw bad('One of the columns does not exist any more.');
        const v = fields.cleanValue(f, typeof value === 'string' && f.type === 'select' ? value.trim().slice(0, 60) : value);
        if (v !== null) custom[f.id] = v;
      }
      if (r.description !== undefined && r.description !== null && (typeof r.description !== 'string' || r.description.length > 20000)) throw bad('The brief is too long (max 20,000 characters).');
      const person = people.get(checkPerson(people, r.assignedTo));
      ready.push({
        title: title(r.title), description: (r.description || '').trim(), type: type(r.type), urgency: urgency(r.urgency || 'medium'),
        status: status(r.status || 'not_started'), deadline: day(r.deadline), clientId: clients.of(r),
        assignedTo: person.id, assigneeName: person.name, managerId: user.role === 'manager' ? user.id : (person.manager_id || user.id), custom
      });
    } catch (err) {
      if (!err.expected) throw err;
      problems.push({ row: i + 1, message: err.message });
    }
  });
  if (problems.length) {
    throw Object.assign(bad(`${problems.length} row${s(problems.length)} can’t be added. Row ${problems[0].row}: ${problems[0].message}`), { problems: problems.slice(0, 50) });
  }
  const ids = await insertMany(client, ready, user, { note: 'Task imported and assigned to' });
  return { count: ids.length, clients: clients.added, fields: keys.size };
});

// ---------- CSV ----------

const csv = async (tasks, people) => {
  const extra = await fields.list();
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: AGENCY_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const on = (v) => (v ? date.format(new Date(v)) : '');
  return toCsv([
    ['Task', 'Assignee', 'Status', 'Due date', 'Client', 'Kind of work', 'Urgency', 'Brief', 'Added', 'Approved', ...extra.map((f) => f.name)],
    ...tasks.map((t) => [
      t.title, people.get(t.assignedTo) || '', STATUSES[t.status], on(t.deadline), t.clientName || '', TYPES[t.type], URGENCIES[t.urgency],
      t.description, on(t.createdAt), on(t.finishedAt), ...extra.map((f) => t.custom?.[f.id] ?? '')
    ])
  ]);
};

module.exports = { change, changeRows, insertMany, importRows, csv, MAX_CHANGE, MAX_IMPORT };
