const { USERS, as, tomorrow } = require('./helpers');

let foreignTask; // assigned to an employee in the other manager's team

beforeAll(async () => {
  const owner = await as('owner');
  const res = await owner.post('/api/tasks').send({
    title: `Other team task ${Date.now()}`, type: 'video_editing', assignedTo: USERS.otherEmployee, deadline: tomorrow(), urgency: 'medium'
  });
  foreignTask = res.body.task;
});

afterAll(async () => {
  const owner = await as('owner');
  if (foreignTask) await owner.delete(`/api/tasks/${foreignTask.id}`);
});

describe('who can see and do what', () => {
  test('an employee only sees their own tasks', async () => {
    const emp = await as('employee');
    const list = await emp.get('/api/tasks');
    expect(list.body.tasks.every((t) => t.assignedTo === USERS.employee)).toBe(true);
    expect((await emp.get(`/api/tasks/${foreignTask.id}`)).status).toBe(403);
    expect((await emp.post(`/api/tasks/${foreignTask.id}/start`)).status).toBe(403);
  });

  test('a Project Leader (manager role) works on every task, like the owner', async () => {
    const mgr = await as('manager');
    expect((await mgr.get(`/api/tasks/${foreignTask.id}`)).status).toBe(200);
    expect((await mgr.patch(`/api/tasks/${foreignTask.id}`).send({ urgency: 'high' })).status).toBe(200);
    const list = await mgr.get('/api/tasks');
    expect(list.body.tasks.some((t) => t.id === foreignTask.id)).toBe(true);
  });

  test('employees cannot create, edit or delete tasks', async () => {
    const emp = await as('employee');
    expect((await emp.post('/api/tasks').send({ title: 'x', type: 'video_editing', assignedTo: USERS.employee, deadline: tomorrow() })).status).toBe(403);
    expect((await emp.patch(`/api/tasks/${foreignTask.id}`).send({ title: 'y' })).status).toBe(403);
    expect((await emp.delete(`/api/tasks/${foreignTask.id}`)).status).toBe(403);
  });

  test('clients are for the owner (managers get names only)', async () => {
    const emp = await as('employee');
    expect((await emp.get('/api/clients')).status).toBe(403);
    const mgr = await as('manager');
    expect((await mgr.get('/api/clients')).status).toBe(200);
    expect((await mgr.post('/api/clients').send({ name: 'Nope' })).status).toBe(403);
  });

  test('only the owner manages the team', async () => {
    const mgr = await as('manager');
    expect((await mgr.post('/api/users').send({ name: 'X', email: 'x@example.test', password: 'password123', role: 'employee' })).status).toBe(403);
    expect((await mgr.delete(`/api/users/${USERS.employee}`)).status).toBe(403);
  });

  test('only the owner or a manager creates review projects and shares links', async () => {
    const emp = await as('employee');
    expect((await emp.post('/api/reviews/projects').send({ name: 'No' })).status).toBe(403);
    expect((await emp.post('/api/reviews/links').send({ projectId: 'rp_nope' })).status).toBe(403);
  });
});
