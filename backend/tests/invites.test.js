const { request, app, as } = require('./helpers');
const { pool } = require('../src/db/pool');

// Sign-ups and invite acceptances share a 10-an-hour limit per network; the
// tests make more than that, so the counter is cleared before each test.
beforeEach(() => pool.query("DELETE FROM rate_limits WHERE key LIKE 'signup:%'"));

const unique = (label) => `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;

describe('Sign-up as Freelancer or Agency owner', () => {
  test('a freelancer becomes an owner, with no department', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Riya Solo', email: unique('riya'), password: 'Cut-Frame-2048', accountType: 'freelancer'
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({ role: 'owner', accountType: 'freelancer', department: null, managerId: null });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  test('an agency owner signs up, and the role sent in the form is ignored', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Arjun Studio', email: unique('arjun'), password: 'Cut-Frame-2048', accountType: 'agency',
      role: 'employee', department: 'graphic_design'
    });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'owner', accountType: 'agency', department: null, title: 'Agency owner' });
  });

  test('the account type is required', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'No Type', email: unique('notype'), password: 'Cut-Frame-2048'
    });
    expect(res.status).toBe(400);
  });
});

describe('Invite links', () => {
  const makeInvite = async (body = {}) => {
    const owner = await as('owner');
    return owner.post('/api/invites').send({
      name: 'Kavya Iyer', email: unique('kavya'), role: 'employee', department: 'video_editing', title: 'Video Editor', ...body
    });
  };

  test('owner invites; the member edits the details, joins and is signed in', async () => {
    const created = await makeInvite();
    expect(created.status).toBe(201);
    const { token, invite } = created.body;
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(invite.tokenHash).toBeUndefined();

    const opened = await request(app).get(`/api/invites/accept/${token}`);
    expect(opened.status).toBe(200);
    expect(opened.body.invite).toMatchObject({ name: 'Kavya Iyer', role: 'employee', title: 'Video Editor' });

    const email = unique('kavya.new');
    const joined = await request(app).post(`/api/invites/accept/${token}`).send({
      name: 'Kavya I.', email, title: 'Senior Editor', password: 'Cut-Frame-2048',
      role: 'owner' // ignored: the role comes from the invite
    });
    expect(joined.status).toBe(201);
    expect(joined.body.token).toBeTruthy();
    expect(joined.body.user).toMatchObject({
      name: 'Kavya I.', email, title: 'Senior Editor', role: 'employee', department: 'video_editing', managerId: 'user_owner_01'
    });

    // The new member can sign in with their own password.
    const login = await request(app).post('/api/auth/login').send({ id: email, password: 'Cut-Frame-2048' });
    expect(login.status).toBe(200);

    // The link works once, and the invite leaves the open list.
    expect((await request(app).post(`/api/invites/accept/${token}`).send({ password: 'Cut-Frame-2048' })).status).toBe(404);
    expect((await request(app).get(`/api/invites/accept/${token}`)).status).toBe(404);
    const list = await (await as('owner')).get('/api/invites');
    expect(list.body.invites.find((i) => i.id === invite.id)).toBeUndefined();
  });

  test('a new link replaces the old one, and a cancelled link stops working', async () => {
    const owner = await as('owner');
    const { token: first, invite } = (await makeInvite()).body;
    const renewed = await owner.post(`/api/invites/${invite.id}/renew`);
    expect(renewed.status).toBe(200);
    expect((await request(app).get(`/api/invites/accept/${first}`)).status).toBe(404);
    expect((await request(app).get(`/api/invites/accept/${renewed.body.token}`)).status).toBe(200);

    expect((await owner.delete(`/api/invites/${invite.id}`)).status).toBe(200);
    expect((await request(app).get(`/api/invites/accept/${renewed.body.token}`)).status).toBe(404);
  });

  test('a short password or an email already in use is refused, and the link still works after', async () => {
    const { token } = (await makeInvite()).body;
    expect((await request(app).post(`/api/invites/accept/${token}`).send({ password: 'short' })).status).toBe(400);
    const ownerEmail = (await (await as('owner')).get('/api/auth/me')).body.user.email;
    const taken = await request(app).post(`/api/invites/accept/${token}`).send({ email: ownerEmail, password: 'Cut-Frame-2048' });
    expect(taken.status).toBe(409);
    expect((await request(app).get(`/api/invites/accept/${token}`)).status).toBe(200);
  });

  test('inviting someone already on the team is refused', async () => {
    const owner = await as('owner');
    const me = await owner.get('/api/auth/me');
    const res = await makeInvite({ email: me.body.user.email });
    expect(res.status).toBe(409);
  });

  test('only owners can make or see invites', async () => {
    for (const who of ['manager', 'employee']) {
      const client = await as(who);
      expect((await client.post('/api/invites').send({ name: 'X', email: unique('x') })).status).toBe(403);
      expect((await client.get('/api/invites')).status).toBe(403);
    }
    expect((await request(app).get('/api/invites')).status).toBe(401);
  });

  test('a made-up link is refused', async () => {
    expect((await request(app).get('/api/invites/accept/not-a-real-token')).status).toBe(404);
    expect((await request(app).get(`/api/invites/accept/${'a'.repeat(43)}`)).status).toBe(404);
  });
});

describe('Editing your own profile', () => {
  test('a member changes their name and job title', async () => {
    const res = await (await as('otherEmployee')).patch('/api/auth/me').send({ name: 'Renamed Editor', title: 'Colourist' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: 'Renamed Editor', title: 'Colourist', role: 'employee' });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  test("someone else's email is refused, and role can't be changed", async () => {
    const client = await as('otherEmployee');
    const owner = (await (await as('owner')).get('/api/auth/me')).body.user;
    expect((await client.patch('/api/auth/me').send({ email: owner.email, currentPassword: 'password123' })).status).toBe(409);
    const res = await client.patch('/api/auth/me').send({ role: 'owner', name: 'Still Employee' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('employee');
  });
});
