// Forgot password, confirming an email and changing it.
const { app, request } = require('./helpers');
const { pool } = require('../src/db/pool');
const { outbox } = require('../src/services/mailer');

const PASSWORD = 'Cut-Frame-2048';
const NEXT = 'Grade-Shot-7781';
const unique = (who) => `${who}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
const post = (url, body, token) => {
  const r = request(app).post(`/api/auth${url}`);
  return (token ? r.set('Authorization', `Bearer ${token}`) : r).send(body);
};
const me = (token) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
const patchMe = (token, body) => request(app).patch('/api/auth/me').set('Authorization', `Bearer ${token}`).send(body);
const signUp = async (who = 'mira') => {
  const email = unique(who);
  const res = await post('/signup', { name: 'Mira Kapoor', email, password: PASSWORD, accountType: 'agency' });
  expect(res.status).toBe(201);
  return { email, token: res.body.token, user: res.body.user };
};
const emailsTo = (to) => outbox.filter((m) => m.to === to);
const tokenIn = (mail) => mail.text.match(/#([A-Za-z0-9_-]{43})/)[1];

beforeEach(async () => { process.env.TEST_MAIL = 'on'; outbox.length = 0; await pool.query('DELETE FROM rate_limits'); });
afterAll(() => { process.env.TEST_MAIL = 'off'; });

describe('confirming an email', () => {
  test('until it is confirmed, a new account can look around but not invite, upload or share', async () => {
    const a = await signUp();
    expect(a.user.mustConfirmEmail).toBe(true);
    const as = (m, url) => request(app)[m](url).set('Authorization', `Bearer ${a.token}`);
    expect((await as('get', '/api/tasks')).status).toBe(200);
    expect((await as('post', '/api/clients').send({ name: 'Avanse' })).status).toBe(201);
    for (const [url, body] of [
      ['/api/invites', { name: 'X', email: unique('x'), role: 'employee' }],
      ['/api/users', {}], ['/api/files/uploads', { name: 'a.pdf', size: 5 }], ['/api/reviews/uploads', {}], ['/api/reviews/links', {}]
    ]) {
      const res = await as('post', url).send(body);
      expect([url, res.status, res.body.code]).toEqual([url, 403, 'CONFIRM_EMAIL']);
    }

    const token = tokenIn(emailsTo(a.email)[0]);
    expect((await post('/confirm-email', { token })).status).toBe(200);
    expect((await me(a.token)).body.user.mustConfirmEmail).toBe(false);
    expect((await as('post', '/api/invites').send({ name: 'X', email: unique('x'), role: 'employee' })).status).toBe(201);
    expect((await post('/confirm-email', { token })).status).toBe(404); // works once
  });

  test('a new link replaces the old one, and nobody can flood an inbox', async () => {
    const a = await signUp();
    const first = tokenIn(emailsTo(a.email)[0]);
    const again = await post('/confirm-email/resend', {}, a.token);
    expect(again.status).toBe(200);
    expect((await post('/confirm-email', { token: first })).status).toBe(404);
    for (let i = 0; i < 4; i++) await post('/confirm-email/resend', {}, a.token);
    expect((await post('/confirm-email/resend', {}, a.token)).status).toBe(429);
    expect(emailsTo(a.email)).toHaveLength(6); // the one at sign-up, and five more
  });

  test('without an email service nobody is held up', async () => {
    process.env.TEST_MAIL = 'off';
    const a = await signUp();
    expect(a.user.mustConfirmEmail).toBe(false);
    expect((await post('/forgot-password', { email: a.email })).status).toBe(503);
  });

  test('an invited person is confirmed on the address the owner invited, not on another one', async () => {
    const a = await signUp();
    await post('/confirm-email', { token: tokenIn(emailsTo(a.email)[0]) });
    const invite = async (email) => (await request(app).post('/api/invites').set('Authorization', `Bearer ${a.token}`)
      .send({ name: 'Esha', email, role: 'employee' })).body.token;
    const same = await request(app).post(`/api/invites/accept/${await invite(unique('esha'))}`).send({ password: PASSWORD });
    expect(same.body.user.mustConfirmEmail).toBe(false);
    const mine = unique('mine');
    const other = await request(app).post(`/api/invites/accept/${await invite(unique('esha'))}`).send({ password: PASSWORD, email: mine });
    expect(other.body.user.mustConfirmEmail).toBe(true);
    expect(emailsTo(mine)).toHaveLength(1);
  });
});

describe('forgot password', () => {
  test('the link sets a new password once, and ends every other sign-in', async () => {
    const a = await signUp();
    outbox.length = 0;
    const asked = await post('/forgot-password', { email: a.email.toUpperCase() });
    expect(asked.status).toBe(200);
    const token = tokenIn(emailsTo(a.email)[0]);
    expect((await pool.query('SELECT 1 FROM account_tokens WHERE token_hash = $1', [token])).rowCount).toBe(0); // only its hash is kept

    expect((await post('/reset-password', { token })).body.email).toBe(a.email);
    expect((await post('/reset-password', { token, password: 'short' })).status).toBe(400);
    expect((await post('/reset-password', { token, password: 'mirakapoor99' })).status).toBe(400);
    await new Promise((r) => setTimeout(r, 2100)); // sign-ins carry whole seconds
    // Two clicks at the same moment: one wins.
    const both = await Promise.all([post('/reset-password', { token, password: NEXT }), post('/reset-password', { token, password: 'Other-Pass-9911' })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 404]);
    const winner = both[0].status === 200 ? NEXT : 'Other-Pass-9911';

    expect((await me(a.token)).status).toBe(401);
    expect((await post('/login', { email: a.email, password: PASSWORD })).status).toBe(401);
    const signedIn = await post('/login', { email: a.email, password: winner });
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.user.mustConfirmEmail).toBe(false); // they opened the inbox
  });

  test('the answer is the same for an address without an account, and the demo is left alone', async () => {
    const a = await signUp();
    outbox.length = 0;
    const real = await post('/forgot-password', { email: a.email });
    const none = await post('/forgot-password', { email: unique('nobody') });
    const demo = await post('/forgot-password', { email: 'owner@obsidianmedia.test' });
    const byId = await post('/forgot-password', { email: 'user_owner_01' });
    expect([none.status, none.body]).toEqual([real.status, real.body]);
    expect([demo.status, demo.body]).toEqual([real.status, real.body]);
    expect(byId.status).toBe(400);
    expect(outbox).toHaveLength(1);
  });

  test('expired, made-up and wrong kinds of links are refused', async () => {
    const a = await signUp();
    const confirmToken = tokenIn(emailsTo(a.email)[0]);
    expect((await post('/reset-password', { token: confirmToken, password: NEXT })).status).toBe(404);
    outbox.length = 0;
    await post('/forgot-password', { email: a.email });
    const token = tokenIn(outbox[0]);
    await pool.query("UPDATE account_tokens SET expires_at = NOW() - INTERVAL '1 second' WHERE user_id = $1", [a.user.id]);
    expect((await post('/reset-password', { token, password: NEXT })).status).toBe(404);
    for (const bad of [undefined, null, 5, {}, ['x'], '', 'x'.repeat(43), "' OR 1=1 --"]) {
      expect((await post('/reset-password', { token: bad, password: NEXT })).status).toBe(404);
      expect((await post('/confirm-email', { token: bad })).status).toBe(404);
    }
  });

  test('links use our own address, whatever the request claims', async () => {
    const a = await signUp();
    outbox.length = 0;
    await request(app).post('/api/auth/forgot-password').set('Host', 'evil.example').set('X-Forwarded-Host', 'evil.example').set('Origin', 'https://evil.example').send({ email: a.email });
    expect(outbox[0].text).toContain('http://localhost:3000/reset-password#');
    expect(outbox[0].html).not.toContain('evil.example');
  });

  test('a name can’t put its own markup in an email', async () => {
    const email = unique('html');
    await post('/signup', { name: '<img src=x onerror=1>', email, password: PASSWORD, accountType: 'agency' });
    expect(emailsTo(email)[0].html).not.toContain('<img');
    for (const name of ['You won! spam.example', 'https://spam.example', 'Call 98765']) {
      const to = unique('ad');
      await pool.query('DELETE FROM rate_limits');
      await post('/signup', { name, email: to, password: PASSWORD, accountType: 'agency' });
      expect(emailsTo(to)[0].text).toContain('Hi, one click');
    }
  });
});

describe('changing your email', () => {
  test('takes the password and a click in the new inbox; the old address is told', async () => {
    const a = await signUp();
    const next = unique('next');
    expect((await patchMe(a.token, { email: next })).body.code).toBe('PASSWORD_NEEDED');
    expect((await patchMe(a.token, { email: next, currentPassword: 'wrong-one-1' })).status).toBe(400);
    const asked = await patchMe(a.token, { name: 'Mira K', email: next, currentPassword: PASSWORD });
    expect(asked.body.user).toMatchObject({ name: 'Mira K', email: a.email, pendingEmail: next });
    await post('/forgot-password', { email: a.email });
    const oldReset = tokenIn(emailsTo(a.email).at(-1));

    expect((await post('/confirm-email', { token: tokenIn(emailsTo(next)[0]) })).body.email).toBe(next);
    expect((await me(a.token)).body.user).toMatchObject({ email: next, pendingEmail: null, mustConfirmEmail: false });
    expect(emailsTo(a.email).at(-1).subject).toMatch(/was changed/);
    expect((await post('/reset-password', { token: oldReset, password: NEXT })).status).toBe(404);
    expect((await post('/login', { email: next, password: PASSWORD })).status).toBe(200);
  });

  test('an address taken in the meantime is refused, and the account keeps its own', async () => {
    const a = await signUp();
    const wanted = unique('wanted');
    await patchMe(a.token, { email: wanted, currentPassword: PASSWORD });
    const token = tokenIn(emailsTo(wanted)[0]);
    await post('/signup', { name: 'Quick One', email: wanted, password: PASSWORD, accountType: 'freelancer' });
    expect((await post('/confirm-email', { token })).status).toBe(409);
    expect((await me(a.token)).body.user.email).toBe(a.email);
    expect((await patchMe(a.token, { email: wanted, currentPassword: PASSWORD })).status).toBe(409);
  });
});
