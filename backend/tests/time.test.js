const { app, request, USERS, as, tomorrow } = require('./helpers');
const { pool } = require('../src/db/pool');
const { currentMonth, today } = require('../src/services/money');

const made = { tasks: [], clients: [] };
const clean = async () => {
  if (made.tasks.length) await pool.query('DELETE FROM tasks WHERE id = ANY($1)', [made.tasks]);
  if (made.clients.length) await pool.query('DELETE FROM clients WHERE id = ANY($1)', [made.clients]);
  await pool.query('DELETE FROM salaries WHERE user_id = ANY($1)', [[USERS.employee, USERS.otherEmployee]]);
  await pool.query("UPDATE agency_settings SET value = '8' WHERE key = 'work_hours_per_day'");
  await pool.query("DELETE FROM agency_settings WHERE key = 'timer_limits'");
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

describe('forgotten timers', () => {
  // Pretends the employee's timer on this task started and was last used then
  // (agency time, days ago), as if nobody had looked since.
  const forget = async (taskId, daysAgo, started, active) => {
    await pool.query(
      `UPDATE task_time_entries SET
         started_at = ((NOW() AT TIME ZONE 'Asia/Kolkata')::date - $2::int + $3::time) AT TIME ZONE 'Asia/Kolkata',
         last_active_at = ((NOW() AT TIME ZONE 'Asia/Kolkata')::date - $2::int + $4::time) AT TIME ZONE 'Asia/Kolkata'
       WHERE task_id = $1 AND ended_at IS NULL`, [taskId, daysAgo, started, active]
    );
  };
  const endOf = async (id) => (await pool.query(
    `SELECT to_char(ended_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') AS t FROM task_time_entries WHERE id = $1`, [id])).rows[0].t;
  let owner;
  let emp;
  let task;
  const startForgotten = async (...when) => {
    expect((await emp.post(`/api/time/tasks/${task.id}/start`)).status).toBe(201);
    await forget(task.id, ...when);
  };
  beforeAll(async () => {
    owner = await as('owner');
    emp = await as('employee');
    task = await newTask(owner, { assignedTo: USERS.employee });
  });
  beforeEach(async () => {
    await pool.query('DELETE FROM task_time_entries WHERE user_id = $1', [USERS.employee]);
    await pool.query("DELETE FROM agency_settings WHERE key = 'timer_limits'");
  });

  test('stops after 3 hours without activity, at that moment', async () => {
    await startForgotten(2, '10:00', '10:30');
    const { running, check } = (await emp.get('/api/time/running')).body;
    expect(running).toBeNull();
    expect(check).toMatchObject({ taskId: task.id, minutes: 210, autoStopped: 'idle' });
    expect(await endOf(check.id)).toBe('13:30');
  });

  test('stops at the end of the working day, even while in use', async () => {
    await startForgotten(1, '19:00', '19:55');
    const { check } = (await emp.get('/api/time/running')).body;
    expect(check).toMatchObject({ minutes: 60, autoStopped: 'day_end' });
    expect(await endOf(check.id)).toBe('20:00');
  });

  test('a timer started after the working day only has the activity limit until the next day', async () => {
    await startForgotten(3, '21:00', '22:00');
    expect((await emp.get('/api/time/running')).body.check).toMatchObject({ minutes: 240, autoStopped: 'idle' });
  });

  test('a timer in use keeps running; activity after it stopped is too late', async () => {
    await owner.put('/api/time/settings').send({ idleHours: 12 });
    await emp.post(`/api/time/tasks/${task.id}/start`);
    const active = await emp.post('/api/time/activity');
    expect(active.body).toMatchObject({ running: { taskId: task.id }, check: null });
    expect((await pool.query('SELECT last_active_at FROM task_time_entries WHERE user_id = $1', [USERS.employee])).rows[0].last_active_at).not.toBeNull();
    await forget(task.id, 2, '09:00', '09:00');
    const late = await emp.post('/api/time/activity');
    expect(late.body).toMatchObject({ running: null, check: { minutes: 660, autoStopped: 'day_end' } });
  });

  test('both limits are settings, for the owner only', async () => {
    expect((await emp.get('/api/time/settings')).body).toMatchObject({ dayEnd: '20:00', idleHours: 3 });
    expect((await emp.put('/api/time/settings').send({ idleHours: 5 })).status).toBe(403);
    expect((await owner.put('/api/time/settings').send({ dayEnd: '25:00' })).status).toBe(400);
    expect((await owner.put('/api/time/settings').send({ idleHours: 0 })).status).toBe(400);
    expect((await owner.put('/api/time/settings').send({ idleHours: '3' })).status).toBe(400);
    expect((await owner.put('/api/time/settings').send({ dayEnd: '18:30', idleHours: 1.5 })).body).toMatchObject({ dayEnd: '18:30', idleHours: 1.5, hoursPerDay: 8 });
    // Changing one thing leaves the other alone.
    expect((await owner.put('/api/time/settings').send({ hoursPerDay: 8 })).body).toMatchObject({ dayEnd: '18:30', idleHours: 1.5 });

    await startForgotten(2, '10:00', '10:00');
    expect((await emp.get('/api/time/running')).body.check).toMatchObject({ minutes: 90, autoStopped: 'idle' });
    await pool.query('DELETE FROM task_time_entries WHERE user_id = $1', [USERS.employee]);
    await startForgotten(2, '18:00', '18:10');
    expect((await emp.get('/api/time/running')).body.check).toMatchObject({ minutes: 30, autoStopped: 'day_end' });
  });

  test('keep it, or set the real time; asked once', async () => {
    await startForgotten(2, '10:00', '10:00');
    const { check } = (await emp.get('/api/time/running')).body;
    const url = `/api/time/entries/${check.id}`;
    expect((await emp.patch(url).send({})).status).toBe(400);
    expect((await emp.patch(url).send({ minutes: 0 })).status).toBe(400);
    expect((await emp.patch(url).send({ minutes: 721 })).status).toBe(400);
    expect((await (await as('otherEmployee')).patch(url).send({ keep: true })).status).toBe(403);
    expect((await emp.patch('/api/time/entries/nope').send({ keep: true })).status).toBe(404);

    const set = await emp.patch(url).send({ minutes: 75 });
    expect([set.status, set.body.entry.minutes, await endOf(check.id)]).toEqual([200, 75, '11:15']);
    expect((await emp.get('/api/time/running')).body.check).toBeNull();
    expect((await emp.get(`/api/time/tasks/${task.id}/entries`)).body.totalMinutes).toBe(75);

    // Keeping it changes nothing but the question.
    await startForgotten(3, '10:00', '10:00');
    const again = (await emp.get('/api/time/running')).body.check;
    expect((await emp.patch(`/api/time/entries/${again.id}`).send({ keep: true })).body.entry.minutes).toBe(180);
    expect((await emp.get('/api/time/running')).body.check).toBeNull();
  });

  test('a running timer can’t be edited; stopping or starting one never adds the forgotten hours', async () => {
    await emp.post(`/api/time/tasks/${task.id}/start`);
    const { running } = (await emp.get('/api/time/running')).body;
    expect((await emp.patch(`/api/time/entries/${running.id}`).send({ minutes: 5 })).status).toBe(400);
    await forget(task.id, 2, '10:00', '10:00');
    expect((await emp.post('/api/time/stop')).status).toBe(400); // already stopped by itself
    const start = await emp.post(`/api/time/tasks/${task.id}/start`);
    expect([start.status, start.body.message]).toEqual([201, 'Timer started.']);
    expect((await emp.get(`/api/time/tasks/${task.id}/entries`)).body.totalMinutes).toBe(180);
    await emp.post('/api/time/stop');
  });

  test('client cost counts a forgotten timer only up to its limit, before the person is back', async () => {
    const client = (await owner.post('/api/clients').send({ name: `QA forgotten ${Date.now()}` })).body.client;
    made.clients.push(client.id);
    const t = await newTask(owner, { assignedTo: USERS.employee, clientId: client.id });
    await emp.post(`/api/time/tasks/${t.id}/start`);
    // Midnight, about a month ago: 3 hours, long before that day's end.
    await pool.query(
      `UPDATE task_time_entries SET started_at = date_trunc('month', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' - INTERVAL '30 days' WHERE task_id = $1`, [t.id]
    );
    const { monthCosts } = require('../src/services/teamCost');
    const { inWorkspace } = require('../src/db/pool');
    const { rows } = await pool.query("SELECT to_char(started_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS m FROM task_time_entries WHERE task_id = $1", [t.id]);
    const costs = await inWorkspace('ws_main', () => monthCosts(rows[0].m));
    expect(costs.byClient.get(client.id).minutes).toBe(180);
  });
});

test('clean up', clean);
