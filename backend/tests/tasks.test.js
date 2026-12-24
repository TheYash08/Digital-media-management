const { USERS, as, tomorrow } = require('./helpers');

const newTask = (over = {}) => ({
  title: `Test task ${Date.now()}`, type: 'video_editing', assignedTo: USERS.employee, deadline: tomorrow(), urgency: 'medium', ...over
});

describe('tasks', () => {
  test('an owner creates a task and its employee works it through to approval', async () => {
    const owner = await as('owner');
    const emp = await as('employee');

    const created = await owner.post('/api/tasks').send(newTask());
    expect(created.status).toBe(201);
    const id = created.body.task.id;
    expect(created.body.task.status).toBe('not_started');

    const mine = await emp.get('/api/tasks');
    expect(mine.status).toBe(200);
    expect(mine.body.tasks.some((t) => t.id === id)).toBe(true);

    expect((await emp.post(`/api/tasks/${id}/start`)).body.task.status).toBe('in_progress');
    const submitted = await emp.post(`/api/tasks/${id}/submit`).send({ note: 'First cut' });
    expect(submitted.status).toBe(200);
    expect(submitted.body.task.status).toBe('shared_for_approval');

    const approved = await owner.post(`/api/tasks/${id}/approve`).send({});
    expect(approved.status).toBe(200);
    expect(approved.body.task.status).toBe('finished');

    expect((await owner.delete(`/api/tasks/${id}`)).status).toBe(200);
    expect((await owner.get(`/api/tasks/${id}`)).status).toBe(404);
  });

  test('a task needs a title, a type and someone on the team', async () => {
    const owner = await as('owner');
    expect((await owner.post('/api/tasks').send(newTask({ title: '' }))).status).toBe(400);
    expect((await owner.post('/api/tasks').send(newTask({ assignedTo: 'user_nobody' }))).status).toBe(400);
  });

  test('the list pages and counts when asked', async () => {
    const owner = await as('owner');
    const res = await owner.get('/api/tasks?limit=2&offset=0');
    expect(res.status).toBe(200);
    expect(res.body.tasks.length).toBeLessThanOrEqual(2);
    expect(typeof res.body.total).toBe('number');
  });
});

describe('task search', () => {
  test('finds tasks by the assignee\'s name', async () => {
    const owner = await as('owner');
    const emp = (await owner.get(`/api/users/${USERS.employee}`)).body.user
      || (await owner.get('/api/users')).body.users.find((u) => u.id === USERS.employee);
    const first = emp.name.split(' ')[0];
    const res = await owner.get('/api/tasks').query({ search: first.toLowerCase() });
    expect(res.status).toBe(200);
    expect(res.body.tasks.length).toBeGreaterThan(0);
    expect(res.body.tasks.some((t) => t.assignedTo === USERS.employee)).toBe(true);
  });
});

describe('live updates on an open task', () => {
  const http = require('http');
  const { app, as, USERS, tomorrow } = require('./helpers');

  test('a comment reaches people who have the task open, and only them', async () => {
    const [owner, emp, other] = [await as('owner'), await as('employee'), await as('otherEmployee')];
    const make = async () => (await owner.post('/api/tasks').send({ title: 'QA live', type: 'video_editing', assignedTo: USERS.employee, deadline: tomorrow() })).body.task.id;
    const [id, quiet] = [await make(), await make()];
    expect((await other.get(`/api/tasks/${id}/live`)).status).toBe(403);
    expect((await emp.get('/api/tasks/nope/live')).status).toBe(404);

    const server = http.createServer(app).listen(0);
    const listen = async (taskId) => {
      const { mode, url } = (await emp.get(`/api/tasks/${taskId}/live`)).body;
      expect(mode).toBe('local');
      const box = { text: '' };
      await new Promise((ok) => {
        box.req = http.get({ port: server.address().port, path: url }, (res) => { res.on('data', (d) => { box.text += d; ok(); }); });
        box.req.on('error', () => {});
      });
      return box;
    };
    const [here, elsewhere] = [await listen(id), await listen(quiet)];
    await owner.post(`/api/tasks/${id}/comments`).send({ content: 'Private words' });
    await emp.post(`/api/tasks/${id}/start`);
    await new Promise((r) => { setTimeout(r, 100); });
    expect(here.text.match(/"name":"task"/g)).toHaveLength(2);
    expect(here.text).not.toContain('Private words'); // only says that something changed
    expect(elsewhere.text).not.toContain('"name"');

    here.req.destroy(); elsewhere.req.destroy();
    server.closeAllConnections();
    await new Promise((r) => { server.close(r); });
    for (const t of [id, quiet]) await owner.delete(`/api/tasks/${t}`);
  });
});
