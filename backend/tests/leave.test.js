const { app, request, USERS, as } = require('./helpers');
const { pool } = require('../src/db/pool');

// Dates in early 2026: in the past, so nothing here clashes with "today".
// First Monday of a month, plus n days.
const monday = (month, plus = 0) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCDate(d.getUTCDate() + plus);
  return d.toISOString().slice(0, 10);
};

const clean = async () => {
  await pool.query("DELETE FROM attendance WHERE day >= '2026-01-01' AND day < '2026-07-01'");
  await pool.query("DELETE FROM leave_requests WHERE start_date >= '2026-01-01' AND start_date < '2026-07-01'");
  await pool.query("DELETE FROM holidays WHERE day >= '2026-01-01' AND day < '2026-07-01'");
  await pool.query("DELETE FROM month_locks WHERE month >= '2026-01-01' AND month < '2026-07-01'");
  await pool.query("DELETE FROM payroll WHERE month >= '2026-01-01' AND month < '2026-07-01'");
  await pool.query("UPDATE leave_allowances SET days_per_year = CASE leave_type WHEN 'paid' THEN 15 ELSE 12 END");
  await pool.query("UPDATE agency_settings SET value = '[0]' WHERE key = 'weekly_offs'");
};
beforeAll(clean);

describe('leave settings', () => {
  test('everyone reads them; only the owner changes them, with checks', async () => {
    expect((await request(app).get('/api/leave/settings')).status).toBe(401);
    const emp = await as('employee');
    const got = await emp.get('/api/leave/settings');
    expect(got.status).toBe(200);
    expect(got.body.weeklyOffs).toEqual([0]);

    expect((await (await as('manager')).put('/api/leave/settings').send({ weeklyOffs: [0, 6] })).status).toBe(403);
    const owner = await as('owner');
    expect((await owner.put('/api/leave/settings').send({ weeklyOffs: [7] })).status).toBe(400);
    expect((await owner.put('/api/leave/settings').send({ weeklyOffs: [0, 0] })).status).toBe(400);
    expect((await owner.put('/api/leave/settings').send({ allowances: { casual: -1 } })).status).toBe(400);
    expect((await owner.put('/api/leave/settings').send({ allowances: { holiday: 3 } })).status).toBe(400);
    const ok = await owner.put('/api/leave/settings').send({ allowances: { casual: 2 } });
    expect(ok.status).toBe(200);
    expect(ok.body.allowances.casual).toBe(2);
  });
});

describe('leave requests', () => {
  test('ask, balance check, overlap, approve writes attendance, cancel clears it', async () => {
    const owner = await as('owner');
    await owner.put('/api/leave/settings').send({ allowances: { casual: 2 } });
    const emp = await as('employee');
    const lead = await as('manager');

    // 3 working days but only 2 allowed.
    const tooMany = await emp.post('/api/leave/requests').send({ leaveType: 'casual', startDate: monday('2026-02'), endDate: monday('2026-02', 2) });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.message).toMatch(/2 casual leave days left/);

    // Validation.
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'vacation', startDate: monday('2026-02') })).status).toBe(400);
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'casual', startDate: monday('2026-02', 2), endDate: monday('2026-02') })).status).toBe(400);
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'casual', startDate: '2026-02-30' })).status).toBe(400);
    // Only a Sunday (the weekly off): no working days to take.
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'casual', startDate: monday('2026-02', 6) })).status).toBe(400);

    // Fri to Mon: Sunday is skipped, Saturday counts (only Sunday is off).
    const ask = await emp.post('/api/leave/requests').send({ leaveType: 'sick', startDate: monday('2026-02', 4), endDate: monday('2026-02', 7), reason: 'Flu' });
    expect(ask.status).toBe(201);
    expect(ask.body.request).toMatchObject({ days: 3, status: 'pending' }); // Fri, Sat, Mon (only Sunday is off)
    await emp.post(`/api/leave/requests/${ask.body.request.id}/cancel`);

    const two = await emp.post('/api/leave/requests').send({ leaveType: 'casual', startDate: monday('2026-02'), endDate: monday('2026-02', 1) });
    expect(two.status).toBe(201);
    expect(two.body.request.days).toBe(2);
    // Pending days count against the balance and overlaps are refused.
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'casual', startDate: monday('2026-02', 9) })).status).toBe(400);
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'sick', startDate: monday('2026-02', 1) })).status).toBe(409);

    // A member can't approve; a Project Leader can.
    expect((await emp.post(`/api/leave/requests/${two.body.request.id}/approve`)).status).toBe(403);
    const ok = await lead.post(`/api/leave/requests/${two.body.request.id}/approve`).send({ note: 'Enjoy' });
    expect(ok.status).toBe(200);
    expect(ok.body.request.status).toBe('approved');
    expect((await lead.post(`/api/leave/requests/${two.body.request.id}/approve`)).status).toBe(409);

    const month = await lead.get('/api/attendance').query({ month: '2026-02' });
    const days = month.body.records.filter((r) => r.userId === USERS.employee && r.status === 'leave');
    expect(days.map((d) => d.day)).toEqual([monday('2026-02'), monday('2026-02', 1)]);
    expect(days[0].leaveType).toBe('casual');

    const bal = await emp.get('/api/leave/balances').query({ year: 2026 });
    expect(bal.body.members[0].balance.casual).toEqual({ allowance: 2, used: 2, left: 0 });

    // The member sees only their own requests; leads see everyone's.
    expect((await emp.get('/api/leave/requests')).body.requests.every((r) => r.userId === USERS.employee)).toBe(true);

    // Members can't cancel approved leave; a lead can, and the days are cleared.
    expect((await emp.post(`/api/leave/requests/${two.body.request.id}/cancel`)).status).toBe(403);
    expect((await lead.post(`/api/leave/requests/${two.body.request.id}/cancel`)).status).toBe(200);
    const after = await lead.get('/api/attendance').query({ month: '2026-02' });
    expect(after.body.records.filter((r) => r.userId === USERS.employee && r.status === 'leave')).toHaveLength(0);
  });

  test("a Project Leader can't approve their own leave; the owner can", async () => {
    const lead = await as('manager');
    const ask = await lead.post('/api/leave/requests').send({ leaveType: 'sick', startDate: monday('2026-03') });
    expect(ask.status).toBe(201);
    expect((await lead.post(`/api/leave/requests/${ask.body.request.id}/approve`)).status).toBe(403);
    expect((await (await as('owner')).post(`/api/leave/requests/${ask.body.request.id}/approve`)).status).toBe(200);
  });

  test("leave can't be approved over a day the person checked in", async () => {
    const owner = await as('owner');
    const day = monday('2026-03', 2);
    await pool.query(
      `INSERT INTO attendance (id, user_id, day, status, check_in, workspace_id) VALUES ('att_test_worked', $1, $2, 'present', NOW(), 'ws_main')`,
      [USERS.employee, day]
    );
    const ask = await (await as('employee')).post('/api/leave/requests').send({ leaveType: 'sick', startDate: day });
    expect((await owner.post(`/api/leave/requests/${ask.body.request.id}/approve`)).status).toBe(409);
    expect((await owner.post(`/api/leave/requests/${ask.body.request.id}/reject`).send({ note: 'You were in' })).body.request.status).toBe('rejected');
  });
});

describe('holidays', () => {
  test('leads add them, members only read; holiday days are not leave days', async () => {
    const lead = await as('manager');
    const emp = await as('employee');
    const day = monday('2026-04');
    expect((await emp.post('/api/leave/holidays').send({ day, name: 'X' })).status).toBe(403);
    expect((await lead.post('/api/leave/holidays').send({ day, name: '' })).status).toBe(400);
    const add = await lead.post('/api/leave/holidays').send({ day, name: 'Spring festival' });
    expect(add.status).toBe(201);
    expect((await lead.post('/api/leave/holidays').send({ day, name: 'Again' })).status).toBe(409);

    const month = await emp.get('/api/attendance').query({ month: '2026-04' });
    expect(month.body.holidays[day]).toBe('Spring festival');

    // Mon (holiday) + Tue = 1 working day of leave.
    const ask = await emp.post('/api/leave/requests').send({ leaveType: 'paid', startDate: day, endDate: monday('2026-04', 1) });
    expect(ask.body.request.days).toBe(1);
    // Only the holiday itself: nothing to take.
    await emp.post(`/api/leave/requests/${ask.body.request.id}/cancel`);
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'paid', startDate: day })).status).toBe(400);

    expect((await lead.delete(`/api/leave/holidays/${add.body.holiday.id}`)).status).toBe(200);
  });

  test('weekly offs change the working days', async () => {
    const owner = await as('owner');
    await owner.put('/api/leave/settings').send({ weeklyOffs: [0, 6] });
    const a = await owner.get('/api/attendance').query({ month: '2026-04' });
    await owner.put('/api/leave/settings').send({ weeklyOffs: [0] });
    const b = await owner.get('/api/attendance').query({ month: '2026-04' });
    // April 2026 has 30 days: 26 working with Sundays off, 22 with weekends off.
    expect(b.body.workingDays).toBe(26);
    expect(a.body.workingDays).toBe(22);
  });
});

describe('month lock', () => {
  test('pending leave blocks the lock; a locked month is frozen; paid rows block unlocking', async () => {
    const owner = await as('owner');
    const lead = await as('manager');
    const emp = await as('employee');

    expect((await lead.post('/api/leave/locks').send({ month: '2026-05' })).status).toBe(403);
    expect((await owner.post('/api/leave/locks').send({ month: '2099-01' })).status).toBe(400);
    // The current month can't be locked until it's over.
    const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
    expect((await owner.post('/api/leave/locks').send({ month: now })).status).toBe(400);

    const waiting = await emp.post('/api/leave/requests').send({ leaveType: 'unpaid', startDate: monday('2026-05') });
    const blocked = await owner.post('/api/leave/locks').send({ month: '2026-05' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.pending).toBe(1);
    await owner.post(`/api/leave/requests/${waiting.body.request.id}/approve`);

    // Unpaid leave counts as absent in payroll, over working days.
    await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ monthlySalary: 26000 });
    const gen = await owner.post('/api/payroll/generate').send({ month: '2026-05' });
    expect(gen.body.warning).toMatch(/not locked/);
    const row = (await owner.get('/api/payroll').query({ month: '2026-05' })).body.items.find((r) => r.userId === USERS.employee);
    const working = (await owner.get('/api/attendance').query({ month: '2026-05' })).body.workingDays;
    expect(row.absentDays).toBe(1);
    expect(row.workingDays).toBe(working);
    expect(row.deduction).toBeCloseTo(26000 / working, 2);
    // Can't pay an unlocked month.
    expect((await owner.post(`/api/payroll/${row.id}/pay`)).status).toBe(409);

    expect((await owner.post('/api/leave/locks').send({ month: '2026-05' })).status).toBe(201);
    expect((await owner.post('/api/leave/locks').send({ month: '2026-05' })).status).toBe(409);
    expect((await owner.get('/api/attendance').query({ month: '2026-05' })).body.locked).toBe(true);

    // Frozen: attendance, leave and holidays.
    expect((await lead.put(`/api/attendance/${USERS.employee}/${monday('2026-05', 1)}`).send({ status: 'absent' })).status).toBe(409);
    expect((await lead.delete(`/api/attendance/${USERS.employee}/${monday('2026-05')}`)).status).toBe(409);
    expect((await emp.post('/api/leave/requests').send({ leaveType: 'sick', startDate: monday('2026-05', 2) })).status).toBe(409);
    expect((await lead.post(`/api/leave/requests/${waiting.body.request.id}/cancel`)).status).toBe(409);
    expect((await lead.post('/api/leave/holidays').send({ day: monday('2026-05', 3), name: 'Late' })).status).toBe(409);

    expect((await owner.post(`/api/payroll/${row.id}/pay`)).status).toBe(200);
    expect((await owner.delete('/api/leave/locks/2026-05')).status).toBe(409);
    await owner.post(`/api/payroll/${row.id}/unpay`);
    expect((await owner.delete('/api/leave/locks/2026-05')).status).toBe(200);

    await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ monthlySalary: null });
  });
});

test('clean up', clean);
