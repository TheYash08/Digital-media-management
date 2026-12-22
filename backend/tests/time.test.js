const { app, request, USERS, as, tomorrow } = require('./helpers');
const { pool } = require('../src/db/pool');
const { currentMonth, today } = require('../src/services/money');

const made = { tasks: [], clients: [] };
const clean = async () => {
  if (made.tasks.length) await pool.query('DELETE FROM tasks WHERE id = ANY($1)', [made.tasks]);
  if (made.clients.length) await pool.query('DELETE FROM clients WHERE id = ANY($1)', [made.clients]);
  await pool.query('DELETE FROM salaries WHERE user_id = ANY($1)', [[USERS.employee, USERS.otherEmployee]]);
  await pool.query("UPDATE agency_settings SET value = '8' WHERE key = 'work_hours_per_day'");
};
beforeAll(clean);

const newTask = async (owner, extra) => {
  const res = await owner.post('/api/tasks').send({ title: `QA time ${Date.now()}`, type: 'video_editing', deadline: tomorrow(), urgency: 'medium', ...extra });
  made.tasks.push(res.body.task.id);
  return res.body.task;
};

describe('timing tasks', () => {
  test('start, switch and stop a timer; only on tasks you can open', async () => {
    const owner = await as('owner');
    const emp = await as('employee');
    const a = await newTask(owner, { assignedTo: USERS.employee });
    const b = await newTask(owner, { assignedTo: USERS.employee });
    const theirs = await newTask(owner, { assignedTo: USERS.otherEmployee });

    expect((await request(app).post(`/api/time/tasks/${a.id}/start`)).status).toBe(401);
    expect((await emp.post(`/api/time/tasks/${theirs.id}/start`)).status).toBe(403);
    expect((await emp.post('/api/time/tasks/nope/start')).status).toBe(404);

    const start = await emp.post(`/api/time/tasks/${a.id}/start`);
    expect(start.status).toBe(201);
    expect(start.body.running.taskId).toBe(a.id);
    expect((await emp.post(`/api/time/tasks/${a.id}/start`)).status).toBe(409);
    expect((await emp.get('/api/time/running')).body.running.taskId).toBe(a.id);

    // Starting on another task stops the first one.
    const sw = await emp.post(`/api/time/tasks/${b.id}/start`);
    expect(sw.body.message).toMatch(/other timer was stopped/);
    const aEntries = (await emp.get(`/api/time/tasks/${a.id}/entries`)).body;
    expect(aEntries.entries).toHaveLength(1);
    expect(aEntries.entries[0].minutes).toBeGreaterThanOrEqual(1);

    const stop = await emp.post('/api/time/stop').send({ note: 'Rough cut' });
    expect(stop.status).toBe(200);
    expect(stop.body.entry).toMatchObject({ running: false, note: 'Rough cut' });
    expect((await emp.post('/api/time/stop')).status).toBe(400);
    expect((await emp.get('/api/time/running')).body.running).toBeNull();

    // A Project Leader can time any task.
    const lead = await as('manager');
    expect((await lead.post(`/api/time/tasks/${theirs.id}/start`)).status).toBe(201);
    await lead.post('/api/time/stop');
  });

  test('time logged by hand is checked; members remove only their own', async () => {
    const owner = await as('owner');
    const emp = await as('employee');
    const task = await newTask(owner, { assignedTo: USERS.employee });
    expect((await emp.post(`/api/time/tasks/${task.id}/entries`).send({ minutes: 0 })).status).toBe(400);
    expect((await emp.post(`/api/time/tasks/${task.id}/entries`).send({ minutes: 721 })).status).toBe(400);
    expect((await emp.post(`/api/time/tasks/${task.id}/entries`).send({ minutes: 30, day: '2099-01-01' })).status).toBe(400);
    const log = await emp.post(`/api/time/tasks/${task.id}/entries`).send({ minutes: 90, day: today(), note: 'Colour pass' });
    expect(log.status).toBe(201);
    expect(log.body.entry).toMatchObject({ minutes: 90, source: 'manual', day: today() });
    const list = (await owner.get(`/api/time/tasks/${task.id}/entries`)).body;
    expect(list.totalMinutes).toBe(90);

    const leadLog = await (await as('manager')).post(`/api/time/tasks/${task.id}/entries`).send({ minutes: 15 });
    expect((await emp.delete(`/api/time/entries/${leadLog.body.entry.id}`)).status).toBe(403);
    expect((await owner.delete(`/api/time/entries/${leadLog.body.entry.id}`)).status).toBe(200);
  });
});

describe('true profit per client', () => {
  test('received − client costs − salaried hours × hourly cost − freelance pieces', async () => {
    const owner = await as('owner');
    expect((await (await as('manager')).put('/api/time/settings').send({ hoursPerDay: 9 })).status).toBe(403);
    expect((await owner.put('/api/time/settings').send({ hoursPerDay: 30 })).status).toBe(400);
    expect((await owner.put('/api/time/settings').send({ hoursPerDay: 8 })).status).toBe(200);

    const month = currentMonth();
    const workingDays = (await owner.get('/api/attendance').query({ month })).body.workingDays;
    // A salary that makes the hourly cost exactly ₹250.
    await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ payType: 'salaried', monthlySalary: workingDays * 8 * 250 });
    await owner.put(`/api/payroll/salaries/${USERS.otherEmployee}`).send({ payType: 'freelance', rates: { video_editing: 1500 } });

    const client = (await owner.post('/api/clients').send({ name: `QA true profit ${Date.now()}` })).body.client;
    made.clients.push(client.id);
    await owner.post(`/api/billing/clients/${client.id}/payments`).send({ amount: 10000, paidOn: today() });
    await owner.post(`/api/billing/clients/${client.id}/costs`).send({ description: 'QA stock', amount: 1000, spentOn: today() });

    // 2 hours by the salaried editor on this client's task: 2 × 250 = 500.
    const edit = await newTask(owner, { assignedTo: USERS.employee, clientId: client.id });
    await (await as('employee')).post(`/api/time/tasks/${edit.id}/entries`).send({ minutes: 120 });
    // One finished piece by the freelancer: 1500. Their timed hours don't add cost.
    const piece = await newTask(owner, { assignedTo: USERS.otherEmployee, clientId: client.id });
    await pool.query("UPDATE tasks SET status = 'finished', finished_at = NOW(), approved_at = NOW() WHERE id = $1", [piece.id]);
    await (await as('otherEmployee')).post(`/api/time/tasks/${piece.id}/entries`).send({ minutes: 60 });

    const detail = (await owner.get(`/api/billing/clients/${client.id}`)).body.summary;
    expect(detail).toMatchObject({ teamMinutesThisMonth: 180, teamCostThisMonth: 2000, trueProfitThisMonth: 7000 });

    const row = (await owner.get('/api/billing/overview')).body.clients.find((c) => c.id === client.id);
    expect(row).toMatchObject({ profit: 9000, teamCost: 2000, trueProfit: 7000, teamMinutes: 180 });

    const summary = (await owner.get('/api/time/summary')).body;
    const emp = summary.members.find((m) => m.userId === USERS.employee);
    expect(emp.hourlyCost).toBe(250);
    expect((await (await as('employee')).get('/api/time/summary')).status).toBe(403);
  });
});

test('clean up', clean);
