// Two accounts that must never see each other: an agency and a freelancer sign
// up, the agency fills in some of everything, and the other one (plus the demo
// studio's owner) tries to read, change and delete all of it by id.
const { app, request, as } = require('./helpers');
const { pool, query, inWorkspace, asSystem } = require('../src/db/pool');
const zoho = require('../src/services/zohoSync');

const PASSWORD = 'Cut-Frame-2048';
const unique = (label) => `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
const client = (token) => {
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), put: wrap('put'), delete: wrap('delete') };
};
const clearLimits = () => pool.query('DELETE FROM rate_limits');
const signUp = async (name, accountType, email = unique('ws')) => {
  await clearLimits();
  const res = await request(app).post('/api/auth/signup').send({ name, email, password: PASSWORD, accountType });
  if (res.status !== 201) throw new Error(`Sign-up failed: ${res.status} ${res.body.message}`);
  return { ...client(res.body.token), user: res.body.user, email };
};
const join = async (owner, name, role = 'employee', email = unique('member')) => {
  await clearLimits();
  const invite = await owner.post('/api/invites').send({ name, email, role });
  const res = await request(app).post(`/api/invites/accept/${invite.body.token}`).send({ password: PASSWORD });
  if (res.status !== 201) throw new Error(`Joining failed: ${res.status} ${res.body.message}`);
  return { ...client(res.body.token), user: res.body.user, email };
};
const ok = (res) => { if (res.status >= 300) throw new Error(`${res.status} ${res.body.message}`); return res.body; };

let a; // the agency
let member; // its editor
let b; // the freelancer
const made = {};

beforeAll(async () => {
  a = await signUp('Asha Agency', 'agency');
  b = await signUp('Farid Solo', 'freelancer');
  member = await join(a, 'Esha Editor');

  made.client = ok(await a.post('/api/clients').send({ name: 'SECRET Client' })).client.id;
  made.task = ok(await a.post('/api/tasks').send({
    title: 'SECRET Task', type: 'video_editing', assignedTo: member.user.id, clientId: made.client,
    deadline: new Date(Date.now() + 864e5).toISOString()
  })).task.id;
  ok(await a.post(`/api/tasks/${made.task}/comments`).send({ content: 'SECRET comment' }));
  made.fileFolder = ok(await a.post('/api/files/folders').send({ name: 'SECRET Folder', clientId: made.client })).folder.id;
  made.file = ok(await a.post('/api/files/link').send({ url: 'https://example.com/secret', name: 'SECRET File', clientId: made.client })).file.id;
  made.upload = ok(await a.post('/api/files').set('X-File-Name', 'secret.txt').set('Content-Type', 'text/plain').send('SECRET bytes')).file.id;
  made.project = ok(await a.post('/api/reviews/projects').send({ name: 'SECRET Project', clientId: made.client })).project.id;
  made.reviewFolder = ok(await a.post(`/api/reviews/projects/${made.project}/folders`).send({ name: 'SECRET Cuts' })).folder.id;

  // A small video through the real upload steps.
  const up = ok(await a.post('/api/reviews/uploads').send({ projectId: made.project, name: 'SECRET cut.mp4', size: 5 }));
  const put = await request(app).put(up.upload.parts[0].url).set('Content-Type', 'application/octet-stream').send(Buffer.from('12345'));
  made.asset = ok(await a.post(`/api/reviews/assets/${up.asset.id}/complete`).send({ parts: [{ partNumber: 1, etag: put.headers.etag }] })).asset.id;
  made.item = up.item.id;
  made.comment = ok(await a.post(`/api/reviews/assets/${made.asset}/comments`).send({ body: 'SECRET note' })).comment.id;
  const link = ok(await a.post('/api/reviews/links').send({ itemId: made.item })).link;
  made.link = link.id;
  made.linkToken = link.token;

  ok(await a.put(`/api/payroll/salaries/${member.user.id}`).send({ monthlySalary: 41234 }));
  made.payroll = null;
  ok(await a.post('/api/payroll/generate').send({}));
  made.payroll = ok(await a.get('/api/payroll')).items[0].id;
  made.sub = ok(await a.post(`/api/billing/clients/${made.client}/subscriptions`).send({ planName: 'SECRET Plan', amount: 5000 })).subscription.id;
  made.payment = ok(await a.post(`/api/billing/clients/${made.client}/payments`).send({ amount: 777 })).payment.id;
  made.cost = ok(await a.post(`/api/billing/clients/${made.client}/costs`).send({ amount: 55, description: 'SECRET cost' })).cost.id;
  made.expense = ok(await a.post('/api/expenses').send({ description: 'SECRET rent', amount: 99, spentOn: new Date().toISOString().slice(0, 10) })).expense.id;
  made.rule = ok(await a.post('/api/expenses/recurring').send({ description: 'SECRET rule', amount: 12 })).recurring.id;
  made.holiday = ok(await a.post('/api/leave/holidays').send({ day: '2031-03-04', name: 'SECRET holiday' })).holiday.id;
  made.leave = ok(await member.post('/api/leave/requests').send({ leaveType: 'casual', startDate: '2031-05-06', reason: 'SECRET reason' })).request.id;
  ok(await member.post('/api/attendance/check-in').send({}));
  const field = ok(await a.post('/api/tasks/fields').send({ name: 'SECRET column', type: 'text' })).field.id;
  ok(await a.patch('/api/tasks/table').send({ ids: [made.task], changes: { custom: { [field]: 'SECRET cell' } } }));
  ok(await a.post('/api/calendar/posts').send({ clientId: made.client, title: 'SECRET post', platform: 'x', publishOn: '2031-03-05' }));
  const gone = ok(await a.post('/api/files/link').send({ url: 'https://example.com/gone', name: 'SECRET gone' })).file.id;
  ok(await a.delete(`/api/files/${gone}`));
  made.invite = ok(await a.post('/api/invites').send({ name: 'SECRET Invitee', email: unique('inv'), role: 'employee' })).invite.id;
  made.notification = ok(await member.get('/api/notifications')).notifications[0].id;
}, 60000);

// Take the uploaded files off the disk again.
afterAll(async () => {
  await a.delete(`/api/files/${made.upload}`);
  await a.delete(`/api/reviews/projects/${made.project}`);
});

describe('Each sign-up gets its own workspace', () => {
  test('the two owners, and the demo studio, are in different ones; an invited member joins the inviter', () => {
    expect(a.user.workspaceId).toMatch(/^ws_[0-9a-f]{24}$/);
    expect(b.user.workspaceId).not.toBe(a.user.workspaceId);
    expect(a.user.workspaceId).not.toBe('ws_main');
    expect(member.user.workspaceId).toBe(a.user.workspaceId);
  });

  test('a new account starts empty', async () => {
    const fresh = await signUp('Nina New', 'freelancer');
    expect((await fresh.get('/api/tasks')).body.tasks).toEqual([]);
    expect((await fresh.get('/api/clients')).body.clients).toEqual([]);
    expect((await fresh.get('/api/files')).body.files).toEqual([]);
    expect((await fresh.get('/api/reviews/projects')).body.projects).toEqual([]);
    expect((await fresh.get('/api/users')).body.users.map((u) => u.id)).toEqual([fresh.user.id]);
    expect((await fresh.get('/api/leave/settings')).body.allowances).toEqual({ casual: 12, sick: 12, paid: 15 });
  });
});

const LISTS = [
  '/api/tasks', '/api/tasks?search=SECRET', '/api/users', '/api/users/team', '/api/clients', '/api/analytics', '/api/notifications',
  '/api/files', '/api/files/spaces', '/api/files/browse', '/api/files/tree', '/api/invites',
  '/api/reviews/projects', '/api/reviews/people', '/api/reviews/search?q=SECRET',
  '/api/attendance', '/api/leave/requests', '/api/leave/balances', '/api/leave/holidays?year=2031', '/api/leave/locks',
  '/api/payroll', '/api/payroll/salaries', '/api/payroll/mine', '/api/expenses', '/api/billing/overview', '/api/billing/pnl',
  '/api/integrations/zoho', '/api/storage', '/api/storage/usage', '/api/storage/deleted',
  '/api/tasks/fields', '/api/tasks/sheets', '/api/tasks/sheets/cards', '/api/tasks/places', '/api/calendar/posts?from=2031-03-01&to=2031-03-31'
];
// Every address that takes an id: [method, url, body].
const byId = () => {
  const m = made;
  const u = member.user.id;
  return [
    ['get', `/api/tasks/${m.task}`], ['get', `/api/tasks/${m.task}/live`], ['patch', `/api/tasks/${m.task}`, { title: 'Taken' }], ['delete', `/api/tasks/${m.task}`],
    ['post', `/api/tasks/${m.task}/start`], ['post', `/api/tasks/${m.task}/submit`], ['post', `/api/tasks/${m.task}/approve`],
    ['post', `/api/tasks/${m.task}/request-changes`, { reason: 'x' }], ['post', `/api/tasks/${m.task}/comments`, { content: 'x' }],
    ['post', `/api/tasks/${m.task}/attachments`, { name: 'x' }],
    ['get', `/api/users/${u}`], ['delete', `/api/users/${u}`],
    ['get', `/api/clients/${m.client}`], ['patch', `/api/clients/${m.client}`, { name: 'Taken' }], ['delete', `/api/clients/${m.client}`],
    ['get', `/api/files/${m.file}`], ['get', `/api/files/${m.upload}`], ['get', `/api/files/${m.upload}/link`], ['patch', `/api/files/${m.file}`, { name: 'Taken' }],
    ['delete', `/api/files/${m.file}`], ['get', `/api/files/browse?clientId=${m.client}`], ['get', `/api/files/browse?folderId=${m.fileFolder}`],
    ['patch', `/api/files/folders/${m.fileFolder}`, { name: 'Taken' }], ['delete', `/api/files/folders/${m.fileFolder}`],
    ['get', `/api/reviews/projects/${m.project}`], ['patch', `/api/reviews/projects/${m.project}`, { name: 'Taken' }],
    ['delete', `/api/reviews/projects/${m.project}`], ['post', `/api/reviews/projects/${m.project}/folders`, { name: 'x' }],
    ['patch', `/api/reviews/folders/${m.reviewFolder}`, { name: 'Taken' }], ['delete', `/api/reviews/folders/${m.reviewFolder}`],
    ['get', `/api/reviews/items/${m.item}`], ['get', `/api/reviews/items/${m.item}/changes?since=2020-01-01`],
    ['post', `/api/reviews/items/${m.item}/seen`], ['patch', `/api/reviews/items/${m.item}`, { name: 'Taken' }],
    ['delete', `/api/reviews/items/${m.item}`], ['get', `/api/reviews/tasks/${m.task}/items`], ['get', `/api/reviews/live?item=${m.item}`],
    ['get', `/api/reviews/live?project=${m.project}`], ['post', '/api/reviews/uploads', { projectId: m.project, name: 'x.mp4', size: 5 }],
    ['post', '/api/reviews/uploads', { itemId: m.item, name: 'x.mp4', size: 5 }],
    ['delete', `/api/reviews/assets/${m.asset}`], ['post', `/api/reviews/assets/${m.asset}/complete`, { parts: [] }],
    ['post', `/api/reviews/assets/${m.asset}/comments`, { body: 'x' }], ['get', `/api/reviews/assets/${m.asset}/captions`],
    ['post', `/api/reviews/assets/${m.asset}/attachments`, { name: 'x.png', size: 5 }],
    ['patch', `/api/reviews/comments/${m.comment}`, { resolved: true }], ['delete', `/api/reviews/comments/${m.comment}`],
    ['put', `/api/reviews/comments/${m.comment}/reactions`, { emoji: '👍', on: true }],
    ['post', '/api/reviews/links', { itemId: m.item }], ['post', '/api/reviews/links', { projectId: m.project }],
    ['delete', `/api/reviews/links/${m.link}`],
    ['put', `/api/attendance/${u}/2026-01-05`, { status: 'absent' }],
    ['post', `/api/leave/requests/${m.leave}/approve`], ['post', `/api/leave/requests/${m.leave}/reject`],
    ['post', `/api/leave/requests/${m.leave}/cancel`], ['delete', `/api/leave/holidays/${m.holiday}`],
    ['put', `/api/payroll/salaries/${u}`, { monthlySalary: 1 }], ['put', `/api/payroll/task-rate/${m.task}`, { rate: 1 }],
    ['patch', `/api/payroll/${m.payroll}`, { bonus: 1 }], ['post', `/api/payroll/${m.payroll}/pay`], ['get', `/api/payroll/${m.payroll}/payslip`],
    ['post', `/api/payroll/${m.payroll}/adjustments`, { kind: 'advance', description: 'x', amount: 1 }],
    ['get', `/api/billing/clients/${m.client}`], ['post', `/api/billing/clients/${m.client}/subscriptions`, { planName: 'x', amount: 1 }],
    ['post', `/api/billing/clients/${m.client}/payments`, { amount: 1 }], ['post', `/api/billing/clients/${m.client}/costs`, { description: 'x', amount: 1 }],
    ['patch', `/api/billing/subscriptions/${m.sub}`, { amount: 1 }], ['post', `/api/billing/subscriptions/${m.sub}/record-payment`, {}],
    ['delete', `/api/billing/subscriptions/${m.sub}`], ['delete', `/api/billing/payments/${m.payment}`], ['delete', `/api/billing/costs/${m.cost}`],
    ['patch', `/api/expenses/${m.expense}`, { amount: 1 }], ['delete', `/api/expenses/${m.expense}`],
    ['patch', `/api/expenses/recurring/${m.rule}`, { amount: 1 }], ['delete', `/api/expenses/recurring/${m.rule}`],
    ['post', `/api/invites/${m.invite}/renew`], ['delete', `/api/invites/${m.invite}`],
    ['patch', `/api/notifications/${m.notification}/read`]
  ];
};

// Everything in the agency's workspace, to compare before and after.
const snapshot = async () => {
  const { TABLES } = require('../migrations/1798700000000_workspaces');
  const out = {};
  for (const t of TABLES) {
    const { rows } = await pool.query(`SELECT to_jsonb(x)::text AS r FROM ${t} x WHERE workspace_id = $1`, [a.user.workspaceId]);
    out[t] = rows.map((r) => r.r).sort();
  }
  return out;
};

describe.each([['another account', () => b], ['the demo studio owner', () => as('owner')]])('%s', (_, get) => {
  test('sees nothing of the agency in any list', async () => {
    const other = await get();
    for (const url of LISTS) {
      const res = await other.get(url);
      expect([url, res.status]).toEqual([url, 200]);
      const body = JSON.stringify(res.body);
      const leaked = ['SECRET', '41234', 'Asha Agency', 'Esha Editor', a.user.workspaceId, ...Object.values(made)].filter((s) => body.includes(s));
      // The search page may echo nothing either; every hit is a leak.
      expect([url, leaked]).toEqual([url, []]);
    }
  });

  test('gets "not found" for every id, and nothing changes', async () => {
    const other = await get();
    const before = await snapshot();
    for (const [method, url, body] of byId()) {
      const res = await other[method](url).send(body);
      expect([method, url, res.status]).toEqual([method, url, 404]);
      expect(JSON.stringify(res.body)).not.toContain('SECRET');
    }
    expect(await snapshot()).toEqual(before);
  });

  test("can't point its own records at the agency's", async () => {
    const other = await get();
    const day = new Date(Date.now() + 864e5).toISOString();
    const before = await snapshot();
    const tries = [
      ['post', '/api/tasks', { title: 'x', type: 'video_editing', assignedTo: member.user.id, deadline: day }],
      ['post', '/api/tasks/bulk', { tasks: [{ title: 'x', type: 'video_editing', assignedTo: member.user.id, deadline: day }] }],
      ['post', '/api/files/link', { url: 'https://example.com', clientId: made.client }],
      ['post', '/api/files/link', { url: 'https://example.com', folderId: made.fileFolder }],
      ['post', '/api/files/link', { url: 'https://example.com', taskId: made.task }],
      ['post', '/api/files/folders', { name: 'x', clientId: made.client }],
      ['post', '/api/files/folders', { name: 'x', parentId: made.fileFolder }],
      ['post', '/api/reviews/projects', { name: 'x', clientId: made.client }],
      ['post', '/api/invites', { name: 'x', email: unique('x'), role: 'employee', managerId: a.user.id }]
    ];
    for (const [method, url, body] of tries) {
      const res = await other[method](url).send(body);
      expect([url, res.status]).toEqual([url, 400]);
    }
    expect(await snapshot()).toEqual(before);
  });
});

test('the agency itself still sees and uses all of it', async () => {
  expect((await a.get(`/api/tasks/${made.task}`)).body.task.title).toBe('SECRET Task');
  expect((await a.get(`/api/files/${made.upload}`)).text).toBe('SECRET bytes');
  expect((await a.get(`/api/reviews/items/${made.item}`)).body.comments).toHaveLength(1);
  expect((await a.get('/api/payroll')).body.items[0].baseAmount).toBe(41234);
  expect((await member.get('/api/tasks')).body.tasks).toHaveLength(1);
});

test('a freelancer working alone can plan, do and approve their own work', async () => {
  const deadline = new Date(Date.now() + 864e5).toISOString();
  const { task } = ok(await b.post('/api/tasks').send({ title: 'My own cut', type: 'video_editing', assignedTo: b.user.id, deadline }));
  for (const step of ['start', 'submit', 'approve']) ok(await b.post(`/api/tasks/${task.id}/${step}`).send({}));
  expect((await b.get(`/api/tasks/${task.id}`)).body.task.status).toBe('finished');
  expect((await b.get('/api/notifications')).body.notifications).toEqual([]);
});

test('two accounts can use the same client name, holiday, month lock and settings', async () => {
  expect((await b.post('/api/clients').send({ name: 'secret client' })).status).toBe(201);
  expect((await b.post('/api/clients').send({ name: 'Secret Client' })).status).toBe(409);
  expect((await b.post('/api/leave/holidays').send({ day: '2031-03-04', name: 'Mine' })).status).toBe(201);
  for (const x of [a, b]) expect((await x.post('/api/leave/locks').send({ month: '2024-02' })).status).toBe(201);
  expect((await b.put('/api/leave/settings').send({ weeklyOffs: [0, 6], allowances: { casual: 5 } })).status).toBe(200);
  expect((await a.get('/api/leave/settings')).body).toMatchObject({ weeklyOffs: [0], allowances: { casual: 12 } });
  expect((await b.put('/api/payroll/settings').send({ agencyName: 'Farid Films' })).status).toBe(200);
  expect((await a.get('/api/payroll/settings')).body.agencyName).toBe('');
});

describe('Client review links', () => {
  test('a link opens its own agency\'s video only', async () => {
    await clearLimits();
    const base = `/api/review-links/${made.linkToken}`;
    const s = ok(await request(app).post(`${base}/session`).send({ name: 'Cleo Client' })).session;
    const review = await request(app).get(`${base}/review`).set('X-Review-Session', s);
    expect(review.body.item.name).toBe('SECRET cut');
    expect((await request(app).get(review.body.assets[0].playbackUrl)).status).toBe(200);
    expect((await request(app).post(`${base}/comments`).set('X-Review-Session', s).send({ assetId: made.asset, body: 'Looks good' })).status).toBe(201);
    const told = (await a.get('/api/notifications')).body.notifications.some((n) => /Cleo Client/.test(n.title));
    expect(told).toBe(true);
  });
  test('a changed link is refused', async () => {
    expect((await request(app).get(`/api/review-links/${made.linkToken.slice(0, -2)}xx`)).status).toBe(404);
    expect((await request(app).get('/api/review-links/nonsense')).status).toBe(404);
  });
});

describe('Email addresses across workspaces', () => {
  test('an email in use anywhere is refused at sign-up, by invite and on a profile', async () => {
    await clearLimits();
    const again = await request(app).post('/api/auth/signup').send({ name: 'Copy Cat', email: member.email, password: PASSWORD, accountType: 'agency' });
    expect(again.status).toBe(409);
    const inv = await b.post('/api/invites').send({ name: 'Esha', email: member.email, role: 'employee' });
    expect(inv.status).toBe(201); // says nothing about other agencies
    expect((await request(app).post(`/api/invites/accept/${inv.body.token}`).send({ password: PASSWORD })).status).toBe(409);
    expect((await b.patch('/api/auth/me').send({ email: member.email, currentPassword: PASSWORD })).status).toBe(409);
  });

  test("signing up with a removed member's email gives a new, empty account, not the old one", async () => {
    const gone = await join(a, 'Gina Gone');
    expect((await a.delete(`/api/users/${gone.user.id}`)).status).toBe(200);
    expect((await gone.get('/api/tasks')).status).toBe(403);
    const fresh = await signUp('Somebody Else', 'agency', gone.email);
    expect(fresh.user.id).not.toBe(gone.user.id);
    expect(fresh.user.workspaceId).not.toBe(a.user.workspaceId);
    expect((await fresh.get('/api/clients')).body.clients).toEqual([]);
    const login = await request(app).post('/api/auth/login').send({ id: gone.email, password: PASSWORD });
    expect(login.body.user.id).toBe(fresh.user.id);
  });

  test('a removed member invited back gets their account, and old sign-ins stay dead', async () => {
    const back = await join(a, 'Bela Back');
    await a.delete(`/api/users/${back.user.id}`);
    await new Promise((r) => setTimeout(r, 2100));
    const again = await join(a, 'Bela Back', 'employee', back.email);
    expect(again.user.id).toBe(back.user.id);
    expect((await again.get('/api/tasks')).status).toBe(200);
    expect((await back.get('/api/tasks')).status).toBe(401);
  });

  test("an invited person can't take a removed member's account by typing their email", async () => {
    const old = await join(a, 'Olga Old');
    await a.delete(`/api/users/${old.user.id}`);
    await clearLimits();
    const inv = await a.post('/api/invites').send({ name: 'New Person', email: unique('np'), role: 'employee' });
    const res = await request(app).post(`/api/invites/accept/${inv.body.token}`).send({ email: old.email, password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.user.id).not.toBe(old.user.id);
  });
});

describe('Zoho Books', () => {
  test('connecting one account leaves the other unconnected', async () => {
    const real = zoho.getAdapter();
    process.env.ZOHO_TOKEN_KEY = 'k'.repeat(40);
    zoho.setAdapter({
      isConfigured: () => true, authorizeUrl: (s) => `https://zoho.test/?state=${s}`,
      exchangeCode: async () => ({ accessToken: 'at', refreshToken: 'rt', expiresIn: 3600 }),
      organizations: async () => [{ id: '1', name: 'SECRET Org' }], revoke: async () => {}
    });
    try {
      const { url } = (await a.post('/api/integrations/zoho/connect')).body;
      const back = await request(app).get(`/api/integrations/zoho/callback?code=c&state=${new URL(url).searchParams.get('state')}`);
      expect(back.headers.location).toContain('zoho=connected');
      expect((await a.get('/api/integrations/zoho')).body.zoho.connected).toBe(true);
      expect((await b.get('/api/integrations/zoho')).body.zoho.connected).toBe(false);
    } finally {
      await a.delete('/api/integrations/zoho');
      zoho.setAdapter(real);
    }
  });
});

describe('The database itself', () => {
  test('every table with account data has row-level security; the rest is on a short list', async () => {
    const { rows } = await pool.query(`
      SELECT c.relname AS name, c.relrowsecurity AS rls,
             EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.oid AND x.attname = 'workspace_id' AND x.attnotnull) AS tagged,
             (SELECT COUNT(*)::int FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies,
             has_table_privilege('velnox_app', c.oid, 'SELECT') AS readable
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'`);
    const system = ['rate_limits', 'oauth_states', 'pgmigrations', 'account_tokens', 'backups'];
    for (const t of rows) {
      if (system.includes(t.name)) expect(t).toMatchObject({ readable: false });
      else expect(t).toMatchObject({ rls: true, policies: 1, tagged: t.name !== 'workspaces' });
    }
  });

  test('a query without a workspace fails, and one inside a workspace cannot reach out of it', async () => {
    await expect(query('SELECT * FROM users')).rejects.toThrow(/without a workspace/);
    expect(() => inWorkspace("ws_x'; DROP TABLE users; --", () => {})).toThrow();
    await inWorkspace(b.user.workspaceId, async () => {
      const { rows } = await query('SELECT DISTINCT workspace_id AS w FROM users UNION SELECT workspace_id FROM tasks');
      expect(rows.map((r) => r.w)).toEqual([b.user.workspaceId]);
      await expect(query("INSERT INTO holidays (id, day, name, workspace_id) VALUES ('h', '2031-01-01', 'x', $1)", [a.user.workspaceId])).rejects.toThrow(/row-level security/);
      await expect(query('SELECT * FROM oauth_states')).rejects.toThrow(/permission denied/);
      await expect(query('UPDATE workspaces SET storage_gb = 9999')).rejects.toThrow(/permission denied/);
    });
    // Nothing carries over on the shared connections.
    await asSystem(async () => {
      const { rows } = await query("SELECT current_user::text AS u, current_setting('app.workspace_id', true) AS w");
      expect(rows[0].u).not.toBe('velnox_app');
      expect(rows[0].w || '').toBe('');
    });
  });

  test('many requests at once stay in their own workspace', async () => {
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? a : b).get('/api/users')));
    results.forEach((r, i) => {
      const expected = (i % 2 ? a : b).user.workspaceId;
      expect(r.status).toBe(200);
      expect(r.body.users.every((u) => u.workspaceId === expected)).toBe(true);
    });
  });
});

describe('Other protections', () => {
  test('uploads stop at the storage limit', async () => {
    await pool.query('UPDATE workspaces SET storage_gb = 1 WHERE id = $1', [b.user.workspaceId]);
    const project = ok(await b.post('/api/reviews/projects').send({ name: 'Big' })).project.id;
    const res = await b.post('/api/reviews/uploads').send({ projectId: project, name: 'huge.mp4', size: 1.5 * 1024 ** 3 });
    expect(res.status).toBe(413);
    expect(res.body.message).toMatch(/This file is 1.5 GB, but only 1 GB of this account's 1 GB of storage is left/);
  });

  test("the shared demo accounts' password and email can't be changed", async () => {
    const demo = await as('owner');
    expect((await demo.post('/api/auth/change-password').send({ currentPassword: 'password123', newPassword: PASSWORD })).status).toBe(403);
    expect((await demo.patch('/api/auth/me').send({ email: unique('mine') })).status).toBe(403);
  });

  test('a file missing from storage says so instead of failing', async () => {
    const up = ok(await a.post('/api/files').set('X-File-Name', 'lost.txt').set('Content-Type', 'text/plain').send('x')).file.id;
    const { rows } = await pool.query('SELECT storage_key FROM files WHERE id = $1', [up]);
    require('fs').unlinkSync(require('path').join(__dirname, '..', 'uploads', rows[0].storage_key));
    expect((await a.get(`/api/files/${up}`)).status).toBe(404);
  });

  test('odd input gets a clear answer, not a server error', async () => {
    expect((await a.get('/api/tasks?search[]=x&search[]=y&status=a&status=b')).status).toBe(200);
    expect((await a.post(`/api/tasks/${made.task}/comments`).send({ content: { a: 1 } })).status).toBe(400);
    expect((await a.post('/api/tasks').send({ title: { a: 1 }, type: 'video_editing', assignedTo: ['x'], deadline: '2031-01-01' })).status).toBe(400);
  });
});
