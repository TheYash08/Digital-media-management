const { app, request, USERS, as, tomorrow } = require('./helpers');
const { pool } = require('../src/db/pool');
const { currentMonth } = require('../src/services/money');

const [y, mo] = currentMonth().split('-').map(Number);
const LAST = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
const FREELANCER = USERS.otherEmployee;
const made = [];

const clean = async () => {
  await pool.query('DELETE FROM payroll WHERE month = $1', [`${LAST}-01`]);
  await pool.query('DELETE FROM month_locks WHERE month = $1', [`${LAST}-01`]);
  await pool.query('DELETE FROM salaries WHERE user_id = ANY($1)', [[FREELANCER, USERS.employee]]);
  if (made.length) await pool.query('DELETE FROM tasks WHERE id = ANY($1)', [made]);
};
beforeAll(clean);

// A finished task for the freelancer, finished in the middle of last month.
const finishedTask = async (owner, title, type) => {
  const res = await owner.post('/api/tasks').send({ title, type, assignedTo: FREELANCER, deadline: tomorrow(), urgency: 'medium' });
  made.push(res.body.task.id);
  await pool.query(
    "UPDATE tasks SET status = 'finished', finished_at = $2::date + TIME '12:00', approved_at = $2::date + TIME '12:00' WHERE id = $1",
    [res.body.task.id, `${LAST}-15`]
  );
  return res.body.task;
};

describe('freelance pay per piece', () => {
  test('rates are owner only and checked', async () => {
    expect((await (await as('manager')).put(`/api/payroll/salaries/${FREELANCER}`).send({ payType: 'freelance', rates: { video_editing: 1 } })).status).toBe(403);
    const owner = await as('owner');
    expect((await owner.put(`/api/payroll/salaries/${FREELANCER}`).send({ payType: 'freelance', rates: {} })).status).toBe(400);
    expect((await owner.put(`/api/payroll/salaries/${FREELANCER}`).send({ payType: 'freelance', rates: { podcasts: 5 } })).status).toBe(400);
    expect((await owner.put(`/api/payroll/salaries/${FREELANCER}`).send({ payType: 'freelance', rates: { video_editing: -5 } })).status).toBe(400);
    expect((await owner.put(`/api/payroll/salaries/${FREELANCER}`).send({ payType: 'hourly' })).status).toBe(400);
  });

  test('finished tasks earn their rate; a task rate overrides; advances and reimbursements are lines', async () => {
    const owner = await as('owner');
    const ok = await owner.put(`/api/payroll/salaries/${FREELANCER}`).send({ payType: 'freelance', rates: { video_editing: 1500, graphic_design: 800 } });
    expect(ok.status).toBe(200);
    await owner.put(`/api/payroll/salaries/${USERS.employee}`).send({ payType: 'salaried', monthlySalary: 30000 });

    const reel = await finishedTask(owner, 'QA payout reel', 'video_editing');
    const thumb = await finishedTask(owner, 'QA payout thumbnail', 'graphic_design');
    // A task still in progress doesn't count.
    const open = await owner.post('/api/tasks').send({ title: 'QA payout open', type: 'video_editing', assignedTo: FREELANCER, deadline: tomorrow() });
    made.push(open.body.task.id);

    expect((await (await as('manager')).put(`/api/payroll/task-rate/${thumb.id}`).send({ rate: 2000 })).status).toBe(403);
    expect((await owner.put(`/api/payroll/task-rate/${thumb.id}`).send({ rate: 2000 })).status).toBe(200);

    expect((await owner.post('/api/payroll/generate').send({ month: LAST })).status).toBe(200);
    const list = (await owner.get('/api/payroll').query({ month: LAST })).body.items;
    const row = list.find((r) => r.userId === FREELANCER);
    expect(row).toMatchObject({ payType: 'freelance', pieces: 2, pieceAmount: 3500, baseAmount: 0, deduction: 0, netAmount: 3500 });
    expect(row.piecesDetail.map((p) => [p.title, p.rate, p.ownRate])).toEqual(
      expect.arrayContaining([['QA payout reel', 1500, false], ['QA payout thumbnail', 2000, true]])
    );
    // Salaried and freelance rows sit side by side.
    expect(list.find((r) => r.userId === USERS.employee).payType).toBe('salaried');

    expect((await owner.post(`/api/payroll/${row.id}/adjustments`).send({ kind: 'loan', description: 'x', amount: 5 })).status).toBe(400);
    expect((await owner.post(`/api/payroll/${row.id}/adjustments`).send({ kind: 'advance', description: '', amount: 5 })).status).toBe(400);
    const adv = await owner.post(`/api/payroll/${row.id}/adjustments`).send({ kind: 'advance', description: 'Advance on 5th', amount: 1000 });
    expect(adv.status).toBe(201);
    const reimb = await owner.post(`/api/payroll/${row.id}/adjustments`).send({ kind: 'reimbursement', description: 'Cab to shoot', amount: 600 });
    expect(reimb.body.item).toMatchObject({ advances: 1000, reimbursements: 600, netAmount: 3100 });
    const bonus = await owner.patch(`/api/payroll/${row.id}`).send({ bonus: 400 });
    expect(bonus.body.item.netAmount).toBe(3500);

    // Generating again keeps the lines and bonus.
    await owner.post('/api/payroll/generate').send({ month: LAST });
    const again = (await owner.get('/api/payroll').query({ month: LAST })).body.items.find((r) => r.userId === FREELANCER);
    expect(again).toMatchObject({ netAmount: 3500, bonus: 400 });
    expect(again.adjustments).toHaveLength(2);

    // Removing a line works it out again.
    const advId = again.adjustments.find((a) => a.kind === 'advance').id;
    expect((await owner.delete(`/api/payroll/adjustments/${advId}`)).body.item.netAmount).toBe(4500);
    await owner.post(`/api/payroll/${row.id}/adjustments`).send({ kind: 'advance', description: 'Advance on 5th', amount: 1000 });
  });
});

describe('payslips', () => {
  test('members see only their own paid payslips; the owner sees any', async () => {
    const owner = await as('owner');
    const row = (await owner.get('/api/payroll').query({ month: LAST })).body.items.find((r) => r.userId === FREELANCER);
    const other = await as('otherEmployee'); // the freelancer
    const emp = await as('employee');

    // Not paid yet: hidden from the member.
    expect((await other.get(`/api/payroll/${row.id}/payslip`)).status).toBe(404);
    expect((await owner.get(`/api/payroll/${row.id}/payslip`)).status).toBe(200);

    await owner.post('/api/leave/locks').send({ month: LAST });
    expect((await owner.post(`/api/payroll/${row.id}/pay`)).status).toBe(200);
    // Paid rows can't change.
    expect((await owner.post(`/api/payroll/${row.id}/adjustments`).send({ kind: 'advance', description: 'x', amount: 1 })).status).toBe(400);

    const slip = await other.get(`/api/payroll/${row.id}/payslip`);
    expect(slip.status).toBe(200);
    expect(slip.body.payslip).toMatchObject({ payType: 'freelance', pieces: 2, netAmount: 3500, status: 'paid' });
    expect(slip.body.payslip.adjustments).toHaveLength(2);
    expect(slip.body.payslip.agencyName).toBeTruthy();

    expect((await emp.get(`/api/payroll/${row.id}/payslip`)).status).toBe(404);
    expect((await request(app).get(`/api/payroll/${row.id}/payslip`)).status).toBe(401);
    expect((await other.get('/api/payroll/mine')).body.payslips.map((p) => p.id)).toContain(row.id);
    expect((await emp.get('/api/payroll/mine')).body.payslips.map((p) => p.id)).not.toContain(row.id);
    // The rest of payroll stays owner only.
    expect((await other.get('/api/payroll')).status).toBe(403);

    // Payslip details.
    expect((await (await as('manager')).put('/api/payroll/settings').send({ agencyName: 'x' })).status).toBe(403);
    expect((await owner.put('/api/payroll/settings').send({ agencyName: 'Express-ion Studio', agencyAddress: 'Ahmedabad' })).body.agencyName).toBe('Express-ion Studio');
    expect((await other.get(`/api/payroll/${row.id}/payslip`)).body.payslip.agencyName).toBe('Express-ion Studio');
    await owner.put('/api/payroll/settings').send({ agencyName: '', agencyAddress: '' });

    await owner.post(`/api/payroll/${row.id}/unpay`);
  });
});

test('clean up', clean);
