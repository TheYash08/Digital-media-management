const { USERS, as } = require('./helpers');
const { today, currentMonth } = require('../src/services/money');

describe('attendance', () => {
  test('a member checks in once and out once; leads see and correct the team', async () => {
    const emp = await as('employee');
    // Start from a clean day for this person.
    const owner = await as('owner');
    await owner.delete(`/api/attendance/${USERS.employee}/${today()}`);

    const first = await emp.post('/api/attendance/check-in');
    expect(first.status).toBe(200);
    expect(first.body.record.status).toBe('present');
    expect((await emp.post('/api/attendance/check-in')).status).toBe(409);
    expect((await emp.post('/api/attendance/check-out')).status).toBe(200);
    expect((await emp.post('/api/attendance/check-out')).status).toBe(409);

    // The member sees only themselves; the Project Leader sees everyone.
    const mine = await emp.get('/api/attendance');
    expect(mine.body.members).toHaveLength(1);
    expect(mine.body.canEdit).toBe(false);
    const lead = await as('manager');
    const team = await lead.get('/api/attendance');
    expect(team.body.members.length).toBeGreaterThan(1);

    // Only leads can set a day; the future can't be marked.
    expect((await emp.put(`/api/attendance/${USERS.employee}/${today()}`).send({ status: 'absent' })).status).toBe(403);
    expect((await lead.put(`/api/attendance/${USERS.employee}/2099-01-01`).send({ status: 'absent' })).status).toBe(400);
    const set = await lead.put(`/api/attendance/${USERS.employee}/${today()}`).send({ status: 'half_day', note: 'Doctor' });
    expect(set.status).toBe(200);
    expect(set.body.record).toMatchObject({ status: 'half_day', note: 'Doctor' });

    await owner.delete(`/api/attendance/${USERS.employee}/${today()}`);
  });
});

describe('payroll', () => {
  test('owner only; absent days are taken off pro rata, bonus added, then paid', async () => {
    expect((await (await as('manager')).get('/api/payroll/salaries')).status).toBe(403);
    expect((await (await as('employee')).get('/api/payroll')).status).toBe(403);

    const owner = await as('owner');
    // Last month: payroll is paid for months that are over (and locked).
    const now = currentMonth();
    const [y, mo] = now.split('-').map(Number);
    const month = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
    // Pro rata over the month's working days (weekly offs and holidays excluded).
    const days = (await owner.get('/api/attendance').query({ month })).body.workingDays;
    expect((await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ monthlySalary: 31000 })).status).toBe(200);
    await owner.put(`/api/attendance/${USERS.employee}/${month}-01`).send({ status: 'absent' });

    const gen = await owner.post('/api/payroll/generate').send({ month });
    expect(gen.status).toBe(200);
    const list = await owner.get('/api/payroll').query({ month });
    const row = list.body.items.find((r) => r.userId === USERS.employee);
    expect(row.absentDays).toBe(1);
    expect(row.deduction).toBeCloseTo(31000 / days, 2);

    const withBonus = await owner.patch(`/api/payroll/${row.id}`).send({ bonus: 500 });
    expect(withBonus.body.item.netAmount).toBeCloseTo(31000 - 31000 / days + 500, 2);
    // Paying needs the month locked.
    expect((await owner.post(`/api/payroll/${row.id}/pay`)).status).toBe(409);
    await owner.post('/api/leave/locks').send({ month });
    expect((await owner.post(`/api/payroll/${row.id}/pay`)).body.item.status).toBe('paid');
    expect((await owner.patch(`/api/payroll/${row.id}`).send({ bonus: 1 })).status).toBe(400);
    expect((await owner.post(`/api/payroll/${row.id}/unpay`)).body.item.status).toBe('pending');
    expect((await owner.delete(`/api/leave/locks/${month}`)).status).toBe(200);

    await owner.delete(`/api/attendance/${USERS.employee}/${month}-01`);
    await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ monthlySalary: null });
  });
});

describe('client billing', () => {
  test('subscriptions, payments and costs add up per client and in the overview', async () => {
    expect((await (await as('manager')).get('/api/billing/overview')).status).toBe(403);
    const owner = await as('owner');
    const client = (await owner.post('/api/clients').send({ name: `Billing Test ${Date.now()}` })).body.client;

    const sub = await owner.post(`/api/billing/clients/${client.id}/subscriptions`)
      .send({ planName: 'Quarterly retainer', amount: 90000, billingCycle: 'quarterly', startDate: '2026-01-31' });
    expect(sub.status).toBe(201);
    expect((await owner.post(`/api/billing/clients/${client.id}/subscriptions`).send({ planName: 'x', amount: -5 })).status).toBe(400);

    const paid = await owner.post(`/api/billing/subscriptions/${sub.body.subscription.id}/record-payment`).send({});
    expect(paid.status).toBe(201);
    expect(paid.body.payment.amount).toBe(90000);
    expect(paid.body.nextBillingDate).toBe('2026-04-30'); // three months on, at the month's end

    expect((await owner.post(`/api/billing/clients/${client.id}/costs`).send({ description: 'Stock music', amount: 2500, category: 'stock' })).status).toBe(201);

    const detail = await owner.get(`/api/billing/clients/${client.id}`);
    expect(detail.body.summary).toMatchObject({ mrr: 30000, receivedThisMonth: 90000, costsThisMonth: 2500, profitAllTime: 87500 });

    const overview = await owner.get('/api/billing/overview');
    const row = overview.body.clients.find((c) => c.id === client.id);
    expect(row).toMatchObject({ mrr: 30000, received: 90000, costs: 2500, profit: 87500 });

    await owner.delete(`/api/clients/${client.id}`);
  });
});
