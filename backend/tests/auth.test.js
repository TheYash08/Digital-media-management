const { app, request, USERS, as } = require('./helpers');

describe('login', () => {
  test('a demo owner can sign in and read their own account', async () => {
    const res = await request(app).post('/api/auth/login').send({ id: USERS.owner, password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.passwordHash).toBeUndefined();

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(USERS.owner);
    expect(me.body.user.passwordHash).toBeUndefined();
  });

  test('a wrong password is refused', async () => {
    const res = await request(app).post('/api/auth/login').send({ id: USERS.employee, password: 'not-it' });
    expect(res.status).toBe(401);
    expect(res.body.token).toBeUndefined();
  });

  test('the wrong "Login as" role is refused', async () => {
    const res = await request(app).post('/api/auth/login').send({ id: USERS.employee, password: 'password123', role: 'owner' });
    expect(res.status).toBe(401);
  });

  test('requests without a valid token are refused', async () => {
    // No token: 401. A token that isn't valid (forged or expired): 403.
    expect((await request(app).get('/api/tasks')).status).toBe(401);
    expect((await request(app).get('/api/tasks').set('Authorization', 'Bearer nonsense')).status).toBe(403);
  });

  test('health check answers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });

  test('the old reset-demo endpoint is gone', async () => {
    const owner = await as('owner');
    expect((await owner.post('/api/auth/reset-demo-data')).status).toBe(404);
  });
});
