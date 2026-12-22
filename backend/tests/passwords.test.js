const { app, request, USERS } = require('./helpers');
const { pool } = require('../src/db/pool');

beforeEach(() => pool.query("DELETE FROM rate_limits WHERE key LIKE 'signup:%' OR key LIKE 'login%'"));
const { checkPassword } = require('../src/services/passwords');

const unique = (who) => `${who}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.test`;

describe('password rules', () => {
  test.each([
    ['short1', /at least 10/],
    ['onlyletterslong', /letter and one number/],
    ['12345678901', /letter and one number/],
    ['password123', /too common/],
    ['aaaaaaaaa1', /too easy/],
    ['priyanka2024x', /name or email/]
  ])('%s is refused', (pw, why) => {
    expect(checkPassword(pw, { name: 'Priyanka Shah', email: 'ps@example.test' })).toMatch(why);
  });

  test('a long password with a letter and a number is fine', () => {
    expect(checkPassword('Cut-Frame-2048', { name: 'Priyanka Shah', email: 'ps@example.test' })).toBeNull();
  });

  test('sign-up refuses a weak password', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Weak Pw', email: unique('weak'), password: 'password123', accountType: 'freelancer'
    });
    expect(res.status).toBe(400);
  });
});

describe('change password', () => {
  test('needs the current password, then signs out older sessions', async () => {
    const email = unique('chg');
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Change Me', email, password: 'Cut-Frame-2048', accountType: 'freelancer'
    });
    expect(signup.status).toBe(201);
    const oldToken = signup.body.token;
    // Tokens carry whole seconds; make sure the change happens in a later second.
    await new Promise((r) => setTimeout(r, 1100));

    const auth = (t) => ({ Authorization: `Bearer ${t}` });
    const wrong = await request(app).post('/api/auth/change-password').set(auth(oldToken))
      .send({ currentPassword: 'not-it-12345', newPassword: 'Grade-Shot-7781' });
    expect(wrong.status).toBe(400);

    await new Promise((r) => setTimeout(r, 1100));
    const ok = await request(app).post('/api/auth/change-password').set(auth(oldToken))
      .send({ currentPassword: 'Cut-Frame-2048', newPassword: 'Grade-Shot-7781' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();

    expect((await request(app).get('/api/auth/me').set(auth(oldToken))).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth(ok.body.token))).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ id: email, password: 'Grade-Shot-7781' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ id: email, password: 'Cut-Frame-2048' })).status).toBe(401);
  });
});
