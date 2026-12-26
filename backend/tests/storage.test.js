const { app, request, as } = require('./helpers');
const { pool } = require('../src/db/pool');

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const PASSWORD = 'Cut-Frame-2048';
let me;

const signUp = async () => {
  await pool.query('DELETE FROM rate_limits');
  const email = `storage-${Date.now()}@example.com`;
  const res = await request(app).post('/api/auth/signup').send({ name: 'Sita Storage', email, password: PASSWORD, accountType: 'freelancer' });
  expect(res.status).toBe(201);
  const call = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${res.body.token}`);
  return { user: res.body.user, get: call('get'), post: call('post'), delete: call('delete') };
};

beforeAll(async () => { me = await signUp(); });

test('a new account is on the free plan, with 3 GB and nothing used', async () => {
  expect((await me.get('/api/storage/usage')).body).toMatchObject({ used: 0, limit: 3 * GB, plan: 'free' });
  expect((await me.get('/api/storage')).body).toMatchObject({ kinds: {}, clients: [], people: [], biggest: [], old: [], addedLately: 0 });
});

test('the breakdown adds up to what uploads are checked against', async () => {
  const ws = me.user.workspaceId;
  const run = (sql, p) => pool.query(sql, p);
  const client = (await me.post('/api/clients').send({ name: 'Big Client' })).body.client.id;
  const project = (await me.post('/api/reviews/projects').send({ name: 'Reels', clientId: client })).body.project.id;
  await run("INSERT INTO review_items (id, workspace_id, project_id, name) VALUES ('ri_st', $1, $2, 'Hero cut'), ('ri_st2', $1, $2, 'Stopped')", [ws, project]);
  const asset = (id, item, version, size, status, at) => run(
    `INSERT INTO review_assets (id, workspace_id, item_id, version, name, size, storage_key, status, uploaded_by, created_at)
     VALUES ($1, $2, $3, $4, 'x.mp4', $5, 'none', $6, $7, $8)`, [id, ws, item, version, size, status, me.user.id, at]);
  await asset('ra_st1', 'ri_st', 1, 300 * MB, 'ready', '2025-01-01');
  await asset('ra_st2', 'ri_st', 2, 500 * MB, 'ready', new Date());
  await asset('ra_st3', 'ri_st', 3, 40 * MB, 'uploading', new Date()); // doesn't make v2 an old version yet
  await asset('ra_st4', 'ri_st2', 1, 10 * MB, 'uploading', new Date());
  await run(`INSERT INTO review_attachments (id, workspace_id, asset_id, kind, name, size, mime_type, storage_key, storage_mode, status)
             VALUES ('at_st', $1, 'ra_st2', 'file', 'ref.png', $2, 'image/png', 'none', 'local', 'ready')`, [ws, 5 * MB]);
  await run("INSERT INTO files (id, workspace_id, name, size, storage_key, uploaded_by) VALUES ('f_st', $1, 'logo.zip', $2, 'none', $3)", [ws, 100 * MB, me.user.id]);
  await run("INSERT INTO files (id, workspace_id, name, size, storage_key, kind, link_url) VALUES ('f_st2', $1, 'Drive', 0, 'none', 'link', 'https://x.test')", [ws]);

  const s = (await me.get('/api/storage')).body;
  const total = 955 * MB;
  expect(s.used).toBe(total);
  expect((await me.get('/api/storage/usage')).body.used).toBe(total);
  expect(s.kinds).toEqual({
    videos: { bytes: 500 * MB, files: 1 }, versions: { bytes: 300 * MB, files: 1 }, unfinished: { bytes: 50 * MB, files: 2 },
    files: { bytes: 100 * MB, files: 1 }, comments: { bytes: 5 * MB, files: 1 }
  });
  const sum = (rows) => rows.reduce((n, r) => n + r.bytes, 0);
  expect([sum(s.clients), sum(s.people)]).toEqual([total, total]);
  expect(s.clients.map((c) => [c.name, c.bytes])).toEqual([['Big Client', 855 * MB], [null, 100 * MB]]);
  expect(s.people.map((p) => [p.name, p.bytes])).toEqual([['Sita Storage', 950 * MB], ['Clients, on review links', 5 * MB]]);
  expect(s.addedLately).toBe(total - 300 * MB);
  expect(s.biggest.map((f) => f.id)).toEqual(['ra_st2', 'ra_st1', 'f_st', 'ra_st3', 'ra_st4']);
  expect(s.biggest[0]).toMatchObject({ kind: 'videos', name: 'Hero cut', version: 2, itemId: 'ri_st', onlyVersion: false, clientName: 'Big Client', by: 'Sita Storage' });
  expect(s.old.map((f) => [f.id, f.onlyVersion])).toEqual([['ra_st1', false], ['ra_st3', false], ['ra_st4', true]]);
});

test('each plan has its own limit, and one account can be given more', async () => {
  const limit = async () => (await me.get('/api/storage/usage')).body.limit / GB;
  const set = (plan, gb) => pool.query('UPDATE workspaces SET plan = $2, storage_gb = $3 WHERE id = $1', [me.user.workspaceId, plan, gb]);
  await set('editor', null);
  expect(await limit()).toBe(50);
  await set('agency', null);
  expect(await limit()).toBe(100);
  await set('free', 7);
  expect(await limit()).toBe(7);
  await expect(set('gold', null)).rejects.toThrow(/check constraint/);
  await set('free', 2);
  const tooBig = await me.post('/api/reviews/uploads').send({ projectId: (await me.get('/api/reviews/projects')).body.projects[0].id, name: 'a.mp4', size: 1.5 * GB });
  expect([tooBig.status, tooBig.body.message]).toEqual([413, expect.stringMatching(/1\.5 GB, but only 1\.1 GB of this account's 2 GB/)]);
});

test('the team sees the total; only the owner sees the breakdown', async () => {
  for (const who of ['employee', 'manager']) {
    const p = await as(who);
    const res = await p.get('/api/storage/usage');
    expect(Object.keys(res.body).sort()).toEqual(['deleted', 'limit', 'plan', 'success', 'used']);
    expect((await p.get('/api/storage')).status).toBe(403);
  }
  expect((await request(app).get('/api/storage')).status).toBe(401);
});

test('rows in the sheets count too, under their client and who added them', async () => {
  const before = (await me.get('/api/storage')).body;
  const client = before.clients.find((c) => c.name === 'Big Client');
  const long = 'x'.repeat(20000);
  for (const [title, clientId] of [['Row one', client.id], ['Row two', null]]) {
    expect((await me.post('/api/tasks').send({ title, description: long, type: 'video_editing', assignedTo: me.user.id, deadline: new Date().toISOString(), clientId })).status).toBe(201);
  }
  const s = (await me.get('/api/storage')).body;
  const rows = s.kinds.sheets;
  expect(rows.files).toBe(2);
  expect(rows.bytes).toBeGreaterThan(500);
  expect(s.used).toBe(before.used + rows.bytes);
  expect((await me.get('/api/storage/usage')).body.used).toBe(s.used);
  const sum = (list) => list.reduce((n, r) => n + r.bytes, 0);
  expect([sum(s.clients), sum(s.people)]).toEqual([s.used, s.used]);
  expect(s.clients.find((c) => c.id === client.id)).toMatchObject({ files: client.files, rows: 1 });
  expect(s.biggest).toEqual(before.biggest); // nothing to clear out there
  // A full account can still add work, just not upload.
  await pool.query('UPDATE workspaces SET storage_gb = 0 WHERE id = $1', [me.user.workspaceId]).catch(() => pool.query('UPDATE workspaces SET storage_gb = 1 WHERE id = $1', [me.user.workspaceId]));
  expect((await me.post('/api/tasks').send({ title: 'Row three', type: 'video_editing', assignedTo: me.user.id, deadline: new Date().toISOString() })).status).toBe(201);
});
