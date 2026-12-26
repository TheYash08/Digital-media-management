// Recently deleted: everything comes back as it was, and "for good" removes the files.
const fs = require('fs');
const { app, request } = require('./helpers');
const { pool } = require('../src/db/pool');
const direct = require('../src/services/videoStorage');
const bin = require('../src/services/bin');

const PASSWORD = 'Cut-Frame-2048';
const call = (token) => {
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), delete: wrap('delete') };
};
const ok = (res) => { if (res.status >= 300) throw new Error(`${res.status} ${res.body.message}`); return res.body; };
const signUp = async (name) => {
  await pool.query('DELETE FROM rate_limits');
  const b = ok(await request(app).post('/api/auth/signup').send({ name, email: `bin.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`, password: PASSWORD, accountType: 'agency' }));
  return { ...call(b.token), user: b.user };
};
const upload = async (who, where, bytes = '12345') => {
  const up = ok(await who.post('/api/reviews/uploads').send({ ...where, name: 'cut.mp4', size: bytes.length }));
  const put = await request(app).put(up.upload.parts[0].url).set('Content-Type', 'application/octet-stream').send(Buffer.from(bytes));
  const { asset } = ok(await who.post(`/api/reviews/assets/${up.asset.id}/complete`).send({ parts: [{ partNumber: 1, etag: put.headers.etag }] }));
  return { item: up.item.id, asset: asset.id };
};
const TABLES = ['review_projects', 'review_folders', 'review_items', 'review_links', 'review_assets', 'review_renditions', 'review_comments', 'review_attachments', 'review_reactions', 'review_captions', 'files', 'tasks', 'task_comments', 'task_attachments', 'task_activity'];
const all = async (ws) => {
  const out = {};
  for (const t of TABLES) out[t] = (await pool.query(`SELECT to_jsonb(x) - 'updated_at' AS r FROM ${t} x WHERE workspace_id = $1`, [ws])).rows.map((r) => JSON.stringify(r.r)).sort();
  return out;
};
const keysOf = async (ws) => (await pool.query('SELECT storage_key AS k FROM review_assets WHERE workspace_id = $1', [ws])).rows.map((r) => r.k);
const stored = (key) => fs.existsSync(direct.localPath(key));
const deleted = async (who) => ok(await who.get('/api/storage/deleted')).items;

let me; let ws; let project; let folder; let v; let task;
beforeAll(async () => {
  me = await signUp('Bina Bin');
  ws = me.user.workspaceId;
  project = ok(await me.post('/api/reviews/projects').send({ name: 'Reels' })).project.id;
  folder = ok(await me.post(`/api/reviews/projects/${project}/folders`).send({ name: 'Cuts' })).folder.id;
  const inner = ok(await me.post(`/api/reviews/projects/${project}/folders`).send({ name: 'Inner', parentId: folder })).folder.id;
  v = await upload(me, { projectId: project, folderId: inner });
  const v2 = await upload(me, { itemId: v.item }, '1234567');
  const c = ok(await me.post(`/api/reviews/assets/${v2.asset}/comments`).send({ body: 'Note', timeMs: 5 })).comment.id;
  ok(await me.post(`/api/reviews/assets/${v2.asset}/comments`).send({ body: 'Reply', parentId: c }));
  await request(app).put(`/api/reviews/comments/${c}/reactions`).set('Authorization', me.get('/').get('Authorization')).send({ emoji: '👍', on: true });
  ok(await me.post('/api/reviews/links').send({ projectId: project }));
  ok(await me.post('/api/reviews/links').send({ itemId: v.item }));
  v.second = v2.asset;
  task = ok(await me.post('/api/tasks').send({ title: 'Cut it', type: 'video_editing', assignedTo: me.user.id, deadline: '2031-01-01' })).task.id;
  ok(await me.patch(`/api/reviews/items/${v.item}`).send({ taskId: task }));
  ok(await me.post(`/api/tasks/${task}/comments`).send({ content: 'hello' }));
}, 40000);

test.each([
  ['a whole project', () => `/api/reviews/projects/${project}`],
  ['a folder with folders in it', () => `/api/reviews/folders/${folder}`],
  ['a video', () => `/api/reviews/items/${v.item}`],
  ['one version', () => `/api/reviews/assets/${v.second}`],
  ['a task', () => `/api/tasks/${task}`]
])('%s comes back exactly as it was', async (_, url) => {
  const before = await all(ws);
  const keys = await keysOf(ws);
  const used = ok(await me.get('/api/storage/usage')).used;
  const del = await me.delete(url());
  expect(del.status).toBe(200);
  expect(await all(ws)).not.toEqual(before);
  expect(keys.every(stored)).toBe(true); // the files are still there, and still counted
  expect(ok(await me.get('/api/storage/usage')).used).toBe(used);
  const [entry] = await deleted(me);
  expect(entry.by).toBe('Bina Bin');
  // Two clicks at once restore it once.
  const both = await Promise.all([1, 2].map(() => me.post(`/api/storage/deleted/${entry.id}/restore`)));
  expect(both.map((r) => r.status).sort()).toEqual([200, 404]);
  expect(await all(ws)).toEqual(before);
  expect(await deleted(me)).toEqual([]);
});

test('a version whose number was used again comes back as the next one', async () => {
  ok(await me.delete(`/api/reviews/assets/${v.second}`));
  await upload(me, { itemId: v.item }, '99');
  const [entry] = await deleted(me);
  expect(ok(await me.post(`/api/storage/deleted/${entry.id}/restore`)).message).toBe('cut v2 is back, as version 3.');
});

test('a video without its project says what to do; links to things that are gone are left empty', async () => {
  const client = ok(await me.post('/api/clients').send({ name: 'Going' })).client.id;
  const p = ok(await me.post('/api/reviews/projects').send({ name: 'Temp', clientId: client })).project.id;
  const x = await upload(me, { projectId: p });
  const file = ok(await me.post('/api/files/link').send({ url: 'https://example.com/a', name: 'Brief', clientId: client })).file.id;
  ok(await me.delete(`/api/reviews/items/${x.item}`));
  ok(await me.delete(`/api/reviews/projects/${p}`));
  const res = ok(await me.delete(`/api/clients/${client}`));
  expect(res.success).toBe(true);
  const list = await deleted(me);
  expect(list.map((d) => [d.kind, d.name])).toEqual([['files', 'Files of Going'], ['project', 'Temp'], ['video', 'cut']]);
  const early = await me.post(`/api/storage/deleted/${list[2].id}/restore`);
  expect([early.status, early.body.message]).toEqual([409, 'The project it was in is deleted too. Bring that back first.']);
  for (const i of [1, 2, 0]) ok(await me.post(`/api/storage/deleted/${list[i].id}/restore`));
  expect((await pool.query('SELECT client_id FROM review_projects WHERE id = $1', [p])).rows[0].client_id).toBeNull();
  expect((await pool.query('SELECT client_id FROM files WHERE id = $1', [file])).rows[0].client_id).toBeNull();
  ok(await me.delete(`/api/reviews/projects/${p}`));
});

test('emptying it, or 7 days, removes the stored files for good', async () => {
  const keys = await keysOf(ws);
  ok(await me.delete('/api/storage/deleted'));
  const x = await upload(me, { projectId: project });
  const [key] = (await keysOf(ws)).filter((k) => !keys.includes(k));
  ok(await me.delete(`/api/reviews/items/${x.item}`));
  expect(await bin.removeExpired()).toBe(0);
  expect(stored(key)).toBe(true);
  await pool.query("UPDATE deleted_things SET deleted_at = NOW() - INTERVAL '8 days' WHERE workspace_id = $1", [ws]);
  expect(await bin.removeExpired()).toBe(1);
  expect(stored(key)).toBe(false);
  expect(keys.every(stored)).toBe(true); // nothing else went

  ok(await me.delete(`/api/reviews/projects/${project}`));
  const [entry] = await deleted(me);
  ok(await me.delete(`/api/storage/deleted/${entry.id}`));
  expect(keys.some(stored)).toBe(false);
  // Only the rows of tasks that are still there count now.
  const left = ok(await me.get('/api/storage'));
  expect(Object.keys(left.kinds)).toEqual(['sheets']);
  expect(left.used).toBe(left.kinds.sheets.bytes);
});

test("only the owner sees it, and nobody reaches another account's", async () => {
  const other = await signUp('Otto Other');
  const t = ok(await me.post('/api/tasks').send({ title: 'Mine', type: 'video_editing', assignedTo: me.user.id, deadline: '2031-01-01' })).task.id;
  ok(await me.delete(`/api/tasks/${t}`));
  const [entry] = await deleted(me);
  expect(await deleted(other)).toEqual([]);
  expect((await other.post(`/api/storage/deleted/${entry.id}/restore`)).status).toBe(404);
  expect((await other.delete(`/api/storage/deleted/${entry.id}`)).status).toBe(404);
  ok(await other.delete('/api/storage/deleted'));
  expect(await deleted(me)).toHaveLength(1);
  const invite = ok(await me.post('/api/invites').send({ name: 'Ed', email: `ed.${Date.now()}@example.com`, role: 'manager' })).token;
  const ed = call(ok(await request(app).post(`/api/invites/accept/${invite}`).send({ password: PASSWORD })).token);
  expect((await ed.get('/api/storage/deleted')).status).toBe(403);
  expect((await ed.delete('/api/storage/deleted')).status).toBe(403);
});
