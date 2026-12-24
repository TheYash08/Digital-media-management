const { USERS, as, tomorrow } = require('./helpers');
const { pool } = require('../src/db/pool');
const { today } = require('../src/services/money');

const made = { tasks: [], clients: [] };
const clean = async () => {
  if (made.tasks.length) await pool.query('DELETE FROM tasks WHERE id = ANY($1)', [made.tasks]);
  if (made.clients.length) await pool.query('DELETE FROM clients WHERE id = ANY($1)', [made.clients]);
  await pool.query('DELETE FROM salaries WHERE user_id = ANY($1)', [[USERS.employee, USERS.otherEmployee]]);
};
beforeAll(clean);

const newTask = async (owner, extra) => {
  const res = await owner.post('/api/tasks').send({ title: `QA time ${Date.now()}`, type: 'video_editing', deadline: tomorrow(), urgency: 'medium', ...extra });
  made.tasks.push(res.body.task.id);
  return res.body.task;
};

describe('profit per client', () => {
  test('received − client costs − freelance pay; salaries are not split by client', async () => {
    const owner = await as('owner');
    await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ payType: 'salaried', monthlySalary: 40000 });
    await owner.put(`/api/payroll/salaries/${USERS.otherEmployee}`).send({ payType: 'freelance', rates: { video_editing: 1500 } });

    const client = (await owner.post('/api/clients').send({ name: `QA true profit ${Date.now()}` })).body.client;
    made.clients.push(client.id);
    await owner.post(`/api/billing/clients/${client.id}/payments`).send({ amount: 10000, paidOn: today() });
    await owner.post(`/api/billing/clients/${client.id}/costs`).send({ description: 'QA stock', amount: 1000, spentOn: today() });

    // A finished task by the salaried editor adds nothing; the freelancer's costs 1500.
    const edit = await newTask(owner, { assignedTo: USERS.employee, clientId: client.id });
    const piece = await newTask(owner, { assignedTo: USERS.otherEmployee, clientId: client.id });
    await pool.query("UPDATE tasks SET status = 'finished', finished_at = NOW(), approved_at = NOW() WHERE id = ANY($1)", [[edit.id, piece.id]]);

    const detail = (await owner.get(`/api/billing/clients/${client.id}`)).body.summary;
    expect(detail).toMatchObject({ teamCostThisMonth: 1500, trueProfitThisMonth: 7500 });

    const row = (await owner.get('/api/billing/overview')).body.clients.find((c) => c.id === client.id);
    expect(row).toMatchObject({ profit: 9000, teamCost: 1500, trueProfit: 7500 });
  });
});

test('clean up', clean);
