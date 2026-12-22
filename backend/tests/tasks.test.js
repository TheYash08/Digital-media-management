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
