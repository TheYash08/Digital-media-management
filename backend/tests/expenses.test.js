const { app, request, as } = require('./helpers');
const { pool } = require('../src/db/pool');
const { currentMonth } = require('../src/services/money');

const shift = (month, by) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const NOW = currentMonth();
const LAST = shift(NOW, -1);
const TWO_AGO = shift(NOW, -2);
const NEXT = shift(NOW, 1);

const clean = async () => {
  await pool.query("DELETE FROM agency_expenses WHERE description LIKE 'QA %'");
  await pool.query("DELETE FROM recurring_expenses WHERE description LIKE 'QA %'");
};
beforeAll(clean);

describe('agency expenses', () => {
  test('owner only', async () => {
    expect((await request(app).get('/api/expenses')).status).toBe(401);
    expect((await (await as('manager')).get('/api/expenses')).status).toBe(403);
    expect((await (await as('employee')).post('/api/expenses').send({ description: 'QA x', amount: 1, spentOn: '2026-01-01' })).status).toBe(403);
  });

  test('one-off expenses: add, check, edit, remove', async () => {
    const owner = await as('owner');
    expect((await owner.post('/api/expenses').send({ description: '', amount: 10, spentOn: `${LAST}-03` })).status).toBe(400);
    expect((await owner.post('/api/expenses').send({ description: 'QA laptop', amount: 0, spentOn: `${LAST}-03` })).status).toBe(400);
    expect((await owner.post('/api/expenses').send({ description: 'QA laptop', amount: 10, category: 'food', spentOn: `${LAST}-03` })).status).toBe(400);
    expect((await owner.post('/api/expenses').send({ description: 'QA laptop', amount: 10, spentOn: '2026-02-30' })).status).toBe(400);

    const add = await owner.post('/api/expenses').send({ description: 'QA laptop', category: 'equipment', amount: 72000, spentOn: `${LAST}-03` });
    expect(add.status).toBe(201);
    const edit = await owner.patch(`/api/expenses/${add.body.expense.id}`).send({ amount: 70000 });
    expect(edit.body.expense.amount).toBe(70000);
    const list = await owner.get('/api/expenses').query({ month: LAST });
    expect(list.body.items.find((e) => e.id === add.body.expense.id).amount).toBe(70000);
    expect((await owner.delete(`/api/expenses/${add.body.expense.id}`)).status).toBe(200);
    expect((await owner.delete(`/api/expenses/${add.body.expense.id}`)).status).toBe(404);
  });

  test('repeating expenses fill in each month that has started, once', async () => {
    const owner = await as('owner');
    expect((await owner.post('/api/expenses/recurring').send({ description: 'QA rent', amount: 25000, dayOfMonth: 31 })).status).toBe(400);
    expect((await owner.post('/api/expenses/recurring').send({ description: 'QA rent', amount: 25000, startMonth: NOW, endMonth: LAST })).status).toBe(400);

    const rule = await owner.post('/api/expenses/recurring')
      .send({ description: 'QA rent', category: 'rent', amount: 25000, dayOfMonth: 5, startMonth: TWO_AGO });
    expect(rule.status).toBe(201);

    for (const month of [TWO_AGO, LAST, NOW]) {
      const got = await owner.get('/api/expenses').query({ month });
      const rent = got.body.items.filter((e) => e.recurringId === rule.body.recurring.id);
      expect(rent).toHaveLength(1);
      expect(rent[0]).toMatchObject({ amount: 25000, spentOn: `${month}-05`, repeating: true });
    }
    // Looking again doesn't add a second entry; next month isn't made early.
    expect((await owner.get('/api/expenses').query({ month: NOW })).body.items.filter((e) => e.recurringId === rule.body.recurring.id)).toHaveLength(1);
    expect((await owner.get('/api/expenses').query({ month: NEXT })).body.items.filter((e) => e.recurringId === rule.body.recurring.id)).toHaveLength(0);

    // Removing one month's entry skips just that month, for good.
    const last = (await owner.get('/api/expenses').query({ month: LAST })).body.items.find((e) => e.recurringId === rule.body.recurring.id);
    expect((await owner.delete(`/api/expenses/${last.id}`)).body.message).toMatch(/still repeats/);
    expect((await owner.get('/api/expenses').query({ month: LAST })).body.items.filter((e) => e.recurringId === rule.body.recurring.id)).toHaveLength(0);

    // A new amount applies to months not made yet.
    expect((await owner.patch(`/api/expenses/recurring/${rule.body.recurring.id}`).send({ amount: 27000 })).status).toBe(200);
    expect((await owner.get('/api/expenses').query({ month: NOW })).body.items.find((e) => e.recurringId === rule.body.recurring.id).amount).toBe(25000);

    // Stopping it keeps what was already added.
    expect((await owner.delete(`/api/expenses/recurring/${rule.body.recurring.id}`)).status).toBe(200);
    expect((await owner.get('/api/expenses').query({ month: TWO_AGO })).body.items.some((e) => e.description === 'QA rent')).toBe(true);
  });
});

describe('monthly profit and loss', () => {
  test('received − client costs − payroll − agency expenses, month by month', async () => {
    const owner = await as('owner');
    expect((await (await as('manager')).get('/api/billing/pnl')).status).toBe(403);
    expect((await owner.get('/api/billing/pnl').query({ months: 0 })).status).toBe(400);

    const before = (await owner.get('/api/billing/pnl').query({ end: LAST, months: 2 })).body;
    const client = (await owner.post('/api/clients').send({ name: `QA PnL ${Date.now()}` })).body.client;
    await owner.post(`/api/billing/clients/${client.id}/payments`).send({ amount: 100000, paidOn: `${LAST}-10` });
    await owner.post(`/api/billing/clients/${client.id}/costs`).send({ description: 'QA drone', amount: 8000, spentOn: `${LAST}-12` });
    await owner.post('/api/expenses').send({ description: 'QA software', category: 'software', amount: 4500, spentOn: `${LAST}-15` });

    const after = (await owner.get('/api/billing/pnl').query({ end: LAST, months: 2 })).body;
    expect(after.months.map((m) => m.month)).toEqual([TWO_AGO, LAST]);
    const b = before.months[1];
    const a = after.months[1];
    expect(a.received - b.received).toBe(100000);
    expect(a.clientCosts - b.clientCosts).toBe(8000);
    expect(a.agencyExpenses - b.agencyExpenses).toBe(4500);
    expect(a.profit - b.profit).toBe(100000 - 8000 - 4500);
    expect(a.profit).toBeCloseTo(a.received - a.clientCosts - a.payroll - a.agencyExpenses, 2);

    const overview = (await owner.get('/api/billing/overview').query({ month: LAST })).body;
    expect(overview.totals.agencyExpenses).toBe(a.agencyExpenses);
    expect(overview.totals.profit).toBe(a.profit);

    await owner.delete(`/api/clients/${client.id}`);
  });
});

test('clean up', clean);
