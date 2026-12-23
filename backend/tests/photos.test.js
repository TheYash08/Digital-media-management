// Profile photos: upload, replace, remove, and who can reach them.
const { app, request, as } = require('./helpers');
const { pool } = require('../src/db/pool');

const PASSWORD = 'Cut-Frame-2048';
const jpeg = (fill, size = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size, fill)]);
const signUp = async (name) => {
  await pool.query('DELETE FROM rate_limits');
  const email = `photo.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await request(app).post('/api/auth/signup').send({ name, email, password: PASSWORD, accountType: 'freelancer' });
  if (res.status !== 201) throw new Error(`Sign-up failed: ${res.status} ${res.body.message}`);
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${res.body.token}`);
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch'), delete: wrap('delete'), user: res.body.user };
};
const put = (who, data, type = 'image/jpeg') => who.put('/api/auth/me/photo').set('Content-Type', type).send(data);

let me;
beforeAll(async () => { me = await signUp('Pia Photo'); });

test('upload, replace and remove', async () => {
  const first = await put(me, jpeg(1));
  expect([first.status, first.body.user.passwordHash]).toEqual([200, undefined]);
  const url = first.body.user.avatarUrl;
  expect(url).toMatch(/^\/api\/avatars\/[0-9a-f]{32}$/);

  // An <img> tag sends no sign-in header.
  const img = await request(app).get(url);
  expect(img.status).toBe(200);
  expect(img.headers['content-type']).toBe('image/jpeg');
  expect(img.headers['cache-control']).toContain('immutable');
  expect(img.body.equals(jpeg(1))).toBe(true);
  expect((await me.get('/api/users')).body.users[0].avatarUrl).toBe(url);

  // Changing the name keeps the photo.
  expect((await me.patch('/api/auth/me').send({ name: 'Pia Picture' })).body.user.avatarUrl).toBe(url);

  const second = (await put(me, jpeg(2))).body.user.avatarUrl;
  expect(second).not.toBe(url);
  expect((await request(app).get(url)).status).toBe(404);
  expect((await request(app).get(second)).body.equals(jpeg(2))).toBe(true);

  const gone = await me.delete('/api/auth/me/photo');
  expect([gone.status, gone.body.user.avatarUrl]).toEqual([200, null]);
  expect((await request(app).get(second)).status).toBe(404);
  expect((await pool.query('SELECT 1 FROM user_photos WHERE user_id = $1', [me.user.id])).rowCount).toBe(0);
});

test('only real pictures of a sensible size', async () => {
  expect((await put(me, Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>${' '.repeat(200)}`))).status).toBe(400);
  expect((await put(me, Buffer.alloc(0))).status).toBe(400);
  expect((await me.put('/api/auth/me/photo').send({ a: 1 })).status).toBe(400);
  expect((await put(me, jpeg(1, 1024 * 1024))).status).toBe(413);
});

test('needs a sign-in, and shared demo accounts keep their photo', async () => {
  expect((await request(app).put('/api/auth/me/photo').set('Content-Type', 'image/jpeg').send(jpeg(1))).status).toBe(401);
  const demo = await as('owner');
  expect((await put(demo, jpeg(1))).status).toBe(403);
  expect((await demo.delete('/api/auth/me/photo')).status).toBe(403);
});

test('one account never changes or lists another one\'s photo', async () => {
  const other = await signUp('Omar Other');
  const url = (await put(me, jpeg(3))).body.user.avatarUrl;
  await put(other, jpeg(4));
  await other.delete('/api/auth/me/photo');
  expect((await request(app).get(url)).body.equals(jpeg(3))).toBe(true);
  expect(JSON.stringify((await other.get('/api/users')).body)).not.toContain(url);
});

test('a new name redraws the initials', async () => {
  const fresh = await signUp('Asha Bose');
  expect(fresh.user.avatarUrl).toContain('data:image/svg');
  expect((await fresh.patch('/api/auth/me').send({ title: 'Editor' })).body.user.avatarUrl).toContain('data:image/svg');
  expect((await fresh.patch('/api/auth/me').send({ name: 'Zoya Khan' })).body.user.avatarUrl).toBeNull();
});
