// Files: uploading straight to storage (start, send the parts, finish).
const fs = require('fs');
const { app, request, as } = require('./helpers');
const { pool } = require('../src/db/pool');
const direct = require('../src/services/videoStorage');

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3000, 65)]);
const signUp = async (name) => {
  await pool.query('DELETE FROM rate_limits');
  const email = `up.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await request(app).post('/api/auth/signup').send({ name, email, password: 'Cut-Frame-2048', accountType: 'agency' });
  if (res.status !== 201) throw new Error(`Sign-up failed: ${res.status} ${res.body.message}`);
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${res.body.token}`);
  return { get: wrap('get'), post: wrap('post'), delete: wrap('delete'), user: res.body.user };
};
const start = (who, body) => who.post('/api/files/uploads').send(body);
const sendParts = async (upload, data) => Promise.all(upload.parts.map(async ({ partNumber, url }) => {
  const from = (partNumber - 1) * upload.partSize;
  const res = await request(app).put(url).set('Content-Type', 'application/octet-stream').send(data.subarray(from, from + upload.partSize));
  return { partNumber, etag: res.headers.etag };
}));
const finish = (who, ticket, parts) => who.post('/api/files/uploads/complete').send({ ticket, parts });
const uploadAll = async (who, data, body) => {
  const s = await start(who, { size: data.length, ...body });
  if (s.status !== 201) return s;
  return finish(who, s.body.ticket, await sendParts(s.body.upload, data));
};
const keyOf = async (id) => (await pool.query('SELECT storage_key FROM files WHERE id = $1', [id])).rows[0].storage_key;

let me;
let other;
beforeAll(async () => { me = await signUp('Uma Upload'); other = await signUp('Otto Other'); });

test('a file goes up, opens, downloads and is deleted', async () => {
  const client = (await me.post('/api/clients').send({ name: 'Avanse' })).body.client;
  const folder = (await me.post('/api/files/folders').send({ clientId: client.id, name: 'December 2026' })).body.folder;
  const res = await uploadAll(me, PDF, { name: 'Avanse दिसंबर (1).pdf', folderId: folder.id, category: 'script' });
  expect([res.status, res.body.message]).toEqual([201, 'Avanse दिसंबर (1).pdf uploaded.']);
  const { file } = res.body;
  expect(file).toMatchObject({ clientId: client.id, folderId: folder.id, category: 'script', size: PDF.length, mimeType: 'application/pdf' });
  expect(JSON.stringify(file)).not.toContain('files/ws_'); // where it's stored stays private

  // The link works without a sign-in header, but only as signed.
  const { url } = (await me.get(`/api/files/${file.id}/link`)).body;
  const opened = await request(app).get(url);
  expect([opened.status, opened.headers['content-type'], opened.headers['content-disposition']]).toEqual([200, 'application/pdf', undefined]);
  expect(opened.body.equals(PDF)).toBe(true);
  expect((await request(app).get(url.replace('d=0', 'd=1'))).status).toBe(403);
  expect((await request(app).get(url.replace(/sig=.{5}/, 'sig=xxxxx'))).status).toBe(403);
  const down = await request(app).get((await me.get(`/api/files/${file.id}/link?download=1`)).body.url);
  expect(down.headers['content-disposition']).toContain(`filename*=UTF-8''Avanse%20`);
  expect((await me.get(`/api/files/${file.id}`)).status).toBe(302);

  const onDisk = direct.localPath(await keyOf(file.id));
  expect(fs.existsSync(onDisk)).toBe(true);
  expect((await me.delete(`/api/files/${file.id}`)).status).toBe(200);
  expect((await request(app).get(url)).status).toBe(404); // gone at once, though it's still in Recently deleted
  expect(fs.existsSync(onDisk)).toBe(true);
  expect((await me.delete('/api/storage/deleted')).status).toBe(200);
  expect(fs.existsSync(onDisk)).toBe(false);
  expect((await request(app).get(url)).status).toBe(404);
});

test('a file in several parts arrives whole, and finishing twice adds it once', async () => {
  const big = Buffer.concat([PDF, Buffer.alloc(12 * 1024 * 1024, 66), Buffer.from('END')]);
  const s = await start(me, { name: 'big.pdf', size: big.length });
  expect(s.body.upload.parts).toHaveLength(2);
  const parts = await sendParts(s.body.upload, big);
  const one = await finish(me, s.body.ticket, parts);
  const two = await finish(me, s.body.ticket, parts);
  expect([one.status, two.status, two.body.file.id]).toEqual([201, 201, one.body.file.id]);
  // Cancelling after it was added must not touch it.
  await me.post('/api/files/uploads/cancel').send({ ticket: s.body.ticket });
  const stored = fs.readFileSync(direct.localPath(await keyOf(one.body.file.id)));
  expect(stored.equals(big)).toBe(true);
  await me.delete(`/api/files/${one.body.file.id}`);
  expect((await finish(me, s.body.ticket, parts)).status).toBe(400); // deleted stays deleted
});

test('refuses the wrong kind, too big, empty, and fakes', async () => {
  const count = async () => (await me.get('/api/files')).body.files.length;
  const before = await count();
  expect((await start(me, { name: 'page.html', size: 10 })).status).toBe(400);
  expect((await start(me, { name: 'a.pdf', size: 0 })).status).toBe(400);
  const biggest = await start(me, { name: 'a.pdf', size: 100 * 1024 * 1024 });
  expect(biggest.status).toBe(201);
  await me.post('/api/files/uploads/cancel').send({ ticket: biggest.body.ticket });
  expect((await start(me, { name: 'a.pdf', size: 100 * 1024 * 1024 + 1 })).status).toBe(413);

  const fake = await uploadAll(me, Buffer.from('<script>alert(1)</script>'), { name: 'fake.pdf' });
  expect([fake.status, fake.body.message]).toEqual([400, "fake.pdf doesn't look like a real .pdf file."]);

  // Says 10 bytes, sends more: thrown away.
  const s = await start(me, { name: 'liar.pdf', size: 10 });
  const id = JSON.parse(Buffer.from(s.body.ticket.split('.')[0], 'base64url')).id;
  const etag = (await request(app).put(s.body.upload.parts[0].url).set('Content-Type', 'application/octet-stream').send(PDF)).headers.etag;
  expect((await finish(me, s.body.ticket, [{ partNumber: 1, etag }])).status).toBe(400);
  expect(fs.existsSync(direct.localPath(`files/${id}.pdf`))).toBe(false);
  expect((await finish(me, s.body.ticket, [])).status).toBe(400);
  expect(await count()).toBe(before);
});

test('other accounts and other people can’t use an upload or its file', async () => {
  const client = (await me.post('/api/clients').send({ name: 'Private' })).body.client;
  expect((await start(other, { name: 'a.pdf', size: 10, clientId: client.id })).status).toBe(400);

  const s = await start(me, { name: 'mine.pdf', size: PDF.length });
  const parts = await sendParts(s.body.upload, PDF);
  expect((await finish(other, s.body.ticket, parts)).status).toBe(400);
  expect((await other.post('/api/files/uploads/cancel').send({ ticket: s.body.ticket })).status).toBe(400);
  // A changed ticket is refused.
  const [body, sig] = s.body.ticket.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), userId: other.user.id, workspaceId: other.user.workspaceId })).toString('base64url');
  expect((await finish(other, `${forged}.${sig}`, parts)).status).toBe(400);

  const { file } = (await finish(me, s.body.ticket, parts)).body;
  expect((await other.get(`/api/files/${file.id}/link`)).status).toBe(404);
  expect((await request(app).get(`/api/files/${file.id}/link`)).status).toBe(401);
  await me.delete(`/api/files/${file.id}`);
});

test('a team member can’t add files to someone else’s task', async () => {
  const owner = await as('owner');
  const task = (await owner.get('/api/tasks')).body.tasks.find((t) => t.assignedTo === 'user_emp_03');
  expect((await start(await as('employee'), { name: 'a.pdf', size: 10, taskId: task.id })).status).toBe(403);
});

test('the storage limit counts, and cancelling cleans up', async () => {
  const s = await start(me, { name: 'stop.pdf', size: PDF.length });
  await sendParts(s.body.upload, PDF);
  const id = JSON.parse(Buffer.from(s.body.ticket.split('.')[0], 'base64url')).id;
  const partsDir = `${direct.localPath(`files/${id}.pdf`)}.parts`;
  expect(fs.existsSync(partsDir)).toBe(true);
  expect((await me.post('/api/files/uploads/cancel').send({ ticket: s.body.ticket })).status).toBe(200);
  expect(fs.existsSync(partsDir)).toBe(false);

  await pool.query('UPDATE workspaces SET storage_gb = 1 WHERE id = $1', [other.user.workspaceId]);
  await pool.query(
    "INSERT INTO files (id, workspace_id, name, size, storage_key) VALUES ($1, $2, 'full.zip', $3, 'none')",
    [`full_${Date.now()}`, other.user.workspaceId, 1024 ** 3 - 1000]
  );
  const full = await start(other, { name: 'a.pdf', size: PDF.length });
  expect([full.status, full.body.message]).toEqual([413, expect.stringMatching(/1 GB of storage is full/)]);
});
