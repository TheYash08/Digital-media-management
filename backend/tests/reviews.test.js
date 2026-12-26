// The review room: voice notes, files, reactions, unread, captions, and
// fetching only what changed. As the team, and as a client with a link.
const fs = require('fs');
const { app, request, as } = require('./helpers');
const { pool, inWorkspace } = require('../src/db/pool');
const storage = require('../src/services/videoStorage');
const realDb = require('../src/services/reviewDb');

// Outside a request there is no workspace, so set the demo one.
const query = (text, params) => pool.query(text, params);
const reviewDb = new Proxy(realDb, { get: (t, k) => (k === 'newId' ? t[k] : (...a) => inWorkspace('ws_main', () => t[k](...a))) });

let owner; let emp; let project; let item; let asset; let token; let session; let other;
const link = (path) => `/api/review-links/${token}${path}`;
const guest = {
  get: (p) => request(app).get(link(p)).set('X-Review-Session', session),
  post: (p, b) => request(app).post(link(p)).set('X-Review-Session', session).send(b),
  put: (p, b) => request(app).put(link(p)).set('X-Review-Session', session).send(b)
};

// Reserve, send the bytes, finish. `start` and `finish` differ for team and client.
const upload = async (start, finish, meta, bytes) => {
  const res = await start({ ...meta, size: bytes.length });
  if (res.status !== 201) return res;
  const put = await request(app).put(res.body.upload.parts[0].url).set('Content-Type', 'application/octet-stream').send(bytes);
  const done = await finish(res.body.id, { parts: [{ partNumber: 1, etag: put.headers.etag }] });
  return { ...done, id: res.body.id };
};
const asTeam = (who, meta, bytes = Buffer.from('hello')) => upload(
  (b) => who.post(`/api/reviews/assets/${asset}/attachments`).send(b),
  (id, b) => who.post(`/api/reviews/attachments/${id}/complete`).send(b), meta, bytes
);
const asGuest = (meta, bytes = Buffer.from('voice')) => upload(
  (b) => guest.post('/attachments', { assetId: asset, ...b }), (id, b) => guest.post(`/attachments/${id}/complete`, b), meta, bytes
);
const makeItem = async (name) => {
  const i = await reviewDb.createItem({ projectId: project, name, createdBy: 'user_owner_01' });
  const a = await reviewDb.createAsset({
    id: reviewDb.newId('ra'), itemId: i.id, name: 'cut.mp4', size: 10, mimeType: 'video/mp4', durationMs: 12000, width: 1920, height: 1080, fps: 25,
    storageKey: `review/test/${i.id}.mp4`, uploadedBy: 'user_owner_01', uploadedByName: 'Aryan Sharma', storageMode: 'local'
  });
  await reviewDb.markReady(a.id);
  return { item: i.id, asset: a.id };
};

beforeAll(async () => {
  owner = await as('owner');
  emp = await as('employee');
  project = (await owner.post('/api/reviews/projects').send({ name: 'Review test' })).body.project.id;
  ({ item, asset } = await makeItem('First'));
  other = await makeItem('Second');
  token = (await owner.post('/api/reviews/links').send({ itemId: item })).body.link.token;
  session = (await request(app).post(link('/session')).send({ name: 'Meera' })).body.session;
});
test('a client can send a voice note without writing anything', async () => {
  const up = await asGuest({ kind: 'voice', name: 'voice.webm', durationMs: 4200, peaks: [5, 200, 'x'] });
  expect(up.status).toBe(200);
  const res = await guest.post('/comments', { assetId: asset, body: '', timeMs: 1000, attachments: [up.id] });
  expect(res.status).toBe(201);
  expect(res.body.comment.attachments[0]).toMatchObject({ kind: 'voice', durationMs: 4200, mimeType: 'audio/webm', peaks: [5, 100, 0] });

  const file = await request(app).get(res.body.comment.attachments[0].url);
  expect(file.status).toBe(200);
  expect(file.headers['content-type']).toMatch('audio/webm');
  // A changed link is refused, and so is reusing the file on another comment.
  expect((await request(app).get(res.body.comment.attachments[0].url.replace('d=0', 'd=1'))).status).toBe(403);
  expect((await guest.post('/comments', { assetId: asset, body: 'again', attachments: [up.id] })).status).toBe(400);
});

test('an empty comment, a web page and an oversized file are refused', async () => {
  expect((await guest.post('/comments', { assetId: asset, body: '  ' })).status).toBe(400);
  expect((await asGuest({ kind: 'file', name: 'page.html' })).status).toBe(400);
  expect((await asGuest({ kind: 'file', name: 'x.constructor' })).status).toBe(400);
  expect((await asGuest({ kind: 'voice', name: 'v.webm', durationMs: 6 * 60 * 1000 })).status).toBe(400);
  expect((await owner.post(`/api/reviews/assets/${asset}/attachments`).send({ name: 'a.pdf', size: 26 * 1024 * 1024 })).status).toBe(400);
});

test('nobody can attach someone else’s upload', async () => {
  const up = await asTeam(owner, { name: 'brief.pdf' });
  expect(up.status).toBe(200);
  expect((await guest.post('/comments', { assetId: asset, body: 'x', attachments: [up.id] })).status).toBe(400);
  expect((await emp.post(`/api/reviews/assets/${asset}/comments`).send({ body: 'x', attachments: [up.id] })).status).toBe(400);
  expect((await guest.post(`/attachments/${up.id}/complete`, { parts: [] })).status).toBe(404);
  // Nor put a file meant for one video on another.
  expect((await owner.post(`/api/reviews/assets/${other.asset}/comments`).send({ body: 'x', attachments: [up.id] })).status).toBe(400);
});

test('reactions count once per person, and can be taken back', async () => {
  const c = (await owner.post(`/api/reviews/assets/${asset}/comments`).send({ body: 'React to me' })).body.comment;
  await guest.put(`/comments/${c.id}/reactions`, { emoji: '👍', on: true });
  await guest.put(`/comments/${c.id}/reactions`, { emoji: '👍', on: true });
  const mine = await owner.put(`/api/reviews/comments/${c.id}/reactions`).send({ emoji: '👍', on: true });
  expect(mine.body.comment.reactions).toEqual([{ emoji: '👍', count: 2, names: ['Meera', expect.any(String)], mine: true }]);
  const off = await guest.put(`/comments/${c.id}/reactions`, { emoji: '👍', on: false });
  expect(off.body.comment.reactions[0]).toMatchObject({ count: 1, mine: false });
  expect((await guest.put(`/comments/${c.id}/reactions`, { emoji: '<b>', on: true })).status).toBe(400);
});

test('a client never sees team-only comments, their files or their changes', async () => {
  const since = (await guest.get('/review')).body.now;
  const up = await asTeam(owner, { name: 'secret.pdf' });
  const c = (await owner.post(`/api/reviews/assets/${asset}/comments`).send({ body: 'Team only', internal: true, attachments: [up.id] })).body.comment;
  const seen = await guest.get(`/changes?since=${encodeURIComponent(since)}`);
  expect(seen.status).toBe(200);
  expect(JSON.stringify(seen.body)).not.toMatch(c.id);
  expect(JSON.stringify((await guest.get('/review')).body)).not.toMatch('Team only');
  expect((await guest.put(`/comments/${c.id}/reactions`, { emoji: '👍', on: true })).status).toBe(404);
  // Nor anything on a video outside the link.
  expect((await guest.post('/attachments', { assetId: other.asset, name: 'a.png', size: 5 })).status).toBe(404);
  expect((await guest.get(`/captions?asset=${other.asset}`)).status).toBe(404);
});

test('changes: a new, a done and a deleted comment, and a stamp that only moves for the video', async () => {
  const first = (await owner.get(`/api/reviews/items/${item}`)).body;
  const c = (await owner.post(`/api/reviews/assets/${asset}/comments`).send({ body: 'Fresh' })).body.comment;
  const url = `/api/reviews/items/${item}/changes?since=${encodeURIComponent(first.now)}`;
  let res = await owner.get(url);
  expect(res.body.comments.some((x) => x.id === c.id)).toBe(true);
  expect(res.body.stamp).toBe(first.stamp);

  await owner.patch(`/api/reviews/comments/${c.id}`).send({ resolved: true });
  res = await owner.get(url);
  expect(res.body.comments.find((x) => x.id === c.id).resolved).toBe(true);

  // Deleting takes the attached file with it, in the database and on disk.
  const up = await asTeam(owner, { name: 'note.txt' });
  const reply = (await owner.post(`/api/reviews/assets/${asset}/comments`).send({ body: 'r', parentId: c.id, attachments: [up.id] })).body.comment;
  const key = (await reviewDb.getAttachment(up.id)).storageKey;
  expect(fs.existsSync(storage.localPath(key))).toBe(true);
  await owner.delete(`/api/reviews/comments/${c.id}`);
  res = await owner.get(url);
  expect(res.body.removed).toEqual(expect.arrayContaining([c.id, reply.id]));
  expect(fs.existsSync(storage.localPath(key))).toBe(false);
  const { rows } = await query('SELECT body FROM review_comments WHERE id = $1', [c.id]);
  expect(rows[0].body).toBe('');
  expect((await owner.get(`/api/reviews/items/${item}`)).body.comments.some((x) => x.id === c.id)).toBe(false);

  await owner.patch(`/api/reviews/items/${item}`).send({ label: 'in_progress' });
  expect((await owner.get(url)).body.stamp).not.toBe(first.stamp);
  expect((await owner.get(`/api/reviews/items/${item}/changes`)).status).toBe(400);
});

test('unread marks are per person; next and previous stay in the folder', async () => {
  await owner.post(`/api/reviews/items/${item}/seen`);
  expect((await owner.get(`/api/reviews/items/${item}`)).body.seenAt).toBeTruthy();
  const mine = (await emp.get(`/api/reviews/items/${item}`)).body;
  expect(mine.seenAt).toBeNull();
  expect(mine.neighbours).toEqual({ position: 1, total: 2, prev: null, next: other.item });
});

test('captions: add, read as team and client, refuse other files, remove', async () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nHello\n';
  expect((await owner.put(`/api/reviews/assets/${asset}/captions`).send({ name: 'a.srt', body: 'nope' })).status).toBe(400);
  expect((await owner.put(`/api/reviews/assets/${asset}/captions`).send({ name: 'a.srt', body: srt })).status).toBe(200);
  expect((await guest.get('/review')).body.assets[0].captions).toBe(true);
  expect((await guest.get(`/captions?asset=${asset}`)).body.captions.body).toBe(srt);
  await owner.delete(`/api/reviews/assets/${asset}/captions`);
  expect((await guest.get(`/captions?asset=${asset}`)).body.captions).toBeNull();
});

test('search finds videos, and treats % as a character', async () => {
  expect((await emp.get('/api/reviews/search?q=secon')).body.items.map((i) => i.id)).toEqual([other.item]);
  expect((await emp.get('/api/reviews/search?q=%25%25')).body.items).toEqual([]);
});

test('uploads nobody sent are cleaned up after a day', async () => {
  const up = await asTeam(owner, { name: 'left.txt' });
  expect((await reviewDb.takeUnsentAttachments()).length).toBe(0);
  await query("UPDATE review_attachments SET created_at = NOW() - INTERVAL '2 days' WHERE id = $1", [up.id]);
  const gone = await reviewDb.takeUnsentAttachments();
  expect(gone.map((f) => f.id)).toEqual([up.id]);
  await Promise.all(gone.map((f) => storage.remove({ key: f.storageKey, status: 'ready' })));
});

// Last: it removes everything the tests above made.
test('deleting a project removes the files on its comments', async () => {
  const files = await reviewDb.attachmentsOn([asset]);
  expect(files.length).toBeGreaterThan(0);
  expect((await owner.delete(`/api/reviews/projects/${project}`)).status).toBe(200);
  expect((await owner.delete('/api/storage/deleted')).status).toBe(200);
  files.forEach((f) => expect(fs.existsSync(storage.localPath(f.storageKey))).toBe(false));
});
