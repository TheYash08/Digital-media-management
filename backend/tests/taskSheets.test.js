// Sheets: saved views of the task list, by client, month or both.
const { app, request } = require('./helpers');
const { pool } = require('../src/db/pool');

const PASSWORD = 'Cut-Frame-2048';
const call = (token) => {
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), put: wrap('put'), delete: wrap('delete') };
};
const ok = (res) => { if (res.status >= 300) throw new Error(`${res.status} ${res.body.message}`); return res.body; };
const email = () => `ts.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
const signUp = async (name) => {
  await pool.query('DELETE FROM rate_limits');
  const b = ok(await request(app).post('/api/auth/signup').send({ name, email: email(), password: PASSWORD, accountType: 'agency' }));
  return { ...call(b.token), user: b.user };
};
const join = async (owner, name, role) => {
  const t = ok(await owner.post('/api/invites').send({ name, email: email(), role })).token;
  const b = ok(await request(app).post(`/api/invites/accept/${t}`).send({ password: PASSWORD }));
  return { ...call(b.token), user: b.user };
};
let own; let lead; let ed; let other; let avanse; let kesar;
// Indian time, so the edges of a month are easy to read.
const ist = (day, time = '18:00:00') => new Date(`${day}T${time}+05:30`).toISOString();
const add = async (title, day, over = {}) => ok(await own.post('/api/tasks').send({ title, type: 'video_editing', assignedTo: lead.user.id, deadline: ist(day), ...over })).task.id;
const sheet = async (body, who = own) => ok(await who.post('/api/tasks/sheets').send(body)).sheet;
const sheets = async (who) => ok(await who.get('/api/tasks/sheets')).sheets;
const shown = async (who, query) => ok(await who.get(`/api/tasks?limit=50&sort=title&${query}`)).tasks.map((t) => t.title);
const clear = () => pool.query('DELETE FROM task_sheets');

beforeAll(async () => {
  own = await signUp('Olga Owner');
  other = await signUp('Otto Other');
  lead = await join(own, 'Lee Lead', 'manager');
  ed = await join(own, 'Edie Editor', 'employee');
  avanse = ok(await own.post('/api/clients').send({ name: 'Avanse' })).client.id;
  kesar = ok(await own.post('/api/clients').send({ name: 'Kesar' })).client.id;
  await add('A1 avanse jan', '2031-01-10', { clientId: avanse, assignedTo: ed.user.id });
  await add('A2 avanse feb', '2031-02-10', { clientId: avanse });
  await add('K1 kesar jan', '2031-01-11', { clientId: kesar });
  await add('N1 nobody jan', '2031-01-12');
}, 30000);
beforeEach(clear);

describe('what a sheet shows', () => {
  test('a client, a month, or both; one task can be in several', async () => {
    const byClient = await sheet({ name: 'Avanse', clientId: avanse });
    const byMonth = await sheet({ name: 'January', month: '2031-01' });
    const both = await sheet({ name: 'Avanse – January', clientId: avanse, month: '2031-01' });
    expect(await shown(own, `sheet=${byClient.id}`)).toEqual(['A1 avanse jan', 'A2 avanse feb']);
    expect(await shown(own, `sheet=${byMonth.id}`)).toEqual(['A1 avanse jan', 'K1 kesar jan', 'N1 nobody jan']);
    expect(await shown(own, `sheet=${both.id}`)).toEqual(['A1 avanse jan']);
    // Filters work inside a sheet, and so do the counts and the CSV.
    expect(await shown(own, `sheet=${byMonth.id}&clientId=${kesar}`)).toEqual(['K1 kesar jan']);
    expect(await shown(own, `sheet=${byClient.id}&month=2031-02`)).toEqual(['A2 avanse feb']);
    expect(await shown(own, `sheet=${byClient.id}&dateBy=added&month=2031-02`)).toEqual([]);
    const res = ok(await own.get(`/api/tasks?limit=1&sheet=${byMonth.id}`));
    expect([res.total, res.counts.all]).toEqual([3, 3]);
    expect(ok(await own.post(`/api/tasks/export?sheet=${both.id}`).send({})).count).toBe(1);
  });

  test('the first and the last moment of the month are in, the ones next to them are not', async () => {
    const made = [];
    for (const [title, day, time] of [['before', '2031-03-31', '23:59:59'], ['first', '2031-04-01', '00:00:00'], ['last', '2031-04-30', '23:59:59'], ['after', '2031-05-01', '00:00:00']]) {
      made.push(await add(title, day, { deadline: ist(day, time) }));
    }
    const april = await sheet({ name: 'April', month: '2031-04' });
    expect(await shown(own, `sheet=${april.id}`)).toEqual(['first', 'last']);
    expect(await shown(own, 'month=2031-04')).toEqual(['first', 'last']);
    // December runs into the next year, February is short.
    made.push(await add('nye', '2031-12-31', { deadline: ist('2031-12-31', '23:59:59') }), await add('leap', '2032-02-29', { deadline: ist('2032-02-29', '23:59:59') }));
    expect(await shown(own, 'month=2031-12')).toEqual(['nye']);
    expect(await shown(own, 'month=2032-02')).toEqual(['leap']);
    ok(await own.post('/api/tasks/table/delete').send({ ids: made }));
  });

  test('odd months in the address are ignored, and a deleted sheet says so', async () => {
    const all = await shown(own, '');
    for (const m of ['2031-13', '2031-1', 'x', "2031-01'; DROP TABLE tasks; --"]) expect(await shown(own, `month=${encodeURIComponent(m)}`)).toEqual(all);
    const s = await sheet({ name: 'Short-lived', month: '2031-01' });
    ok(await own.delete(`/api/tasks/sheets/${s.id}`));
    for (const res of [await own.get(`/api/tasks?limit=5&sheet=${s.id}`), await own.post(`/api/tasks/export?sheet=${s.id}`).send({})]) {
      expect([res.status, res.body.code]).toEqual([404, 'SHEET_GONE']);
    }
    expect(await shown(own, '')).toEqual(all); // its tasks are all still there
  });
});

describe('making and changing sheets', () => {
  test('names, order and what may be sent', async () => {
    const [a, b, c] = [await sheet({ name: '  My   sheet ', clientId: avanse }), await sheet({ name: 'B', clientId: avanse, month: '2031-01' }), await sheet({ name: 'C', clientId: avanse, month: '2031-02' }, lead)];
    expect(a).toMatchObject({ name: 'My sheet', place: avanse, clientId: avanse, clientName: 'Avanse', month: null });
    for (const [body, status] of [[{}, 400], [null, 400], [{ name: 'x' }, 400], [{ name: '', month: '2031-01' }, 400], [{ name: { a: 1 }, month: '2031-01' }, 400], [{ name: 'x'.repeat(41), month: '2031-01' }, 400],
      [{ name: 'x', month: '2031-13' }, 400], [{ name: 'x', month: '1999-01' }, 400], [{ name: 'x', month: 5 }, 400], [{ name: 'x', clientId: 'nope' }, 400], [{ name: 'x', clientId: { a: 1 } }, 400],
      [{ name: 'x', clientId: 'none' }, 400],
      [{ name: 'my SHEET', clientId: avanse, month: '2031-01' }, 409], [{ name: 'All tasks', month: '2031-01' }, 409], [{ name: 'all', clientId: avanse, month: '2031-01' }, 409]]) {
      expect([body, (await own.post('/api/tasks/sheets').send(body ?? undefined)).status]).toEqual([body, status]);
    }
    expect(ok(await lead.patch(`/api/tasks/sheets/${a.id}`).send({ name: 'Renamed' })).sheet.name).toBe('Renamed');
    expect((await own.patch(`/api/tasks/sheets/${a.id}`).send({ name: 'b' })).status).toBe(409);
    expect((await own.patch(`/api/tasks/sheets/${a.id}`).send({})).status).toBe(400);
    expect((await own.patch('/api/tasks/sheets/nope').send({ name: 'z' })).status).toBe(404);
    ok(await lead.put('/api/tasks/sheets/order').send({ ids: [c.id, a.id, b.id] }));
    expect((await sheets(own)).map((s) => s.name)).toEqual(['C', 'Renamed', 'B']);
    for (const ids of [undefined, 'x', [5], []]) expect((await own.put('/api/tasks/sheets/order').send({ ids })).status).toBeGreaterThanOrEqual(400);
    for (const ids of [[a.id, b.id], [a.id, a.id, b.id], [a.id, b.id, 'nope']]) expect((await own.put('/api/tasks/sheets/order').send({ ids })).status).toBe(409);
    expect((await sheets(own)).map((s) => s.name)).toEqual(['C', 'Renamed', 'B']);
  });

  test('each sheet keeps its own columns', async () => {
    const field = async (body) => ok(await own.post('/api/tasks/fields').send({ type: 'text', ...body })).field.id;
    const before = await field({ name: 'Before' });
    const [a, b] = [await sheet({ name: 'A', clientId: avanse }), await sheet({ name: 'B', month: '2031-01' })];
    expect(a.columns).toEqual(['title', 'assignee', 'status', 'due', before]); // every row has the same client
    expect(b.columns).toEqual(['title', 'assignee', 'status', 'due', 'client', before]);
    // A column added in one sheet stays out of the other.
    const inA = await field({ name: 'In A', sheet: a.id });
    const plain = await field({ name: 'Plain', sheet: 'nope' });
    const cols = async (id) => (await sheets(own)).find((s) => s.id === id).columns;
    expect(await cols(a.id)).toEqual([...a.columns, inA]);
    expect(await cols(b.id)).toEqual(b.columns);
    // Hiding: the name always stays, and unknown or deleted columns are dropped.
    expect(ok(await own.patch(`/api/tasks/sheets/${b.id}`).send({ columns: [plain, 'due', 'gone', 5, 'due'] })).sheet.columns).toEqual(['title', 'due', plain]);
    for (const columns of ['x', null, {}, Array(101).fill('due')]) expect((await own.patch(`/api/tasks/sheets/${b.id}`).send({ columns })).status).toBe(400);
    ok(await own.delete(`/api/tasks/fields/${plain}`));
    expect(await cols(b.id)).toEqual(['title', 'due']);
    // New columns that come in with pasted rows show in the sheet they were pasted in.
    ok(await own.post('/api/tasks/import').send({ sheet: b.id, newFields: [{ key: 'c1', name: 'Pasted', type: 'text' }], rows: [{ title: 'P1', type: 'video_editing', assignedTo: lead.user.id, deadline: ist('2031-01-20'), custom: { c1: 'x' } }] }));
    expect(await cols(b.id)).toHaveLength(3);
    expect(await cols(a.id)).toHaveLength(6);
    await pool.query("DELETE FROM tasks WHERE title = 'P1'");
  });

  test('deleting a client deletes its sheets, and only those; tasks stay', async () => {
    const gone = ok(await own.post('/api/clients').send({ name: 'Leaving' })).client.id;
    const id = await add('Z leaving', '2031-01-15', { clientId: gone });
    await sheet({ name: 'Leaving', clientId: gone });
    await sheet({ name: 'Leaving – January', clientId: gone, month: '2031-01' });
    const month = await sheet({ name: 'January', month: '2031-01' });
    ok(await own.delete(`/api/clients/${gone}`));
    expect((await sheets(own)).map((s) => s.name)).toEqual(['January']);
    expect(await shown(own, `sheet=${month.id}`)).toContain('Z leaving');
    ok(await own.post('/api/tasks/table/delete').send({ ids: [id] }));
  });
});

describe('client by client', () => {
  const soon = (days) => new Date(Date.now() + days * 864e5).toISOString();
  const cards = async (who) => ok(await who.get('/api/tasks/places')).places;

  test('every client and General can have a January of its own', async () => {
    const jan = { name: 'January', month: '2031-01' };
    const [a, k, g, all] = [await sheet({ ...jan, clientId: avanse }), await sheet({ ...jan, clientId: kesar }), await sheet({ ...jan, clientId: 'none' }), await sheet(jan)];
    expect([a, k, g, all].map((s) => s.place)).toEqual([avanse, kesar, 'none', 'all']);
    expect(await shown(own, `sheet=${a.id}`)).toEqual(['A1 avanse jan']);
    expect(await shown(own, `sheet=${k.id}`)).toEqual(['K1 kesar jan']);
    expect(await shown(own, `sheet=${g.id}`)).toEqual(['N1 nobody jan']);
    expect(await shown(own, `sheet=${all.id}`)).toEqual(['A1 avanse jan', 'K1 kesar jan', 'N1 nobody jan']);
    expect(g.columns).not.toContain('client');
    for (const clientId of [avanse, 'none', null]) expect((await own.post('/api/tasks/sheets').send({ ...jan, name: 'JANUARY', clientId })).status).toBe(409);
    // One client's order says nothing about another's.
    const a2 = await sheet({ name: 'February', month: '2031-02', clientId: avanse });
    ok(await own.put('/api/tasks/sheets/order').send({ ids: [a2.id, a.id] }));
    expect((await sheets(own)).filter((s) => s.place === avanse).map((s) => s.name)).toEqual(['February', 'January']);
    expect((await own.put('/api/tasks/sheets/order').send({ ids: [a.id, k.id] })).status).toBe(409);
  });

  test('the cards count open work, this week and late, and nobody else’s', async () => {
    const made = ok(await other.post('/api/clients').send({ name: 'Card client' })).client.id;
    const old = ok(await other.post('/api/clients').send({ name: 'Old client' })).client.id;
    const crew = await join(other, 'Cara Crew', 'employee');
    const make = async (deadline, over = {}) => ok(await other.post('/api/tasks').send({ title: 'c', type: 'video_editing', assignedTo: other.user.id, deadline, ...over })).task.id;
    const done = await make(soon(0), { clientId: made });
    ok(await other.patch('/api/tasks/table').send({ ids: [done], changes: { status: 'finished' } }));
    await make(soon(-2), { clientId: made, assignedTo: crew.user.id });
    await make(soon(0), { clientId: made });
    await make(soon(8), { clientId: made });
    await make(soon(0), { clientId: old });
    const by = (list, name) => list.find((p) => p.name === name);
    let seen = await cards(other);
    expect(by(seen, 'Card client')).toEqual({ place: made, name: 'Card client', status: 'active', open: 3, thisWeek: 1, late: 1 });
    expect(by(seen, 'General')).toEqual({ place: 'none', name: 'General', status: 'active', open: 0, thisWeek: 0, late: 0 });
    // The team member sees one card, with only their own task on it.
    expect(await cards(crew)).toEqual([{ place: made, name: 'Card client', status: 'active', open: 1, thisWeek: 0, late: 1 }]);
    // An archived client stays while it has tasks.
    ok(await other.patch(`/api/clients/${old}`).send({ status: 'archived' }));
    seen = await cards(other);
    expect(by(seen, 'Old client').status).toBe('archived');
    // Nothing crosses over to the other account.
    expect((await cards(own)).map((p) => p.name).sort()).toEqual(['Avanse', 'General', 'Kesar']);
    expect((await request(app).get('/api/tasks/places')).status).toBe(401);
  });

  test('a team member doesn’t learn about General or other clients from sheets', async () => {
    const jan = { name: 'January', month: '2031-01' };
    for (const clientId of [avanse, kesar, 'none']) await sheet({ ...jan, clientId });
    await sheet({ name: 'February', month: '2031-02', clientId: avanse });
    expect((await sheets(ed)).map((s) => [s.clientName, s.name])).toEqual([['Avanse', 'January']]);
    expect((await cards(ed)).map((p) => p.name)).toEqual(['Avanse']);
  });
});

describe('who can do what', () => {
  test('team members open sheets with their own work in them, and change nothing', async () => {
    const mine = await sheet({ name: 'Avanse', clientId: avanse });
    const secret = await sheet({ name: 'Kesar', clientId: kesar });
    await sheet({ name: 'February', month: '2031-02' });
    const month = await sheet({ name: 'January', month: '2031-01' });
    expect((await sheets(ed)).map((s) => s.name)).toEqual(['Avanse', 'January']);
    expect((await sheets(lead)).map((s) => s.name)).toEqual(['Avanse', 'Kesar', 'February', 'January']);
    expect(await shown(ed, `sheet=${mine.id}`)).toEqual(['A1 avanse jan']);
    expect(await shown(ed, `sheet=${month.id}`)).toEqual(['A1 avanse jan']);
    expect(await shown(ed, `sheet=${secret.id}`)).toEqual([]);
    for (const [m, url, body] of [['post', '', { name: 'x', month: '2031-01' }], ['patch', `/${mine.id}`, { name: 'x' }], ['delete', `/${mine.id}`], ['put', '/order', { ids: [] }]]) {
      expect((await ed[m](`/api/tasks/sheets${url}`).send(body)).status).toBe(403);
    }
    expect((await request(app).get('/api/tasks/sheets')).status).toBe(401);
  });

  test("another account can't see, use or change them", async () => {
    const s = await sheet({ name: 'Private', clientId: avanse });
    expect(await sheets(other)).toEqual([]);
    expect((await other.get(`/api/tasks?limit=5&sheet=${s.id}`)).status).toBe(404);
    expect((await other.patch(`/api/tasks/sheets/${s.id}`).send({ name: 'Taken' })).status).toBe(404);
    expect((await other.patch(`/api/tasks/sheets/${s.id}`).send({ columns: ['due'] })).status).toBe(404);
    expect((await other.delete(`/api/tasks/sheets/${s.id}`)).status).toBe(404);
    expect((await other.put('/api/tasks/sheets/order').send({ ids: [s.id] })).status).toBe(409);
    expect((await other.post('/api/tasks/sheets').send({ name: 'Theirs', clientId: avanse })).status).toBe(400);
    ok(await other.post('/api/tasks/fields').send({ name: 'Sneaky', type: 'text', sheet: s.id }));
    await sheet({ name: 'private', month: '2031-01' }, other); // the same name is free in their account
    expect(await sheets(own)).toEqual([s]);
  });
});

describe('sheets as cards', () => {
  const cards = async (who, place = '') => ok(await who.get(`/api/tasks/sheets/cards${place && `?place=${place}`}`)).cards;
  const brief = (c) => [c.name, c.tasks, c.rows.map((r) => r.title)];

  test('each card counts and previews exactly what its sheet shows', async () => {
    const made = [await sheet({ name: 'Avanse', clientId: avanse }), await sheet({ name: 'January', month: '2031-01' }), await sheet({ name: 'January', clientId: kesar, month: '2031-01' }),
      await sheet({ name: 'January', clientId: 'none', month: '2031-01' }), await sheet({ name: 'May', clientId: avanse, month: '2031-05' })];
    const all = await cards(own);
    expect(all.map((c) => c.id)).toEqual(made.map((s) => s.id));
    for (const c of all) {
      expect(c.rows.map((r) => r.title).sort()).toEqual(await shown(own, `sheet=${c.id}`));
      expect(c.tasks).toBe(c.rows.length);
    }
    expect(all[0].rows[0]).toMatchObject({ assignee: 'Lee Lead', status: 'not_started', due: expect.any(String) });
    // One client's: everything it has first, then its sheets.
    expect((await cards(own, avanse)).map(brief)).toEqual([['', 2, ['A2 avanse feb', 'A1 avanse jan']], ['Avanse', 2, ['A2 avanse feb', 'A1 avanse jan']], ['May', 0, []]]);
    expect((await cards(own, 'none')).map(brief)).toEqual([['', 1, ['N1 nobody jan']], ['January', 1, ['N1 nobody jan']]]);
    expect((await cards(own, 'all')).map((c) => [c.name, c.tasks])).toEqual([['', 4], ['January', 3]]);
  });

  test('opening one is remembered for that person only', async () => {
    const s = await sheet({ name: 'January', month: '2031-01' });
    expect((await cards(own))[0].openedAt).toBeNull();
    ok(await own.post(`/api/tasks/sheets/${s.id}/opened`));
    ok(await own.post(`/api/tasks/sheets/${s.id}/opened`));
    expect(Date.now() - new Date((await cards(own))[0].openedAt)).toBeLessThan(60000);
    expect((await cards(lead))[0].openedAt).toBeNull();
    ok(await other.post(`/api/tasks/sheets/${s.id}/opened`)); // says nothing, does nothing
    ok(await own.post('/api/tasks/sheets/nope/opened'));
    expect((await pool.query('SELECT user_id FROM sheet_opens WHERE sheet_id = $1', [s.id])).rows).toEqual([{ user_id: own.user.id }]);
    ok(await own.delete(`/api/tasks/sheets/${s.id}`));
  });

  test('a team member gets their own work only, and another account nothing', async () => {
    await sheet({ name: 'January', month: '2031-01' });
    await sheet({ name: 'Kesar', clientId: kesar });
    expect((await cards(ed)).map(brief)).toEqual([['January', 1, ['A1 avanse jan']]]);
    expect(await cards(ed, kesar)).toEqual([]);
    expect(await cards(other)).toEqual([]);
    expect((await cards(other, avanse)).map((c) => [c.tasks, c.rows, c.clientName])).toEqual([[0, [], null]]);
  });
});
