// Sheets: saved views of the task list, kept client by client. A sheet shows one
// client's work (or General: work without a client), usually for one month.
// Sheets for a month alone span every client.
// They hold no tasks, so making, changing or deleting one never touches a task.
const crypto = require('crypto');
const { query, withTransaction } = require('../db/pool');
const { AGENCY_TZ, parseMonth } = require('./money');
const { bad } = require('./taskFields');

const BUILT_IN = ['title', 'assignee', 'status', 'due', 'client'];
const MAX_SHEETS = 1000;
const MAX_IN_PLACE = 100;
const MAX_NAME = 40;

const SELECT = 'SELECT s.*, c.name AS client_name FROM task_sheets s LEFT JOIN clients c ON c.id = s.client_id';
// place: where the sheet is kept. A client's id, 'none' for General, 'all' for every client.
const toSheet = (r) => ({
  id: r.id, name: r.name, place: r.client_id || (r.general ? 'none' : 'all'), clientId: r.client_id,
  clientName: r.client_name || null, month: r.month, columns: r.columns
});
const PLACE = "COALESCE(s.client_id, CASE WHEN s.general THEN 'none' ELSE 'all' END)";

// Team members get the sheets with work of theirs in them. A tab for every
// client would also tell them the names of clients they don't work for.
const list = async (user) => {
  const mine = user.role === 'employee';
  const { rows } = await query(
    `${mine ? `WITH mine AS (SELECT DISTINCT client_id, to_char(deadline AT TIME ZONE '${AGENCY_TZ}', 'YYYY-MM') AS month FROM tasks WHERE assigned_to = $1)` : ''}
     ${SELECT} ${mine ? `WHERE EXISTS (SELECT 1 FROM mine m WHERE (s.month IS NULL OR m.month = s.month)
       AND CASE WHEN s.client_id IS NOT NULL THEN m.client_id = s.client_id WHEN s.general THEN m.client_id IS NULL ELSE TRUE END)` : ''}
     ORDER BY s.position, s.created_at, s.id`,
    mine ? [user.id] : []
  );
  return rows.map(toSheet);
};

// The cards: every client with its open work, and General for work without one.
// Days are the agency's: today isn't late yet, and the week ends on Sunday.
// Team members get the clients they have work for, and only their own work is
// counted. Archived clients show while they still have tasks.
const places = async (user) => {
  const mine = user.role === 'employee';
  const { rows } = await query(
    `WITH now_here AS (SELECT date_trunc('day', NOW() AT TIME ZONE '${AGENCY_TZ}') AS today),
          days AS (SELECT today AT TIME ZONE '${AGENCY_TZ}' AS today, (date_trunc('week', today) + INTERVAL '7 days') AT TIME ZONE '${AGENCY_TZ}' AS monday FROM now_here),
          n AS (SELECT t.client_id, COUNT(*)::int AS tasks, COUNT(*) FILTER (WHERE t.status <> 'finished')::int AS open,
                       COUNT(*) FILTER (WHERE t.status <> 'finished' AND t.deadline >= d.today AND t.deadline < d.monday)::int AS this_week,
                       COUNT(*) FILTER (WHERE t.status <> 'finished' AND t.deadline < d.today)::int AS late
                  FROM tasks t CROSS JOIN days d ${mine ? 'WHERE t.assigned_to = $1' : ''} GROUP BY t.client_id)
     SELECT c.id, c.name, c.status, n.* FROM clients c LEFT JOIN n ON n.client_id = c.id
      WHERE ${mine ? 'n.tasks > 0' : "c.status <> 'archived' OR n.tasks > 0"}
     UNION ALL
     SELECT NULL, 'General', 'active', n.* FROM (SELECT 1) one LEFT JOIN n ON n.client_id IS NULL ${mine ? 'WHERE n.tasks > 0' : ''}`,
    mine ? [user.id] : []
  );
  return rows.map((r) => ({ place: r.id || 'none', name: r.name, status: r.status, open: r.open || 0, thisWeek: r.this_week || 0, late: r.late || 0 }));
};

// The sheets as cards: how much is in each, when you last opened it, and its
// first rows for the small picture. With { place }, only that client's, and one
// more with no id for everything the client has.
// Every task is put under the few sheets it can be in, so this reads the tasks
// once, however many sheets there are. Team members only ever see their own work.
const PREVIEW = 9;
const cards = async (user, place) => {
  const mine = user.role === 'employee';
  const params = [user.id];
  const p = (v) => { params.push(v); return `$${params.length}`; };
  const at = place ? p(place) : null;
  const { rows } = await query(
    `WITH kept AS (
       SELECT s.id, s.name, s.client_id, s.general, s.month, s.columns, s.position, s.created_at, ${PLACE} AS place FROM task_sheets s ${at ? `WHERE ${PLACE} = ${at}` : ''}
       ${at ? `UNION ALL SELECT '', '', NULLIF(NULLIF(${at}::text, 'none'), 'all'), ${at}::text = 'none', NULL, '["title","assignee","status","due"]'::jsonb, -1, NULL, ${at}::text` : ''}
     ), work AS (
       SELECT t.id, t.title, t.status, t.deadline, t.created_at, t.assigned_to, COALESCE(t.client_id, 'none') AS place,
              to_char(t.deadline AT TIME ZONE '${AGENCY_TZ}', 'YYYY-MM') AS month
         FROM tasks t WHERE TRUE ${mine ? 'AND t.assigned_to = $1' : ''} ${at ? `AND (${at} = 'all' OR COALESCE(t.client_id, 'none') = ${at})` : ''}
     ), filed AS (
       SELECT w.*, k.key FROM work w CROSS JOIN LATERAL (VALUES (w.place || '|'), (w.place || '|' || w.month), ('all|' || w.month), ('all|')) k(key)
     ), ranked AS (
       SELECT s.id AS sheet, f.title, f.status, f.deadline, f.assigned_to, ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY f.created_at DESC, f.id) AS n
         FROM kept s JOIN filed f ON f.key = s.place || '|' || COALESCE(s.month, '')
     ), sums AS (
       SELECT r.sheet, COUNT(*)::int AS tasks, COUNT(*) FILTER (WHERE r.status <> 'finished')::int AS open,
              json_agg(json_build_object('title', LEFT(r.title, 60), 'status', r.status, 'due', r.deadline, 'assignee', u.name) ORDER BY r.n) FILTER (WHERE r.n <= ${PREVIEW}) AS rows
         FROM ranked r LEFT JOIN users u ON u.id = r.assigned_to AND r.n <= ${PREVIEW} GROUP BY r.sheet
     )
     SELECT k.*, c.name AS client_name, m.tasks, m.open, m.rows, o.opened_at
       FROM kept k LEFT JOIN sums m ON m.sheet = k.id LEFT JOIN clients c ON c.id = k.client_id
       LEFT JOIN sheet_opens o ON o.sheet_id = k.id AND o.user_id = $1
      ${mine ? 'WHERE m.tasks > 0' : ''}
      ORDER BY k.position, k.created_at, k.id`,
    params
  );
  return rows.map((r) => ({ ...toSheet(r), tasks: r.tasks || 0, open: r.open || 0, rows: r.rows || [], openedAt: r.opened_at }));
};

// Remembers that this person opened it. One that was just deleted is no error.
const opened = (id, user) => query(
  `INSERT INTO sheet_opens (sheet_id, user_id) SELECT id, $2 FROM task_sheets WHERE id = $1
   ON CONFLICT (sheet_id, user_id) DO UPDATE SET opened_at = NOW()`, [id, user.id]
);

const get = async (id, q = { query }) => {
  const { rows } = await q.query(`${SELECT} WHERE s.id = $1`, [id]);
  return rows[0] ? toSheet(rows[0]) : null;
};
const gone = () => Object.assign(bad('That sheet was deleted.', 404), { code: 'SHEET_GONE' });

const cleanName = (name) => {
  const v = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (!v) throw bad('Give the sheet a name.');
  if (v.length > MAX_NAME) throw bad(`That name is too long (max ${MAX_NAME} characters).`);
  if (['all', 'all tasks'].includes(v.toLowerCase())) throw bad(`“${v}” is taken. Choose another name.`, 409);
  return v;
};
const nameTaken = (err) => (err.code === '23505' ? bad('There is already a sheet with that name here.', 409) : err);

const create = async (body) => {
  const name = cleanName(body?.name);
  const general = body.clientId === 'none';
  const clientId = general ? null : body.clientId || null;
  const month = body.month || null;
  if (!clientId && !month) throw bad('Choose a month.');
  if (month && !(parseMonth(month) && month.startsWith('20'))) throw bad('Choose a month.');
  if (clientId && typeof clientId !== 'string') throw bad('That client does not exist.');
  try {
    return await withTransaction(async (client) => {
      // The database's own link check looks past workspaces, so this one must not be skipped.
      if (clientId && !(await client.query('SELECT 1 FROM clients WHERE id = $1', [clientId])).rowCount) throw bad('That client does not exist.');
      const { rows } = await client.query('SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE client_id IS NOT DISTINCT FROM $1 AND general = $2)::int AS here, COALESCE(MAX(position), 0) AS last FROM task_sheets', [clientId, general]);
      if (rows[0].here >= MAX_IN_PLACE) throw bad(`You can have up to ${MAX_IN_PLACE} sheets here. Delete one you no longer need.`);
      if (rows[0].n >= MAX_SHEETS) throw bad(`You can have up to ${MAX_SHEETS} sheets.`);
      // Starts with the columns there are now. Ones added later belong to the
      // sheet they are added in, so agencies can keep a set for each client.
      const added = (await client.query('SELECT id FROM task_fields ORDER BY position, created_at, id')).rows.map((f) => f.id);
      const columns = [...BUILT_IN.filter((c) => c !== 'client' || !(clientId || general)), ...added];
      const id = `ts_${crypto.randomBytes(8).toString('hex')}`;
      await client.query('INSERT INTO task_sheets (id, name, client_id, general, month, columns, position) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [id, name, clientId, general, month, JSON.stringify(columns), rows[0].last + 1]);
      return get(id, client);
    });
  } catch (err) { throw nameTaken(err); }
};

// The name, or which columns it shows. What it is for stays as it is.
const update = async (id, body) => {
  const name = body?.name === undefined ? null : cleanName(body.name);
  let columns = null;
  if (body?.columns !== undefined) {
    if (!Array.isArray(body.columns) || body.columns.length > 100) throw bad('Those columns could not be read.');
    // A column somebody just deleted is left out, not an error.
    const known = [...BUILT_IN, ...(await query('SELECT id FROM task_fields')).rows.map((f) => f.id)];
    columns = JSON.stringify(known.filter((c) => c === 'title' || body.columns.includes(c)));
  }
  if (name === null && columns === null) throw bad('There is nothing to change.');
  try {
    const { rowCount } = await query('UPDATE task_sheets SET name = COALESCE($2, name), columns = COALESCE($3::jsonb, columns) WHERE id = $1', [id, name, columns]);
    if (!rowCount) throw gone();
  } catch (err) { throw nameTaken(err); }
  return get(id);
};

// Shows columns that were just added in the sheet they were added in.
const show = async (id, fieldIds, client) => {
  if (typeof id !== 'string' || !id || !fieldIds.length) return;
  await client.query('UPDATE task_sheets SET columns = columns || $2::jsonb WHERE id = $1', [id, JSON.stringify(fieldIds)]);
};

// The whole new order of one client's sheets. If somebody added or deleted one meanwhile, nothing moves.
const reorder = (ids) => withTransaction(async (client) => {
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_IN_PLACE || ids.some((x) => typeof x !== 'string')) throw bad('That order could not be read.');
  const now = (await client.query(
    `SELECT s.id FROM task_sheets s WHERE ${PLACE} = (SELECT ${PLACE} FROM task_sheets s WHERE s.id = $1) ORDER BY s.id FOR UPDATE`, [ids[0]]
  )).rows.map((r) => r.id);
  if (now.length !== ids.length || new Set(ids).size !== ids.length || now.some((x) => !ids.includes(x))) throw bad('The sheets have changed. Try again.', 409);
  await client.query('UPDATE task_sheets s SET position = o.n FROM UNNEST($1::text[]) WITH ORDINALITY AS o(id, n) WHERE s.id = o.id', [ids]);
});

const remove = async (id) => { if (!(await query('DELETE FROM task_sheets WHERE id = $1', [id])).rowCount) throw gone(); };

module.exports = { list, cards, opened, places, get, gone, create, update, show, reorder, remove };
