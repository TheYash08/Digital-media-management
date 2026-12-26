// The Tasks table: changing cells, added columns, importing and exporting.
const { app, request } = require('./helpers');
const { pool } = require('../src/db/pool');

const PASSWORD = 'Cut-Frame-2048';
const call = (token) => {
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), delete: wrap('delete') };
};
const ok = (res) => { if (res.status >= 300) throw new Error(`${res.status} ${res.body.message}`); return res.body; };
const signUp = async (name) => {
  await pool.query('DELETE FROM rate_limits');
  const b = ok(await request(app).post('/api/auth/signup').send({ name, email: `tt.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`, password: PASSWORD, accountType: 'agency' }));
  return { ...call(b.token), user: b.user };
};
const join = async (owner, name, role) => {
  const t = ok(await owner.post('/api/invites').send({ name, email: `tt.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`, role })).token;
  const b = ok(await request(app).post(`/api/invites/accept/${t}`).send({ password: PASSWORD }));
  return { ...call(b.token), user: b.user };
};
const DUE = '2031-03-04T12:30:00.000Z';
let own; let lead; let ed; let other; let client;
const add = async (title, over = {}) => ok(await own.post('/api/tasks').send({ title, type: 'video_editing', assignedTo: ed.user.id, deadline: DUE, ...over })).task.id;
const change = (who, ids, changes) => who.patch('/api/tasks/table').send({ ids, changes });
const field = async (body) => ok(await own.post('/api/tasks/fields').send(body)).field;

beforeAll(async () => {
  own = await signUp('Olga Owner');
  other = await signUp('Otto Other');
  lead = await join(own, 'Lee Lead', 'manager');
  ed = await join(own, 'Edie Editor', 'employee');
  client = ok(await own.post('/api/clients').send({ name: 'Kesar' })).client.id;
}, 30000);

describe('changing cells', () => {
  test('one cell, or the same change to many, with one notification', async () => {
    const ids = [await add('One'), await add('Two'), await add('Three')];
    await pool.query('DELETE FROM notifications');
    const res = ok(await change(lead, ids, { assignedTo: own.user.id, clientId: client, urgency: 'high', deadline: '2031-05-05T12:30:00.000Z' }));
    expect(res.tasks).toHaveLength(3);
    expect(res.tasks[0]).toMatchObject({ assignedTo: own.user.id, clientId: client, clientName: 'Kesar', urgency: 'high', deadline: '2031-05-05T12:30:00.000Z' });
    const news = ok(await own.get('/api/notifications')).notifications;
    expect(news.map((n) => n.message)).toEqual([expect.stringMatching(/^Lee Lead assigned you 3 tasks, starting with/)]);
    expect((await change(lead, [ids[0]], { title: '  New   name ' })).body.tasks[0].title).toBe('New name');
    expect((await change(lead, ids, { title: 'Same' })).status).toBe(400);
  });

  test('status keeps the dates pay and reports go by', async () => {
    const id = await add('Dates');
    const dates = async () => (await pool.query('SELECT status, started_at, submitted_at, approved_at, finished_at FROM tasks WHERE id = $1', [id])).rows[0];
    ok(await change(own, [id], { status: 'finished' }));
    const first = await dates();
    expect(first.finished_at && first.started_at).toBeTruthy();
    ok(await change(own, [id], { status: 'finished' }));
    expect((await dates()).finished_at).toEqual(first.finished_at); // approving twice doesn't move the pay to another month
    ok(await change(own, [id], { status: 'in_progress' }));
    expect(await dates()).toMatchObject({ status: 'in_progress', finished_at: null, approved_at: null, submitted_at: null });
    ok(await change(own, [id], { status: 'not_started' }));
    expect((await dates()).started_at).toBeNull();
    expect((await change(own, [id], { status: 'changes_requested' })).body.message).toMatch(/what to fix/);
  });

  test('team members can only fill in added columns, on their own tasks', async () => {
    const f = await field({ name: 'Footage', type: 'link' });
    const [mine, theirs] = [await add('Mine'), await add('Theirs', { assignedTo: lead.user.id })];
    expect(ok(await change(ed, [mine], { custom: { [f.id]: 'drive.google.com/x' } })).tasks[0].custom).toEqual({ [f.id]: 'https://drive.google.com/x' });
    expect((await change(ed, [mine], { status: 'finished' })).status).toBe(403);
    expect((await change(ed, [mine], { custom: { [f.id]: 'a.com' }, title: 'x' })).status).toBe(403);
    expect((await change(ed, [mine, theirs], { custom: { [f.id]: 'a.com' } })).status).toBe(403);
    for (const [m, url] of [['post', '/fields'], ['patch', `/fields/${f.id}`], ['delete', `/fields/${f.id}`], ['post', '/table/delete'], ['post', '/import']]) {
      expect((await ed[m](`/api/tasks${url}`).send({ name: 'x', type: 'text', ids: [mine], rows: [{}] })).status).toBe(403);
    }
  });

  test('odd input gets a clear answer and changes nothing', async () => {
    const id = await add('Odd');
    const before = ok(await own.get(`/api/tasks/${id}`)).task;
    const bad = [{}, null, [], 'x', { nope: 1 }, { title: '' }, { title: { a: 1 } }, { title: 'x'.repeat(201) }, { type: 'constructor' }, { urgency: 5 }, { status: '__proto__' }, { status: null },
      { deadline: 'soon' }, { deadline: null }, { deadline: '20261-01-01' }, { deadline: 5 }, { assignedTo: 'nobody' }, { assignedTo: '' }, { assignedTo: ['x'] }, { assignedTo: other.user.id }, { clientId: 'nope' }, { clientId: { a: 1 } },
      { custom: 'x' }, { custom: ['x'] }, { custom: { tf_none: 'x' } }, { custom: { constructor: 'x' } }];
    for (const changes of bad) { const s = (await change(own, [id], changes)).status; expect([changes, s >= 400 && s < 500]).toEqual([changes, true]); }
    for (const ids of [undefined, [], 'x', [5], [null], Array(201).fill(0).map((_, i) => `t${i}`), ['gone']]) {
      const s = (await change(own, ids, { urgency: 'low' })).status;
      expect(s >= 400 && s < 500).toBe(true);
    }
    expect(ok(await own.get(`/api/tasks/${id}`)).task).toEqual(before);
  });

  test("another account's tasks and columns can't be reached", async () => {
    const f = await field({ name: 'Private', type: 'text' });
    const id = await add('Private task');
    expect((await change(other, [id], { title: 'Taken' })).status).toBe(404);
    const theirs = ok(await other.post('/api/tasks').send({ title: 'T', type: 'video_editing', assignedTo: other.user.id, deadline: DUE })).task.id;
    expect((await change(other, [theirs], { custom: { [f.id]: 'x' } })).status).toBe(409);
    expect((await change(other, [theirs], { clientId: client })).status).toBe(400);
    expect((await change(other, [theirs], { assignedTo: ed.user.id })).status).toBe(400);
    expect((await other.patch(`/api/tasks/fields/${f.id}`).send({ name: 'x' })).status).toBe(404);
    expect((await other.delete(`/api/tasks/fields/${f.id}`)).status).toBe(404);
    expect((await other.post('/api/tasks/table/delete').send({ ids: [id] })).status).toBe(404);
    expect(ok(await other.get('/api/tasks/fields')).fields).toEqual([]);
    expect(ok(await other.post('/api/tasks/export').send({ ids: [id] })).count).toBe(0);
    // Mixed in with their own, it is simply not there.
    expect(ok(await change(other, [theirs, id], { urgency: 'low' })).tasks.map((t) => t.id)).toEqual([theirs]);
  });

  test('two people changing the same tasks at once both get through', async () => {
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push(await add(`Race ${i}`));
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => change(i % 2 ? own : lead, i % 2 ? ids : [...ids].reverse(), { urgency: i % 3 ? 'low' : 'high' })));
    expect(all.map((r) => r.status)).toEqual(Array(12).fill(200));
  });
});

describe('blocks of cells and undo', () => {
  const block = (who, rows) => who.patch('/api/tasks/table').send({ rows });
  // What the browser sends to take back what was just done, and to do it again.
  const reverse = (done) => done.map((d) => ({ id: d.id, changes: d.before, was: d.after }));
  const get = async (id) => ok(await own.get(`/api/tasks/${id}`)).task;

  test('each row gets its own values; what can’t be saved is named, the rest is saved', async () => {
    const f = await field({ name: 'Takes', type: 'number' });
    const [a, b, c] = [await add('Block A'), await add('Block B'), await add('Block C')];
    await pool.query('DELETE FROM notifications');
    const res = ok(await block(lead, [
      { id: a, changes: { title: 'A2', assignedTo: lead.user.id, custom: { [f.id]: '3' } } },
      { id: b, changes: { title: '', assignedTo: own.user.id, custom: { [f.id]: 'three' } } },
      { id: c, changes: { status: 'changes_requested', assignedTo: own.user.id, deadline: '2031-06-01T12:30:00.000Z' } },
      { id: 'gone', changes: { title: 'x' } }
    ]));
    expect(res.problems).toEqual([
      { id: b, key: 'title', message: 'A task needs a name.' }, { id: b, key: f.id, message: 'Takes needs a number.' },
      { id: c, key: 'status', message: expect.stringMatching(/what to fix/) }, { id: 'gone', key: 'title', message: 'This task is not there any more.' }
    ]);
    expect(res.done).toEqual(expect.arrayContaining([
      { id: a, before: { title: 'Block A', assignedTo: ed.user.id, custom: { [f.id]: null } }, after: { title: 'A2', assignedTo: lead.user.id, custom: { [f.id]: 3 } } },
      { id: b, before: { assignedTo: ed.user.id }, after: { assignedTo: own.user.id } }
    ]));
    expect(await get(b)).toMatchObject({ title: 'Block B', assignedTo: own.user.id, custom: {} });
    expect(await get(c)).toMatchObject({ status: 'not_started', deadline: '2031-06-01T12:30:00.000Z' });
    expect(ok(await own.get('/api/notifications')).notifications.map((n) => n.message)).toEqual([expect.stringMatching(/assigned you 2 tasks/)]);
  });

  test('undo and redo put back exactly what was there, and tell nobody again', async () => {
    const f = await field({ name: 'Mood', type: 'text' });
    const id = await add('Undo me', { clientId: client });
    ok(await change(own, [id], { custom: { [f.id]: 'calm' } }));
    const before = await get(id);
    const { done } = ok(await block(own, [{ id, changes: { title: 'Changed', clientId: null, urgency: 'high', deadline: '2031-07-07T01:00:00.000Z', assignedTo: lead.user.id, custom: { [f.id]: null } } }]));
    expect((await get(id)).custom).toEqual({});
    await pool.query('DELETE FROM notifications');
    const undone = ok(await block(own, reverse(done)));
    expect(undone.problems).toEqual([]);
    const same = ({ title, clientId, urgency, deadline, assignedTo, custom }) => ({ title, clientId, urgency, deadline, assignedTo, custom });
    expect(same(await get(id))).toEqual(same(before));
    ok(await block(own, reverse(undone.done)));
    expect(await get(id)).toMatchObject({ title: 'Changed', clientId: null, custom: {} });
    expect((await pool.query('SELECT COUNT(*)::int AS n FROM notifications')).rows[0].n).toBe(0);
  });

  test('undo leaves a newer change by somebody else alone, cell by cell', async () => {
    const [a, b] = [await add('Mine 1'), await add('Mine 2')];
    const { done } = ok(await block(own, [{ id: a, changes: { urgency: 'high', title: 'Mine 1b' } }, { id: b, changes: { urgency: 'high' } }]));
    ok(await change(lead, [a], { urgency: 'low' }));
    const res = ok(await block(own, reverse(done)));
    expect(res.problems).toEqual([{ id: a, key: 'urgency', code: 'NEWER', message: expect.stringMatching(/changed it since/) }]);
    expect(await get(a)).toMatchObject({ urgency: 'low', title: 'Mine 1' });
    expect((await get(b)).urgency).toBe('medium');
    // Pressing undo twice at the same moment does it once.
    const { done: again } = ok(await block(own, [{ id: b, changes: { title: 'Once' } }]));
    const both = (await Promise.all([block(own, reverse(again)), block(own, reverse(again))])).map(ok);
    expect(both.map((r) => r.done.length).sort()).toEqual([0, 1]);
  });

  test('undo restores the day a task was approved, so pay stays in its month', async () => {
    const id = await add('Paid work');
    ok(await change(own, [id], { status: 'finished' }));
    await pool.query("UPDATE tasks SET finished_at = '2030-11-05T10:00:00Z', approved_at = '2030-11-05T10:00:00Z' WHERE id = $1", [id]);
    const { done } = ok(await change(own, [id], { status: 'in_progress' }));
    expect((await get(id)).finishedAt).toBeNull();
    ok(await block(own, reverse(done)));
    expect(await get(id)).toMatchObject({ status: 'finished', finishedAt: '2030-11-05T10:00:00.000Z', approvedAt: '2030-11-05T10:00:00.000Z' });
    // Approving it again for real, later, counts from that day.
    ok(await change(own, [id], { status: 'in_progress' }));
    ok(await change(own, [id], { status: 'finished' }));
    expect((await get(id)).finishedAt.slice(0, 4)).not.toBe('2030');
  });

  test('undo can put back “Changes asked”, an archived client and nobody', async () => {
    const id = await add('Odd past');
    const old = ok(await own.post('/api/clients').send({ name: 'Past client' })).client.id;
    await pool.query("UPDATE tasks SET status = 'changes_requested', client_id = $2, assigned_to = NULL WHERE id = $1", [id, old]);
    ok(await own.patch(`/api/clients/${old}`).send({ status: 'archived' }));
    const { done } = ok(await block(own, [{ id, changes: { status: 'in_progress', clientId: null, assignedTo: ed.user.id } }]));
    expect(ok(await block(own, reverse(done))).problems).toEqual([]);
    expect(await get(id)).toMatchObject({ status: 'changes_requested', clientId: old, assignedTo: null });
    // Without being an undo, none of that is allowed.
    const plain = ok(await block(own, [{ id: await add('Plain'), changes: { status: 'changes_requested', clientId: old, assignedTo: null } }]));
    expect(plain.problems.map((x) => x.key).sort()).toEqual(['assignedTo', 'clientId', 'status']);
  });

  test('team members and other accounts get no further than with single cells', async () => {
    const f = await field({ name: 'Crew note', type: 'text' });
    const [mine, theirs] = [await add('Edie’s'), await add('Lee’s', { assignedTo: lead.user.id })];
    const res = ok(await block(ed, [{ id: mine, changes: { status: 'finished', custom: { [f.id]: 'ok' } } }, { id: theirs, changes: { custom: { [f.id]: 'no' } } }]));
    expect(res.problems.map((x) => [x.id, x.key])).toEqual([[mine, 'status'], [theirs, f.id]]);
    expect(res.tasks.map((t) => t.id)).toEqual([mine]); // nothing of the other task comes back
    expect(await get(mine)).toMatchObject({ status: 'not_started', custom: { [f.id]: 'ok' } });
    expect((await get(theirs)).custom).toEqual({});
    // Calling it an undo opens no door.
    expect(ok(await block(ed, [{ id: mine, changes: { status: 'finished' }, was: { status: 'not_started' } }])).done).toEqual([]);
    expect((await block(other, [{ id: mine, changes: { title: 'Taken' }, was: { title: 'Edie’s' } }])).status).toBe(404);
    const own2 = ok(await other.post('/api/tasks').send({ title: 'T', type: 'video_editing', assignedTo: other.user.id, deadline: DUE })).task.id;
    const mixed = ok(await block(other, [{ id: own2, changes: { clientId: client, assignedTo: ed.user.id, custom: { [f.id]: 'x' } } }, { id: mine, changes: { title: 'Taken' } }]));
    expect([mixed.done, mixed.problems.length, mixed.tasks.map((t) => t.id)]).toEqual([[], 4, [own2]]);
    // An undo can't bring in another account's client either.
    expect(ok(await block(other, [{ id: own2, changes: { clientId: client }, was: { clientId: null } }])).done).toEqual([]);
  });

  test('odd blocks are refused, and 200 rows are quick', async () => {
    const id = await add('Odd block');
    for (const rows of [[], 'x', {}, null, [null], [5], [{ id }], [{ id: 5, changes: {} }], [{ id, changes: {} }], [{ id, changes: [] }], [{ id, changes: { custom: [] } }], [{ id, changes: { nope: 1 } }], [{ id, changes: { constructor: 1 } }],
      [{ id, changes: { title: 'x' } }, { id, changes: { title: 'y' } }], Array.from({ length: 201 }, (_, i) => ({ id: `t${i}`, changes: { title: 'x' } }))]) {
      const res = await block(own, rows);
      expect([rows, res.status >= 400 && res.status < 500]).toEqual([rows, true]);
    }
    for (const was of ['x', [], { title: { a: 1 } }, { deadline: 'soon' }, { custom: 'x' }]) expect((await block(own, [{ id, changes: { title: 'Odd block', deadline: DUE }, was }])).status).toBe(200);
    expect(await get(id)).toMatchObject({ title: 'Odd block', deadline: DUE });
    const f = await field({ name: 'Speed', type: 'text' });
    ok(await own.post('/api/tasks/import').send({ rows: Array.from({ length: 200 }, (_, i) => ({ title: `Quick ${i}`, type: 'video_editing', assignedTo: ed.user.id, deadline: DUE })) }));
    const ids = ok(await own.get('/api/tasks?limit=200&search=Quick ')).tasks.map((t) => t.id);
    const started = Date.now();
    const { done } = ok(await block(own, ids.map((x, i) => ({ id: x, changes: { title: `Quicker ${i}`, status: 'in_progress', clientId: client, custom: { [f.id]: `v${i}` } } }))));
    expect(done).toHaveLength(200);
    ok(await block(own, reverse(done)));
    expect(Date.now() - started).toBeLessThan(3000);
    console.info('200 rows changed and undone in', Date.now() - started, 'ms');
    await pool.query("DELETE FROM tasks WHERE title LIKE 'Quick%'");
  });
});

describe('added columns', () => {
  test('each kind keeps what fits and refuses the rest', async () => {
    const id = await add('Cells');
    const [text, number, date, select, link] = [await field({ name: 'Note', type: 'text' }), await field({ name: 'Budget', type: 'number' }), await field({ name: 'Shoot day', type: 'date' }),
      await field({ name: 'Format', type: 'select', options: ['Reel', 'reel ', 'Short', '', 5] }), await field({ name: 'Ref', type: 'link' })];
    expect(select.options).toEqual(['Reel', 'Short']);
    const res = ok(await change(own, [id], { custom: { [text.id]: ' hi ', [number.id]: '₹1,25,000.50', [date.id]: '2031-02-28', [select.id]: 'short', [link.id]: 'https://x.com/a' } }));
    expect(res.tasks[0].custom).toEqual({ [text.id]: 'hi', [number.id]: 125000.5, [date.id]: '2031-02-28', [select.id]: 'Short', [link.id]: 'https://x.com/a' });
    for (const [f, v] of [[number, 'ten'], [number, 'Infinity'], [date, '2031-02-30'], [date, 'x'], [select, 'Film'], [link, 'javascript:alert(1)'], [link, 'data:text/html,x'], [link, 'a b'], [text, { a: 1 }], [text, 'x'.repeat(2001)], [link, 'a.'.repeat(1000000)]]) {
      expect([v, (await change(own, [id], { custom: { [f.id]: v } })).status]).toEqual([v, 400]);
    }
    expect(ok(await change(own, [id], { custom: { [text.id]: '', [number.id]: 0 } })).tasks[0].custom).toMatchObject({ [number.id]: 0 });
    expect((await own.post('/api/tasks/fields').send({ name: 'note', type: 'text' })).status).toBe(409);
    expect((await own.patch(`/api/tasks/fields/${select.id}`).send({ options: 5 })).status).toBe(400);
    expect((await own.post('/api/tasks/fields').send({ name: 'Formula', type: 'formula' })).status).toBe(400);
    ok(await own.delete(`/api/tasks/fields/${number.id}`));
    expect(Object.keys(ok(await own.get(`/api/tasks/${id}`)).task.custom)).not.toContain(number.id);
  });
});

describe('importing', () => {
  const row = (over = {}) => ({ title: 'Row', type: 'video_editing', assignedTo: ed.user.id, deadline: DUE, ...over });
  const count = async () => Number((await pool.query('SELECT COUNT(*) FROM tasks WHERE workspace_id = $1', [own.user.workspaceId])).rows[0].count);

  test('rows, new clients and new columns arrive together, in order', async () => {
    await pool.query('DELETE FROM notifications');
    const format = ok(await own.get('/api/tasks/fields')).fields.find((f) => f.name === 'Format');
    const res = ok(await own.post('/api/tasks/import').send({
      newClients: true, newFields: [{ key: 'c7', name: 'Episode', type: 'number' }],
      rows: [row({ title: 'First', clientName: 'kesar', custom: { c7: '1', [format.id]: 'Carousel' } }), row({ title: 'Second', clientName: ' Avanse ' }), row({ title: 'Third', clientName: 'AVANSE' }),
        row({ title: 'Old one', status: 'finished', deadline: '2025-04-05T12:30:00.000Z' })]
    }));
    expect(res).toMatchObject({ count: 4, clients: 1, fields: 1 });
    const { tasks } = ok(await own.get('/api/tasks?limit=4'));
    expect(tasks.map((t) => [t.title, t.clientName, t.status])).toEqual([['First', 'Kesar', 'not_started'], ['Second', 'Avanse', 'not_started'], ['Third', 'Avanse', 'not_started'], ['Old one', null, 'finished']]);
    expect(tasks[3].finishedAt).toBe('2025-04-05T12:30:00.000Z'); // not this month's pay
    expect(Object.values(tasks[0].custom).sort()).toEqual([1, 'Carousel']);
    expect(ok(await own.get('/api/tasks/fields')).fields.find((f) => f.name === 'Format').options).toContain('Carousel');
    expect(ok(await ed.get('/api/notifications')).notifications.map((n) => n.title)).toEqual(['3 New Tasks Assigned']);
  });

  test('one bad row stops all of it, and says which', async () => {
    const [before, fieldsBefore] = [await count(), ok(await own.get('/api/tasks/fields')).fields.length];
    const res = await own.post('/api/tasks/import').send({ newClients: true, newFields: [{ key: 'a', name: 'Leftover', type: 'text' }], rows: [row({ clientName: 'Never made' }), row({ title: ' ' }), row({ deadline: 'x' })] });
    expect(res.status).toBe(400);
    expect(res.body.problems).toEqual([{ row: 2, message: 'A task needs a name.' }, { row: 3, message: 'The due date must be a real date.' }]);
    expect(await count()).toBe(before);
    expect(ok(await own.get('/api/tasks/fields')).fields).toHaveLength(fieldsBefore);
    expect(ok(await own.get('/api/clients')).clients.map((c) => c.name)).not.toContain('Never made');
  });

  test('odd rows, too many rows, and clients added by a Project Leader are refused', async () => {
    for (const body of [{}, { rows: 'x' }, { rows: [] }, { rows: [null] }, { rows: ['x'] }, { rows: [row({ assignedTo: other.user.id })] }, { rows: [row({ custom: { constructor: 'x' } })] }, { rows: [row({ clientName: 'Unknown' })] },
      { rows: [row({ description: { a: 1 } })] }, { rows: Array(1001).fill(row()) }, { rows: [row()], newFields: [{ key: 'a' }] }, { rows: [row()], newFields: [null] }]) {
      const s = (await own.post('/api/tasks/import').send(body)).status;
      expect(s >= 400 && s < 500).toBe(true);
    }
    expect((await lead.post('/api/tasks/import').send({ newClients: true, rows: [row({ clientName: 'Lead’s own' })] })).status).toBe(403);
    expect((await lead.post('/api/tasks/import').send({ rows: [row()] })).status).toBe(201);
  });

  test('a thousand rows go in quickly', async () => {
    const before = await count();
    const started = Date.now();
    ok(await own.post('/api/tasks/import').send({ rows: Array.from({ length: 1000 }, (_, i) => row({ title: `Bulk ${i}` })) }));
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await count()).toBe(before + 1000);
  });
});

describe('export, sorting and deleting', () => {
  test('a CSV with every column, and no formulas in it', async () => {
    const id = await add('=HYPERLINK("http://evil.example","x")', { description: 'a, "b"\nc', clientId: client });
    const { csv } = ok(await own.post('/api/tasks/export').send({ ids: [id] }));
    const [head, line] = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(head).toMatch(/^Task,Assignee,Status,Due date,Client,Kind of work,Urgency,Brief,Added,Approved,/);
    expect(line).toContain('"\'=HYPERLINK(""http://evil.example"",""x"")",Edie Editor,Not started,2031-03-04,Kesar');
    expect(csv).toContain('"a, ""b""\nc"');
    // A team member's export has only their own work.
    await add('Not Edie’s', { assignedTo: lead.user.id });
    expect(ok(await ed.post('/api/tasks/export').send({})).csv).not.toContain('Not Edie’s');
  });

  test('sorts by any column, and ignores anything else', async () => {
    for (const sort of ['title', 'assignee', 'client', 'status', 'urgency', 'deadline', 'created']) {
      expect((await own.get(`/api/tasks?limit=5&sort=${sort}&dir=desc`)).status).toBe(200);
    }
    const { tasks } = ok(await own.get('/api/tasks?limit=50&sort=title'));
    const titles = tasks.map((t) => t.title.toLowerCase());
    expect(titles).toEqual([...titles].sort());
    for (const sort of ['constructor', '1;DROP TABLE tasks', '__proto__']) expect((await own.get('/api/tasks').query({ limit: 5, sort })).status).toBe(200);
  });

  test('many can be deleted, and brought back together', async () => {
    const ids = [await add('Gone 1'), await add('Gone 2')];
    const res = ok(await lead.post('/api/tasks/table/delete').send({ ids }));
    expect(res.count).toBe(2);
    expect((await own.get(`/api/tasks/${ids[0]}`)).status).toBe(404);
    ok(await own.post(`/api/storage/deleted/${res.deletedId}/restore`));
    expect((await own.get(`/api/tasks/${ids[1]}`)).status).toBe(200);
  });
});
