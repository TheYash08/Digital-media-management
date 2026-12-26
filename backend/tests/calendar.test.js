// The content calendar: planning, making tasks, the client's link, importing.
const { app, request } = require('./helpers');
const { pool } = require('../src/db/pool');

const PASSWORD = 'Cut-Frame-2048';
const call = (token) => {
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), delete: wrap('delete') };
};
const ok = (res) => { if (res.status >= 300) throw new Error(`${res.status} ${res.body.message}`); return res.body; };
const mail = () => `cal.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
const signUp = async (name) => {
  await pool.query('DELETE FROM rate_limits');
  const b = ok(await request(app).post('/api/auth/signup').send({ name, email: mail(), password: PASSWORD, accountType: 'agency' }));
  return { ...call(b.token), user: b.user };
};
const join = async (owner, name, role) => {
  const t = ok(await owner.post('/api/invites').send({ name, email: mail(), role })).token;
  const b = ok(await request(app).post(`/api/invites/accept/${t}`).send({ password: PASSWORD }));
  return { ...call(b.token), user: b.user };
};
let own; let lead; let ed; let other; let kesar; let avanse;
const MONTH = 'from=2031-03-01&to=2031-03-31';
const add = async (over = {}) => ok(await own.post('/api/calendar/posts').send({ clientId: kesar, title: 'Hook', platform: 'instagram', status: 'scripted', publishOn: '2031-03-10', ...over })).post;
const month = async (extra = '') => ok(await own.get(`/api/calendar/posts?${MONTH}${extra}`));
const visit = (token, path = `?${MONTH}`) => request(app).get(`/api/calendar-links/${token}${path}`);
const decide = (token, id, body) => request(app).post(`/api/calendar-links/${token}/posts/${id}/decision`).send(body);

beforeAll(async () => {
  own = await signUp('Olga Owner'); other = await signUp('Otto Other');
  lead = await join(own, 'Lee Lead', 'manager'); ed = await join(own, 'Edie Editor', 'employee');
  kesar = ok(await own.post('/api/clients').send({ name: 'Kesar' })).client.id;
  avanse = ok(await own.post('/api/clients').send({ name: 'Avanse' })).client.id;
}, 30000);

test('posts are planned, moved, and kept apart by client; ones without a date wait on the side', async () => {
  const a = await add({ title: ' Cold  brew ', caption: 'Line 1\nLine 2 #kesar', liveUrl: 'instagram.com/p/1' });
  const b = await add({ clientId: avanse, title: 'Loan myths', publishOn: '2031-03-31' });
  const c = await add({ title: 'Someday', publishOn: null, status: 'idea' });
  expect(a).toMatchObject({ title: 'Cold brew', caption: 'Line 1\nLine 2 #kesar', liveUrl: 'https://instagram.com/p/1', publishOn: '2031-03-10', clientName: 'Kesar' });
  const all = await month();
  expect(all.posts.map((p) => p.id)).toEqual([a.id, b.id]);
  expect(all.undated.map((p) => p.id)).toEqual([c.id]);
  expect((await month(`&clientId=${avanse}`)).posts.map((p) => p.id)).toEqual([b.id]);
  expect(ok(await lead.patch(`/api/calendar/posts/${c.id}`).send({ publishOn: '2031-03-01' })).post.publishOn).toBe('2031-03-01');
  expect(ok(await lead.patch(`/api/calendar/posts/${c.id}`).send({ publishOn: null })).post.publishOn).toBeNull();
  ok(await lead.delete(`/api/calendar/posts/${c.id}`));
  expect((await own.get(`/api/calendar/posts/${c.id}`)).status).toBe(404);
});

test('odd input is refused with a message', async () => {
  const p = await add();
  for (const body of [{}, { title: '' }, { title: { a: 1 } }, { title: 'x'.repeat(201) }, { caption: 'x'.repeat(5001) }, { caption: 5 }, { platform: 'constructor' }, { platform: 'myspace' }, { status: null }, { publishOn: '2031-02-30' }, { publishOn: 'x' }, { publishOn: 5 }, { liveUrl: 'javascript:alert(1)' }, { liveUrl: 5 }, { liveUrl: 'a.'.repeat(1000000) }]) {
    expect([body, (await own.patch(`/api/calendar/posts/${p.id}`).send(body)).status]).toEqual([body, 400]);
  }
  for (const q of ['', '?from=2031-03-01', '?from=2031-03-31&to=2031-03-01', '?from=2020-01-01&to=2031-01-01', '?from[]=2031-03-01&to=2031-03-31', '?from=x&to=y']) expect((await own.get(`/api/calendar/posts${q}`)).status).toBe(400);
  expect((await own.post('/api/calendar/posts').send({ title: 'No client' })).status).toBe(400);
  expect((await own.post('/api/calendar/posts').send({ title: 'x', clientId: { a: 1 } })).status).toBe(400);
});

test('a post becomes one task, and its approval makes the post ready', async () => {
  const p = await add({ title: 'Make me', status: 'shot', caption: 'Say this' });
  const both = await Promise.all([1, 2].map(() => own.post(`/api/calendar/posts/${p.id}/task`).send({ assignedTo: ed.user.id })));
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  const made = both.find((r) => r.status === 201).body.post;
  expect(both.find((r) => r.status === 409).body.taskId).toBe(made.taskId);
  expect(made).toMatchObject({ status: 'editing', taskStatus: 'not_started' });
  const task = ok(await ed.get(`/api/tasks/${made.taskId}`)).task;
  expect(task).toMatchObject({ title: 'Make me', clientId: kesar, assignedTo: ed.user.id });
  expect(task.description).toContain('Say this');
  ok(await ed.post(`/api/tasks/${task.id}/start`)); ok(await ed.post(`/api/tasks/${task.id}/submit`).send({}));
  ok(await own.post(`/api/tasks/${task.id}/approve`).send({}));
  expect(ok(await own.get(`/api/calendar/posts/${p.id}`)).post.status).toBe('approved');

  // The same from the table; and a deleted task that comes back finds its post again.
  const q = await add({ title: 'Second' });
  const t2 = ok(await own.post(`/api/calendar/posts/${q.id}/task`).send({})).post.taskId;
  ok(await own.patch('/api/tasks/table').send({ ids: [t2], changes: { status: 'finished' } }));
  expect(ok(await own.get(`/api/calendar/posts/${q.id}`)).post.status).toBe('approved');
  const { deletedId } = ok(await own.post('/api/tasks/table/delete').send({ ids: [t2] }));
  expect(ok(await own.get(`/api/calendar/posts/${q.id}`)).post.taskId).toBeNull();
  ok(await own.post(`/api/storage/deleted/${deletedId}/restore`));
  expect(ok(await own.get(`/api/calendar/posts/${q.id}`)).post.taskId).toBe(t2);
  for (const body of [{ assignedTo: 'x' }, { assignedTo: null }, { assignedTo: other.user.id }, { type: 'x' }]) expect((await own.post(`/api/calendar/posts/${(await add()).id}/task`).send(body)).status).toBe(400);
});

describe("the client's link", () => {
  let token; let mine; let theirs; let idea;
  beforeAll(async () => {
    token = ok(await own.post(`/api/calendar/links/${kesar}`).send({})).link.token;
    mine = await add({ title: 'For you', publishOn: '2031-03-20', caption: 'Private? No.' });
    theirs = await add({ title: 'SECRET Avanse', clientId: avanse, publishOn: '2031-03-20' });
    idea = await add({ title: 'SECRET idea', status: 'idea', publishOn: '2031-03-21' });
    await add({ title: 'SECRET undated', publishOn: null });
  });

  test('shows that client’s month only, with nothing internal in it', async () => {
    const res = ok(await visit(token));
    expect(res).toMatchObject({ clientName: 'Kesar', agency: 'Olga Owner' });
    expect(res.posts.some((p) => p.id === mine.id)).toBe(true);
    const text = JSON.stringify(res);
    for (const s of ['SECRET', kesar, 'task', own.user.id, own.user.workspaceId, 'Edie']) expect([s, text.includes(s)]).toEqual([s, false]);
    expect((await visit(token)).headers['cache-control']).toBe('no-store');
  });

  test('approving, asking for changes, and what happens when the words change', async () => {
    await pool.query('DELETE FROM notifications');
    expect((await decide(token, mine.id, { decision: 'approved', name: 'M', revision: 1 })).status).toBe(400);
    expect((await decide(token, mine.id, { decision: 'changes', name: 'Meera', revision: 1 })).status).toBe(400);
    expect((await decide(token, mine.id, { decision: 'delete', name: 'Meera', revision: 1 })).status).toBe(400);
    const yes = ok(await decide(token, mine.id, { decision: 'approved', name: ' Meera ', revision: 1 })).post;
    expect(yes).toMatchObject({ decision: 'approved', decisionBy: 'Meera', status: 'approved' });
    // Another day keeps the approval; other words don't.
    expect(ok(await own.patch(`/api/calendar/posts/${mine.id}`).send({ publishOn: '2031-03-22', title: 'For you' })).post).toMatchObject({ decision: 'approved', revision: 1 });
    expect(ok(await own.patch(`/api/calendar/posts/${mine.id}`).send({ caption: 'New words' })).post).toMatchObject({ decision: null, revision: 2 });
    expect((await decide(token, mine.id, { decision: 'approved', name: 'Meera', revision: 1 })).status).toBe(409);
    ok(await decide(token, mine.id, { decision: 'changes', name: 'Meera', note: 'Shorter <b>please</b>', revision: 2 }));
    expect(ok(await own.get(`/api/calendar/posts/${mine.id}`)).post).toMatchObject({ decision: 'changes', status: 'editing', decisionNote: 'Shorter <b>please</b>' });
    // One notification that keeps up, not one for each answer.
    const second = await add({ title: 'Another', publishOn: '2031-03-23' });
    ok(await decide(token, second.id, { decision: 'approved', name: 'Meera', revision: 1 }));
    const news = ok(await own.get('/api/notifications')).notifications;
    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({ message: 'Meera answered 2 posts. The latest: approved “Another”.', link: `/calendar?clientId=${kesar}&month=2031-03` });
  });

  test("another client's posts, ideas, posted ones and other links are out of reach", async () => {
    const good = { decision: 'approved', name: 'Meera', revision: 1 };
    expect((await decide(token, theirs.id, good)).status).toBe(404);
    expect((await decide(token, idea.id, good)).status).toBe(404);
    expect((await decide(token, 'nope', good)).status).toBe(404);
    const out = await add({ status: 'posted', title: 'Out' });
    expect((await decide(token, out.id, good)).status).toBe(409);
    const [id, sig] = token.split('.');
    for (const t of [id, `${id}.`, `${id}.${'x'.repeat(32)}`, `x.${sig}`, `${id}.${sig}x`, 'a'.repeat(200), '%00', "'"]) expect((await visit(t)).status).toBe(404);
    expect((await request(app).post(`/api/review-links/${token}/session`).send({ name: 'Meera' })).status).toBe(404); // not a review link
    expect((await visit(token, '')).status).toBe(400);
  });

  test('turning it off ends it at once; a new one is different', async () => {
    expect(ok(await own.post(`/api/calendar/links/${kesar}`).send({})).link.token).toBe(token); // asking again gives the same
    ok(await own.delete(`/api/calendar/links/${kesar}`));
    expect((await visit(token)).status).toBe(404);
    const next = ok(await own.post(`/api/calendar/links/${kesar}`).send({})).link.token;
    expect(next).not.toBe(token);
    expect((await visit(token)).status).toBe(404);
    expect((await visit(next)).status).toBe(200);
  });
});

test('importing a sheet: clients by name, all or nothing', async () => {
  const row = (over = {}) => ({ title: 'Imported', platform: 'youtube', status: 'scripted', publishOn: '2031-05-01', clientName: 'kesar', ...over });
  const res = ok(await own.post('/api/calendar/posts/import').send({ newClients: true, rows: [row(), row({ clientName: 'Brand new' }), row({ publishOn: null, clientId: avanse, clientName: undefined })] }));
  expect(res).toMatchObject({ count: 3, clients: 1 });
  const bad = await own.post('/api/calendar/posts/import').send({ rows: [row(), row({ platform: 'x y' })] });
  expect([bad.status, bad.body.problems]).toEqual([400, [{ row: 2, message: 'Choose a platform from the list.' }]]);
  for (const body of [{}, { rows: [null] }, { rows: [row({ clientName: '' })] }, { rows: [row({ clientName: 'Unknown one' })] }, { rows: Array(1001).fill(row()) }]) expect((await own.post('/api/calendar/posts/import').send(body)).status).toBe(400);
  expect(ok(await own.get('/api/calendar/posts?from=2031-05-01&to=2031-05-31')).posts).toHaveLength(2);
  const started = Date.now();
  ok(await own.post('/api/calendar/posts/import').send({ rows: Array.from({ length: 1000 }, () => row()) }));
  expect(Date.now() - started).toBeLessThan(4000);
});

test('team members and other accounts stay out', async () => {
  const p = await add();
  const tries = (who) => [who.get(`/api/calendar/posts?${MONTH}`), who.get(`/api/calendar/posts/${p.id}`), who.patch(`/api/calendar/posts/${p.id}`).send({ title: 'x' }), who.delete(`/api/calendar/posts/${p.id}`),
    who.post(`/api/calendar/posts/${p.id}/task`).send({}), who.post(`/api/calendar/links/${kesar}`).send({}), who.delete(`/api/calendar/links/${kesar}`), who.post('/api/calendar/posts').send({ title: 'x', clientId: kesar })];
  expect((await Promise.all(tries(ed))).map((r) => r.status)).toEqual(Array(8).fill(403));
  const theirs = await Promise.all(tries(other));
  expect(theirs.map((r) => r.status)).toEqual([200, 404, 404, 404, 404, 404, 404, 400]);
  expect(theirs[0].body).toMatchObject({ posts: [], undated: [] });
  expect(ok(await other.get(`/api/calendar/links/${kesar}`)).link).toBeNull();
  expect((await request(app).get(`/api/calendar/posts?${MONTH}`)).status).toBe(401);
});
