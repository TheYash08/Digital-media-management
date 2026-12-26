// "Recently deleted": for 7 days, the owner can bring back videos, files and
// tasks that someone deleted.
//
// Deleting moves every database row that belongs to the thing (a video's
// versions, comments, voice notes, links...) into one row of deleted_things, and
// leaves the stored files alone. Restoring puts the rows back. After 7 days, or
// when the owner empties the bin, the stored files are removed and it's final.
// What's in the bin still counts towards the storage limit; if it didn't,
// uploading and deleting over and over would fill the bucket for free.
const crypto = require('crypto');
const { query, withTransaction, asSystem } = require('../db/pool');
const storage = require('./storage');
const videoStorage = require('./videoStorage');

const KEEP_DAYS = 7;

// Which rows go with each kind of thing. Each step finds rows of one table, using
// the ids found before it. Restoring runs through the tables in the same order.
const REVIEW = [
  ['review_projects', (f) => ['id = ANY($1)', f.projects]],
  ['review_folders', (f) => ['project_id = ANY($1) OR id = ANY($2)', f.projects, f.folders]],
  ['review_items', (f) => ['project_id = ANY($1) OR folder_id = ANY($2) OR id = ANY($3)', f.projects, f.ids('review_folders'), f.items]],
  ['review_links', (f) => ['project_id = ANY($1) OR folder_id = ANY($2) OR item_id = ANY($3)', f.projects, f.ids('review_folders'), f.ids('review_items')]],
  ['review_assets', (f) => ['item_id = ANY($1) OR id = ANY($2)', f.ids('review_items'), f.versions]],
  ['review_renditions', (f) => ['asset_id = ANY($1)', f.ids('review_assets')]],
  ['review_captions', (f) => ['asset_id = ANY($1)', f.ids('review_assets')]],
  ['review_comments', (f) => ['asset_id = ANY($1)', f.ids('review_assets')]],
  ['review_attachments', (f) => ['asset_id = ANY($1)', f.ids('review_assets')]],
  ['review_reactions', (f) => ['comment_id = ANY($1)', f.ids('review_comments')]]
];
const FILES = [
  ['files', (f) => ['id = ANY($1)', f.files]],
  ['task_attachments', (f) => ["file_id = ANY($1) OR url = ANY(SELECT '/api/files/' || x FROM unnest($1::text[]) x)", f.files]]
];
const TASKS = [
  ['tasks', (f) => ['id = ANY($1)', f.tasks]],
  ['task_comments', (f) => ['task_id = ANY($1)', f.tasks]],
  ['task_attachments', (f) => ['task_id = ANY($1)', f.tasks]],
  ['task_activity', (f) => ['task_id = ANY($1)', f.tasks]]
];
const STEPS = { project: REVIEW, folder: REVIEW, video: REVIEW, version: REVIEW, files: FILES, tasks: TASKS };
// The rows whose removal takes everything else with it (ON DELETE CASCADE).
const ROOT = { project: ['review_projects', 'projects'], folder: ['review_folders', 'folders'], video: ['review_items', 'items'], version: ['review_assets', 'versions'], files: ['files', 'files'], tasks: ['tasks', 'tasks'] };
// Things that keep living without the task, and only lose the link to it.
const TASK_LINKS = ['files', 'review_items', 'content_posts'];

const NONE = { projects: [], folders: [], items: [], versions: [], files: [], tasks: [] };

// Moves things into the bin, in the caller's transaction or its own.
//   kind   'project' | 'folder' | 'video' | 'version' | 'files' | 'tasks'
//   ids    what to delete (of that kind)
//   name   what the owner sees in the list
const put = async ({ kind, ids, name, user }, given = null) => {
  const work = async (client) => {
    const rows = {};
    const found = { ...NONE, [ROOT[kind][1]]: ids, ids: (table) => (rows[table] || []).map((r) => r.id) };
    for (const [table, where] of STEPS[kind]) {
      const [sql, ...params] = where(found);
      if (!params.some((p) => p.length)) continue;
      const res = await client.query(`SELECT to_jsonb(t) AS r FROM ${table} t WHERE ${sql}`, params);
      if (res.rows.length) rows[table] = res.rows.map((x) => x.r);
    }
    const [root] = ROOT[kind];
    if (!rows[root]) return null;
    if (kind === 'tasks') {
      rows.links = {};
      for (const table of TASK_LINKS) {
        rows.links[table] = (await client.query(`SELECT id, task_id FROM ${table} WHERE task_id = ANY($1)`, [ids])).rows;
      }
    }
    // Counted the same way as in services/quota.js, so deleting frees nothing until this is emptied.
    const bytes = kind === 'tasks'
      ? Number((await client.query('SELECT COALESCE(SUM(pg_column_size(t)), 0) AS n FROM tasks t WHERE id = ANY($1)', [ids])).rows[0].n)
      : ['review_assets', 'review_attachments', 'files'].reduce((n, t) => n + (rows[t] || []).reduce((m, r) => m + Number(r.size || 0), 0), 0);
    if (kind === 'files') await client.query("DELETE FROM task_attachments WHERE file_id = ANY($1) OR url = ANY(SELECT '/api/files/' || x FROM unnest($1::text[]) x)", [ids]);
    await client.query(`DELETE FROM ${root} WHERE id = ANY($1)`, [ids]);
    const id = `del_${crypto.randomBytes(10).toString('hex')}`;
    await client.query(
      'INSERT INTO deleted_things (id, kind, name, bytes, rows, deleted_by_name) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, kind, String(name).slice(0, 200), bytes, JSON.stringify(rows), user?.name || null]
    );
    return { id, count: rows[root].length };
  };
  return given ? work(given) : withTransaction(work);
};

const publicThing = (r) => ({
  id: r.id, kind: r.kind, name: r.name, bytes: Number(r.bytes), by: r.deleted_by_name, at: r.deleted_at,
  goneAt: new Date(new Date(r.deleted_at).getTime() + KEEP_DAYS * 864e5).toISOString()
});
const list = async () => {
  // Normally the worker clears these; this covers a day it didn't run.
  const { rows: old } = await query(`SELECT id FROM deleted_things WHERE deleted_at < NOW() - INTERVAL '${KEEP_DAYS} days' LIMIT 20`);
  if (old.length) await empty(old.map((r) => r.id));
  const { rows } = await query('SELECT id, kind, name, bytes, deleted_by_name, deleted_at FROM deleted_things ORDER BY deleted_at DESC, id LIMIT 200');
  return rows.map(publicThing);
};

const gone = (message) => Object.assign(new Error(message), { status: 409 });

// Puts everything back. What it was linked to may be gone by now: such a link is
// left empty, and a video whose project is gone can't come back on its own.
const restore = (id) => withTransaction(async (client) => {
  // Taken out first, so two clicks can't both restore it. An error further on puts it back.
  const { rows: found } = await client.query('DELETE FROM deleted_things WHERE id = $1 RETURNING kind, name, rows', [id]);
  if (!found[0]) return null;
  const { kind, name, rows } = found[0];
  const known = async (table, ids) => {
    const wanted = [...new Set(ids.filter(Boolean))];
    return wanted.length ? new Set((await client.query(`SELECT id FROM ${table} WHERE id = ANY($1)`, [wanted])).rows.map((r) => r.id)) : new Set();
  };
  // Clears `column` in rows where what it points at no longer exists.
  const clear = async (table, column, target) => {
    const list_ = rows[table] || [];
    const coming = new Set((rows[target] || []).map((r) => r.id));
    const there = await known(target, list_.map((r) => r[column]));
    for (const r of list_) if (r[column] && !there.has(r[column]) && !coming.has(r[column])) r[column] = null;
  };

  let message = `${name} is back.`;
  if (STEPS[kind] === REVIEW) {
    await clear('review_projects', 'client_id', 'clients');
    await clear('review_items', 'task_id', 'tasks');
    if (kind !== 'project') {
      const projects = [...(rows.review_folders || []), ...(rows.review_items || [])].map((r) => r.project_id);
      const there = await known('review_projects', projects);
      if (projects.some((p) => !there.has(p))) throw gone('The project it was in is deleted too. Bring that back first.');
      await clear('review_folders', 'parent_id', 'review_folders');
      await clear('review_items', 'folder_id', 'review_folders');
    }
    if (kind === 'version') {
      const [asset] = rows.review_assets;
      const { rows: item } = await client.query('SELECT id FROM review_items WHERE id = $1 FOR UPDATE', [asset.item_id]);
      if (!item[0] && !rows.review_items) throw gone('The video it belongs to is deleted too. Bring that back first.');
      // Its number may have been given to a newer upload in the meantime.
      const { rows: used } = await client.query('SELECT version FROM review_assets WHERE item_id = $1', [asset.item_id]);
      if (used.some((u) => u.version === asset.version)) {
        asset.version = Math.max(...used.map((u) => u.version)) + 1;
        message = `${name} is back, as version ${asset.version}.`;
      }
    }
    await clear('review_comments', 'link_id', 'review_links');
    await clear('review_attachments', 'link_id', 'review_links');
    for (const r of rows.review_renditions || []) if (r.status === 'processing') r.status = 'queued';
  }
  if (kind === 'files') {
    await clear('files', 'client_id', 'clients');
    await clear('files', 'folder_id', 'file_folders');
    await clear('files', 'task_id', 'tasks');
    const tasks = await known('tasks', (rows.task_attachments || []).map((r) => r.task_id));
    rows.task_attachments = (rows.task_attachments || []).filter((r) => tasks.has(r.task_id));
  }
  if (kind === 'tasks') {
    await clear('tasks', 'client_id', 'clients');
    // An attachment whose file was deleted for good would open nothing.
    const files = await known('files', (rows.task_attachments || []).map((r) => r.file_id));
    rows.task_attachments = (rows.task_attachments || []).filter((r) => !r.file_id || files.has(r.file_id));
  }

  for (const [table] of STEPS[kind]) {
    if (!rows[table]?.length) continue;
    // Only the columns there were then: ones added since get their default.
    const cols = Object.keys(rows[table][0]).map((c) => `"${c}"`).join(', ');
    await client.query(`INSERT INTO ${table} (${cols}) SELECT ${cols} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows[table])]);
  }
  for (const table of kind === 'tasks' ? TASK_LINKS : []) {
    const links = rows.links?.[table] || [];
    if (links.length) {
      await client.query(`UPDATE ${table} t SET task_id = l.task_id FROM jsonb_to_recordset($1::jsonb) AS l(id text, task_id text) WHERE t.id = l.id AND t.task_id IS NULL`, [JSON.stringify(links)]);
    }
  }
  return { message, kind };
});

// Removes the stored files of one entry. Never throws: a file that stays behind
// costs a little space, a crash halfway would stop all the others.
const removeStored = async ({ kind, rows }) => {
  if (kind === 'tasks') return;
  const keys = [];
  const others = []; // unfinished uploads, and files from before R2: one by one
  for (const f of rows.files || []) {
    if (f.kind !== 'upload') continue;
    if (!f.storage_url && storage.isDirect(f.storage_key)) keys.push(f.storage_key);
    else others.push(() => storage.remove({ key: f.storage_key, url: f.storage_url }));
  }
  for (const a of [...(rows.review_assets || []), ...(rows.review_attachments || [])]) {
    if (a.status === 'uploading') others.push(() => videoStorage.remove({ key: a.storage_key, uploadId: a.upload_id, status: a.status }));
    else keys.push(a.storage_key);
  }
  // Their smaller copies and posters too; asking to remove one that was never made is fine.
  for (const a of rows.review_assets || []) if (a.status === 'ready') keys.push(...videoStorage.RENDITION_KINDS.map((k) => videoStorage.renditionKey(a.storage_key, k)));
  await videoStorage.removeMany(keys);
  for (let i = 0; i < others.length; i += 5) await Promise.all(others.slice(i, i + 5).map((job) => job().catch(() => {})));
};

// Deletes for good. ids: some entries; without it, all of this workspace's.
// One entry at a time and row first, so nobody can restore something whose
// files are already being removed.
const empty = async (ids = null) => {
  const { rows: chosen } = await query('SELECT id FROM deleted_things WHERE $1::text[] IS NULL OR id = ANY($1)', [ids]);
  for (const { id } of chosen) {
    const { rows } = await query('DELETE FROM deleted_things WHERE id = $1 RETURNING kind, rows', [id]);
    if (rows[0]) await removeStored(rows[0]);
  }
  return chosen.length;
};

// Everything older than 7 days, in every workspace. The worker runs this.
const removeExpired = ({ limit = 100 } = {}) => asSystem(async () => {
  const { rows } = await query(`SELECT id FROM deleted_things WHERE deleted_at < NOW() - INTERVAL '${KEEP_DAYS} days' ORDER BY deleted_at LIMIT $1`, [limit]);
  return rows.length ? empty(rows.map((r) => r.id)) : 0;
});

module.exports = { KEEP_DAYS, put, list, restore, empty, removeExpired };
