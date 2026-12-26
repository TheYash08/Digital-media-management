// The content calendar: a client's planned posts, month by month, and the link
// where the client sees them and approves without signing in.
const crypto = require('crypto');
const { query, withTransaction, asSystem } = require('../db/pool');
const { cleanLink } = require('../utils/links');
const { bad, isDay } = require('./taskFields');
const { clientsFor } = require('./importClients');

const PLATFORMS = { instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn', facebook: 'Facebook', x: 'X', threads: 'Threads', tiktok: 'TikTok', other: 'Other' };
const STATUSES = { idea: 'Idea', scripted: 'Scripted', shot: 'Shot', editing: 'Editing', approved: 'Approved', posted: 'Posted' };
const MAX_IMPORT = 1000;
const MAX_LIST = 1000;

const id = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

// ---------- Reading ----------

const SELECT = `
  SELECT p.*, to_char(p.publish_on, 'YYYY-MM-DD') AS day, c.name AS client_name, t.status AS task_status, t.assigned_to AS task_assigned_to
    FROM content_posts p JOIN clients c ON c.id = p.client_id LEFT JOIN tasks t ON t.id = p.task_id`;
const toPost = (r) => r && ({
  id: r.id, clientId: r.client_id, clientName: r.client_name, title: r.title, caption: r.caption, platform: r.platform, status: r.status,
  publishOn: r.day, liveUrl: r.live_url, taskId: r.task_id, taskStatus: r.task_status || null, taskAssignedTo: r.task_assigned_to || null,
  decision: r.decision, decisionBy: r.decision_by, decisionNote: r.decision_note, decidedAt: r.decided_at, revision: r.revision, createdAt: r.created_at
});
// What the client sees: nothing about tasks, people or other clients.
const toClientPost = (r) => ({
  id: r.id, title: r.title, caption: r.caption, platform: r.platform, status: r.status, publishOn: r.day, liveUrl: r.live_url,
  decision: r.decision, decisionBy: r.decision_by, decisionNote: r.decision_note, revision: r.revision
});

// The dates from the address; at most a little over two months at once.
const range = ({ from, to }) => {
  if (!isDay(String(from)) || !isDay(String(to)) || from > to || Date.parse(to) - Date.parse(from) > 70 * 864e5) throw bad('Choose a month.');
  return [from, to];
};
const getPost = async (postId, q = { query }) => toPost((await q.query(`${SELECT} WHERE p.id = $1`, [postId])).rows[0]) || null;

// A month of posts, and separately the ones without a date.
const list = async ({ from, to, clientId = null }) => {
  const [a, b] = range({ from, to });
  const [dated, undated] = await Promise.all([
    query(`${SELECT} WHERE p.publish_on BETWEEN $1 AND $2 AND ($3::text IS NULL OR p.client_id = $3) ORDER BY p.publish_on, p.created_at, p.id LIMIT ${MAX_LIST}`, [a, b, clientId]),
    query(`${SELECT} WHERE p.publish_on IS NULL AND ($1::text IS NULL OR p.client_id = $1) ORDER BY p.created_at DESC, p.id LIMIT 200`, [clientId])
  ]);
  return { posts: dated.rows.map(toPost), undated: undated.rows.map(toPost) };
};

// ---------- Writing ----------

const oneOf = (map, what) => (v) => { if (typeof v !== 'string' || !Object.hasOwn(map, v)) throw bad(`Choose ${what} from the list.`); return v; };
const CLEAN = {
  title: (v) => {
    const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
    if (!t) throw bad('Give the post a name or a hook.');
    if (t.length > 200) throw bad('That name is too long (max 200 characters).');
    return t;
  },
  caption: (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'string' || v.length > 5000) throw bad('The caption can be up to 5,000 characters.');
    return v.trim();
  },
  platform: oneOf(PLATFORMS, 'a platform'),
  status: oneOf(STATUSES, 'a status'),
  publishOn: (v) => {
    if (v === null || v === '') return null;
    if (typeof v !== 'string' || !isDay(v) || v < '2000-01-01' || v > '2100-12-31') throw bad('That isn’t a real date.');
    return v;
  },
  liveUrl: (v) => {
    const link = v === null || v === undefined ? '' : typeof v === 'string' ? cleanLink(v) : null;
    if (link === null || link.length > 2000) throw bad('The live link must be a web address, like https://instagram.com/p/…');
    return link;
  }
};
const COLUMNS = { title: 'title', caption: 'caption', platform: 'platform', status: 'status', publishOn: 'publish_on', liveUrl: 'live_url' };
const clean = (body) => Object.fromEntries(Object.keys(CLEAN).filter((k) => body?.[k] !== undefined).map((k) => [k, CLEAN[k](body[k])]));

const create = (body, user) => withTransaction(async (client) => {
  const post = { platform: 'instagram', status: 'idea', publishOn: null, caption: '', liveUrl: '', ...clean({ ...body, title: body?.title ?? '' }) };
  const clientId = (await clientsFor(client, [{ clientId: body?.clientId }], { user })).of({ clientId: body?.clientId });
  if (!clientId) throw bad('Choose a client.');
  const postId = id('post');
  await client.query(
    `INSERT INTO content_posts (id, client_id, title, caption, platform, status, publish_on, live_url, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [postId, clientId, post.title, post.caption, post.platform, post.status, post.publishOn, post.liveUrl, user.id]
  );
  return getPost(postId, client);
});

// When the words change, the client's answer no longer counts: they approved
// something else. Moving a post to another day keeps it.
const update = (postId, body) => withTransaction(async (client) => {
  const changes = clean(body);
  const keys = Object.keys(changes);
  if (!keys.length) throw bad('There is nothing to change.');
  const params = [postId];
  const p = (v) => { params.push(v); return `$${params.length}`; };
  const values = Object.fromEntries(keys.map((k) => [k, p(changes[k])]));
  const words = ['title', 'caption', 'platform'].filter((k) => values[k]).map((k) => `${COLUMNS[k]} IS DISTINCT FROM ${values[k]}`);
  const sets = keys.map((k) => `${COLUMNS[k]} = ${values[k]}`);
  if (words.length) {
    const changed = `(${words.join(' OR ')})`;
    sets.push(`revision = CASE WHEN ${changed} THEN revision + 1 ELSE revision END`,
      ...['decision', 'decision_by', 'decision_note', 'decided_at'].map((c) => `${c} = CASE WHEN ${changed} THEN NULL ELSE ${c} END`));
  }
  const { rowCount } = await client.query(`UPDATE content_posts SET ${sets.join(', ')} WHERE id = $1`, params);
  return rowCount ? getPost(postId, client) : null;
});

const remove = async (postId) => (await query('DELETE FROM content_posts WHERE id = $1', [postId])).rowCount > 0;

// Makes the post's task: its editing and review then run like any other task's.
// Two clicks make one task: the second waits here and finds the first one's.
const makeTask = (postId, { assignedTo, deadline, type }, user) => withTransaction(async (client) => {
  const { rows } = await client.query(`SELECT p.*, to_char(p.publish_on, 'YYYY-MM-DD') AS day, c.name AS client_name, c.status AS client_status
    FROM content_posts p JOIN clients c ON c.id = p.client_id WHERE p.id = $1 FOR UPDATE OF p`, [postId]);
  const post = rows[0];
  if (!post) return null;
  if (post.task_id) throw Object.assign(bad('This post already has a task.', 409), { taskId: post.task_id });
  if (post.client_status === 'archived') throw bad(`${post.client_name} is archived. Reactivate it to add work.`);
  const who = assignedTo === undefined ? user.id : assignedTo;
  const { rows: people } = await client.query('SELECT id, name, manager_id FROM users WHERE is_active AND id = $1', [typeof who === 'string' ? who : '']);
  if (!people[0]) throw bad('Choose someone on your team.');
  const due = typeof deadline === 'string' && !Number.isNaN(Date.parse(deadline)) ? new Date(deadline)
    : post.day ? new Date(`${post.day}T12:30:00Z`) : new Date(Date.now() + 3 * 864e5);
  if (due.getFullYear() < 2000 || due.getFullYear() > 2100) throw bad('The due date must be a real date.');
  if (type !== undefined && !['video_editing', 'graphic_design', 'motion_graphics'].includes(type)) throw bad('Choose the kind of work from the list.');
  const [taskId] = await require('./taskTable').insertMany(client, [{
    title: post.title, description: [`${PLATFORMS[post.platform]} post${post.day ? `, goes out ${post.day}` : ''}.`, post.caption].filter(Boolean).join('\n\n'),
    type: type || 'video_editing', assignedTo: people[0].id, assigneeName: people[0].name, deadline: due.toISOString(), clientId: post.client_id,
    managerId: user.role === 'manager' ? user.id : (people[0].manager_id || user.id)
  }], user, { note: 'Task made from the content calendar and assigned to' });
  await client.query("UPDATE content_posts SET task_id = $2, status = CASE WHEN status IN ('idea', 'scripted', 'shot') THEN 'editing' ELSE status END WHERE id = $1", [postId, taskId]);
  return getPost(postId, client);
});

// A finished task means the post is ready.
const taskApproved = (taskIds, q = { query }) => q.query(
  "UPDATE content_posts SET status = 'approved' WHERE task_id = ANY($1) AND status IN ('idea', 'scripted', 'shot', 'editing')", [taskIds]
);

// Posts from a spreadsheet; all or nothing, like tasks.
const importRows = (body, user) => withTransaction(async (client) => {
  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (!rows.length) throw bad('There are no rows to add.');
  if (rows.length > MAX_IMPORT) throw bad(`You can add up to ${MAX_IMPORT} posts at a time. Split the file in two.`);
  if (rows.some((r) => !r || typeof r !== 'object')) throw bad('Those rows could not be read.');
  const clients = await clientsFor(client, rows, { newClients: !!body.newClients, user });
  const problems = [];
  const ready = [];
  const now = Date.now();
  rows.forEach((r, i) => {
    try {
      const post = { platform: 'instagram', status: 'idea', publishOn: null, caption: '', liveUrl: '', ...clean({ ...r, title: r.title ?? '' }) };
      const clientId = clients.of(r);
      if (!clientId) throw bad('Choose a client.');
      ready.push({ id: id('post'), client_id: clientId, title: post.title, caption: post.caption, platform: post.platform, status: post.status,
        publish_on: post.publishOn, live_url: post.liveUrl, created_at: new Date(now + i).toISOString() });
    } catch (err) {
      if (!err.expected) throw err;
      problems.push({ row: i + 1, message: err.message });
    }
  });
  if (problems.length) {
    throw Object.assign(bad(`${problems.length} row${problems.length === 1 ? '' : 's'} can’t be added. Row ${problems[0].row}: ${problems[0].message}`), { problems: problems.slice(0, 50) });
  }
  await client.query(
    `INSERT INTO content_posts (id, client_id, title, caption, platform, status, publish_on, live_url, created_by, created_at)
     SELECT id, client_id, title, caption, platform, status, publish_on, live_url, $2, created_at
       FROM json_to_recordset($1) AS x(id text, client_id text, title text, caption text, platform text, status text, publish_on date, live_url text, created_at timestamptz)`,
    [JSON.stringify(ready), user.id]
  );
  return { count: ready.length, clients: clients.added };
});

// ---------- The client's link ----------

const openLink = async (clientId) => (await query('SELECT id, created_at, last_opened_at FROM calendar_links WHERE client_id = $1 AND revoked_at IS NULL', [clientId])).rows[0] || null;
// The link there is, or a new one.
const makeLink = async (clientId, user) => {
  await query(
    `INSERT INTO calendar_links (id, client_id, created_by) SELECT $1, id, $3 FROM clients WHERE id = $2
     ON CONFLICT (client_id) WHERE revoked_at IS NULL DO NOTHING`, [`cl_${crypto.randomBytes(12).toString('hex')}`, clientId, user.id]
  );
  return openLink(clientId);
};
const closeLink = async (clientId) => (await query('UPDATE calendar_links SET revoked_at = NOW() WHERE client_id = $1 AND revoked_at IS NULL', [clientId])).rowCount > 0;

// The link decides the workspace, so this is asked before one is known.
const findLink = async (linkId) => (await asSystem(() => query(
  `SELECT l.id, l.workspace_id, l.client_id, c.name AS client_name, w.name AS agency
     FROM calendar_links l JOIN clients c ON c.id = l.client_id JOIN workspaces w ON w.id = l.workspace_id
    WHERE l.id = $1 AND l.revoked_at IS NULL`, [linkId]
))).rows[0] || null;
const touchLink = (linkId) => query("UPDATE calendar_links SET last_opened_at = NOW() WHERE id = $1 AND (last_opened_at IS NULL OR last_opened_at < NOW() - INTERVAL '5 minutes')", [linkId]);

// Dated posts only, and no bare ideas: those are still the agency's own notes.
const listForClient = async (clientId, dates) => {
  const [a, b] = range(dates);
  const { rows } = await query(`${SELECT} WHERE p.client_id = $1 AND p.publish_on BETWEEN $2 AND $3 AND p.status <> 'idea' ORDER BY p.publish_on, p.created_at, p.id LIMIT ${MAX_LIST}`, [clientId, a, b]);
  return rows.map(toClientPost);
};

// The client approves a post or asks for changes.
const decide = (link, postId, { decision, name, note, revision }) => withTransaction(async (client) => {
  const { rows } = await client.query(
    `SELECT id, title, status, revision, created_by, to_char(publish_on, 'YYYY-MM') AS month FROM content_posts
      WHERE id = $1 AND client_id = $2 AND publish_on IS NOT NULL AND status <> 'idea' FOR UPDATE`, [postId, link.client_id]
  );
  const post = rows[0];
  if (!post) return null;
  if (post.status === 'posted') throw bad('This post is already out.', 409);
  if (post.revision !== revision) throw bad('This post was changed while you were reading it. Have another look.', 409);
  await client.query(
    `UPDATE content_posts SET decision = $2, decision_by = $3, decision_note = $4, decided_at = NOW(),
            status = CASE WHEN $2 = 'approved' THEN 'approved' WHEN status = 'approved' THEN 'editing' ELSE status END WHERE id = $1`,
    [postId, decision, name, note || null]
  );

  // Owners and whoever planned the post are told. A client going through a
  // whole month updates one notification instead of sending thirty.
  const what = decision === 'approved' ? `approved “${post.title}”` : `asked for changes on “${post.title}”${note ? `: ${note.slice(0, 200)}` : ''}`;
  const place = `/calendar?clientId=${link.client_id}&month=${post.month}`;
  const { rows: people } = await client.query("SELECT id FROM users WHERE is_active AND (role = 'owner' OR id = $1)", [post.created_by]);
  const { rows: lately } = await client.query("SELECT COUNT(*)::int AS n FROM content_posts WHERE client_id = $1 AND decided_at > NOW() - INTERVAL '30 minutes'", [link.client_id]);
  const message = lately[0].n > 1 ? `${name} answered ${lately[0].n} posts. The latest: ${what}.` : `${name} ${what}.`;
  const { rows: told } = await client.query(
    `UPDATE notifications SET message = $2, link = $3, created_at = NOW()
      WHERE id IN (SELECT DISTINCT ON (recipient_id) id FROM notifications
                    WHERE recipient_id = ANY($1) AND type = 'CALENDAR_ANSWER' AND NOT read AND title = $4 AND created_at > NOW() - INTERVAL '30 minutes'
                    ORDER BY recipient_id, created_at DESC) RETURNING recipient_id`,
    [people.map((u) => u.id), message, place, `${link.client_name}: content calendar`]
  );
  for (const u of people.filter((x) => !told.some((t) => t.recipient_id === x.id))) {
    await client.query('INSERT INTO notifications (id, recipient_id, type, title, message, link) VALUES ($1, $2, $3, $4, $5, $6)',
      [id('notif'), u.id, 'CALENDAR_ANSWER', `${link.client_name}: content calendar`, message, place]);
  }
  return toClientPost((await client.query(`${SELECT} WHERE p.id = $1`, [postId])).rows[0]);
});

module.exports = { list, getPost, create, update, remove, makeTask, taskApproved, importRows, openLink, makeLink, closeLink, findLink, touchLink, listForClient, decide };
