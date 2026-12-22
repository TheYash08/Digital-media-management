// Pay and payroll. Owner only, except that everyone can see and download
// their own payslips.
//
// Two kinds of pay:
//   salaried   a monthly salary. Days marked Absent in attendance, and unpaid
//              leave, are taken off pro rata over the month's working days
//              (weekly offs and holidays aren't working days); a Half day
//              counts as half. Paid leave and holidays are paid.
//   freelance  paid per piece: every task of theirs finished in the month
//              earns the rate for its type, or the task's own rate if set.
// Every row can also have a bonus, advances (taken off) and reimbursements
// (added). Rows are paid once the month is locked.
//
//   net = salary − deduction + pieces + bonus + reimbursements − advances
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { query, withTransaction } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { AGENCY_TZ, CURRENCY, parseMonth, currentMonth, parseAmount, round2, clean } = require('../services/money');
const cal = require('../services/calendar');

router.use(authenticateToken);
const ownerOnly = requireRole(['owner']);

const TASK_TYPES = ['video_editing', 'graphic_design', 'motion_graphics'];
const newId = (p = 'pay') => `${p}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const toRow = (r) => r && ({
  id: r.id,
  userId: r.user_id,
  month: r.month_text,
  payType: r.pay_type || 'salaried',
  baseAmount: Number(r.base_amount),
  daysInMonth: r.days_in_month,
  workingDays: r.working_days ?? r.days_in_month,
  absentDays: Number(r.absent_days),
  deduction: Number(r.deduction),
  pieces: r.pieces || 0,
  pieceAmount: Number(r.piece_amount || 0),
  piecesDetail: r.pieces_detail || [],
  bonus: Number(r.bonus),
  advances: Number(r.advances || 0),
  reimbursements: Number(r.reimbursements || 0),
  netAmount: Number(r.net_amount),
  currency: r.currency,
  status: r.status,
  paidAt: r.paid_at,
  note: r.note
});
const SELECT = `SELECT *, to_char(month, 'YYYY-MM') AS month_text FROM payroll`;
const getRow = async (id, q = { query }) => toRow((await q.query(`${SELECT} WHERE id = $1`, [id])).rows[0]);

const netOf = (r) => round2(Math.max(0, r.baseAmount - r.deduction + r.pieceAmount + r.bonus + r.reimbursements - r.advances));

// Re-adds a row's advances and reimbursements and works out its net again.
const recompute = async (id, q = { query }) => {
  const { rows } = await q.query(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'advance'), 0) AS adv,
            COALESCE(SUM(amount) FILTER (WHERE kind = 'reimbursement'), 0) AS reimb
       FROM payroll_adjustments WHERE payroll_id = $1`, [id]
  );
  const row = await getRow(id, q);
  row.advances = Number(rows[0].adv);
  row.reimbursements = Number(rows[0].reimb);
  await q.query('UPDATE payroll SET advances = $2, reimbursements = $3, net_amount = $4 WHERE id = $1',
    [id, row.advances, row.reimbursements, netOf(row)]);
  return getRow(id, q);
};

const cleanRates = (rates) => {
  if (rates === undefined) return { value: undefined };
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return { error: 'Rates must be one amount per task type.' };
  const out = {};
  for (const [type, v] of Object.entries(rates)) {
    if (!TASK_TYPES.includes(type)) return { error: `Unknown task type: ${type}.` };
    if (v === '' || v === null) continue;
    const a = parseAmount(v, { label: 'Rate', allowZero: true });
    if (a.error) return { error: a.error };
    out[type] = a.value;
  }
  return { value: out };
};

// ---------- Settings for payslips ----------

router.get('/settings', ownerOnly, async (req, res) => {
  const v = (await query("SELECT value FROM agency_settings WHERE key = 'payslip'")).rows[0]?.value || {};
  return res.json({ success: true, agencyName: v.agencyName || '', agencyAddress: v.agencyAddress || '' });
});

router.put('/settings', ownerOnly, async (req, res) => {
  const value = { agencyName: clean(req.body?.agencyName, 120), agencyAddress: clean(req.body?.agencyAddress, 300) };
  await query(
    `INSERT INTO agency_settings (key, value, updated_by) VALUES ('payslip', $1::jsonb, $2)
     ON CONFLICT (workspace_id, key) DO UPDATE SET value = $1::jsonb, updated_by = $2, updated_at = NOW()`,
    [JSON.stringify(value), req.user.id]
  );
  return res.json({ success: true, message: 'Payslip details saved.', ...value });
});

// ---------- Pay per member ----------

// GET /api/payroll/salaries: every active member and how they're paid.
router.get('/salaries', ownerOnly, async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.title, u.role, u.avatar_url, s.monthly_amount, s.pay_type, s.rates, s.updated_at
       FROM users u LEFT JOIN salaries s ON s.user_id = u.id
      WHERE u.is_active
      ORDER BY CASE u.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, u.name`
  );
  return res.json({
    success: true,
    currency: CURRENCY,
    members: rows.map((r) => ({
      id: r.id, name: r.name, title: r.title, role: r.role, avatarUrl: r.avatar_url,
      payType: r.pay_type || null,
      monthlySalary: r.monthly_amount === null ? null : Number(r.monthly_amount),
      rates: r.rates || {},
      updatedAt: r.updated_at
    }))
  });
});

// PUT /api/payroll/salaries/:userId
//   { payType: 'salaried', monthlySalary }  or  { payType: 'freelance', rates: { video_editing: 1500, ... } }
//   { monthlySalary: null } with no payType removes the member from payroll.
router.put('/salaries/:userId', ownerOnly, async (req, res) => {
  const member = (await query('SELECT id FROM users WHERE id = $1 AND is_active', [req.params.userId])).rows[0];
  if (!member) return fail(res, 404, 'That team member was not found.');
  const body = req.body || {};
  const payType = body.payType || 'salaried';
  if (!['salaried', 'freelance'].includes(payType)) return fail(res, 400, 'Pay must be salaried or freelance.');

  if (payType === 'salaried' && (body.monthlySalary === null || body.monthlySalary === '')) {
    await query('DELETE FROM salaries WHERE user_id = $1', [member.id]);
    return res.json({ success: true, message: 'Removed from payroll.', monthlySalary: null });
  }
  let monthly = 0;
  if (payType === 'salaried') {
    const amount = parseAmount(body.monthlySalary, { label: 'Monthly salary', allowZero: true });
    if (amount.error) return fail(res, 400, amount.error);
    monthly = amount.value;
  }
  const rates = cleanRates(body.rates);
  if (rates.error) return fail(res, 400, rates.error);
  if (payType === 'freelance' && !Object.keys(rates.value || {}).length) {
    return fail(res, 400, 'Set a rate for at least one kind of task.');
  }
  await query(
    `INSERT INTO salaries (user_id, monthly_amount, currency, pay_type, rates, updated_by) VALUES ($1, $2, $3, $4, COALESCE($5::jsonb, '{}'::jsonb), $6)
     ON CONFLICT (user_id) DO UPDATE SET monthly_amount = $2, currency = $3, pay_type = $4,
       rates = COALESCE($5::jsonb, salaries.rates), updated_by = $6, updated_at = NOW()`,
    [member.id, monthly, CURRENCY, payType, rates.value ? JSON.stringify(rates.value) : (payType === 'freelance' ? '{}' : null), req.user.id]
  );
  return res.json({
    success: true,
    message: payType === 'freelance' ? 'Freelance rates saved.' : 'Salary saved.',
    payType, monthlySalary: payType === 'salaried' ? monthly : null, rates: rates.value
  });
});

// PUT /api/payroll/task-rate/:taskId  { rate }  (null: use the type's rate again)
router.put('/task-rate/:taskId', ownerOnly, async (req, res) => {
  const raw = req.body?.rate;
  let rate = null;
  if (raw !== null && raw !== '' && raw !== undefined) {
    const a = parseAmount(raw, { label: 'Rate', allowZero: true });
    if (a.error) return fail(res, 400, a.error);
    rate = a.value;
  }
  const { rowCount } = await query('UPDATE tasks SET payout_rate = $2 WHERE id = $1', [req.params.taskId, rate]);
  if (!rowCount) return fail(res, 404, 'Task not found.');
  return res.json({ success: true, message: rate === null ? 'This task uses the usual rate again.' : 'Rate saved for this task.', rate });
});

// ---------- Making a month's payroll ----------

// Absent days for each member in a month (half days count as half).
const absentDaysByUser = async (client, m) => {
  const { rows } = await client.query(
    `SELECT user_id, SUM(CASE WHEN status = 'absent' THEN 1 WHEN status = 'half_day' THEN 0.5
                              WHEN status = 'leave' AND leave_type = 'unpaid' THEN 1 ELSE 0 END)::numeric AS absent
       FROM attendance WHERE day >= $1 AND day < $2 GROUP BY user_id`,
    [m.first, m.next]
  );
  return new Map(rows.map((r) => [r.user_id, Number(r.absent)]));
};

// A freelancer's finished tasks in the month (in the agency's time zone) and what each earns.
const piecesFor = async (client, userId, rates, m) => {
  const { rows } = await client.query(
    `SELECT t.id, t.title, t.type, t.payout_rate, c.name AS client_name,
            to_char(COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $4, 'YYYY-MM-DD') AS done_on
       FROM tasks t LEFT JOIN clients c ON c.id = t.client_id
      WHERE t.assigned_to = $1 AND t.status = 'finished'
        AND (COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $4) >= $2::date
        AND (COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $4) < $3::date
      ORDER BY done_on, t.title`,
    [userId, m.first, m.next, AGENCY_TZ]
  );
  const detail = rows.map((t) => {
    const own = t.payout_rate !== null;
    const rate = own ? Number(t.payout_rate) : Number(rates?.[t.type] || 0);
    return { taskId: t.id, title: t.title, type: t.type, client: t.client_name, doneOn: t.done_on, rate, ownRate: own };
  });
  return { detail, amount: round2(detail.reduce((n, p) => n + p.rate, 0)) };
};

const deductionFor = (base, workingDays, absent) => round2(Math.min(base, (base / Math.max(workingDays, 1)) * absent));

// GET /api/payroll?month=YYYY-MM: the month's rows, with each member's name.
router.get('/', ownerOnly, async (req, res) => {
  const m = parseMonth(req.query.month || currentMonth());
  if (!m) return fail(res, 400, 'Month must look like 2026-12.');
  const { rows } = await query(
    `SELECT p.*, to_char(p.month, 'YYYY-MM') AS month_text, u.name, u.title, u.avatar_url
       FROM payroll p JOIN users u ON u.id = p.user_id WHERE p.month = $1 ORDER BY u.name`,
    [m.first]
  );
  const adj = await query(
    `SELECT a.* FROM payroll_adjustments a JOIN payroll p ON p.id = a.payroll_id WHERE p.month = $1 ORDER BY a.created_at`,
    [m.first]
  );
  const byRow = new Map();
  adj.rows.forEach((a) => {
    if (!byRow.has(a.payroll_id)) byRow.set(a.payroll_id, []);
    byRow.get(a.payroll_id).push({ id: a.id, kind: a.kind, description: a.description, amount: Number(a.amount) });
  });
  const items = rows.map((r) => ({ ...toRow(r), name: r.name, title: r.title, avatarUrl: r.avatar_url, adjustments: byRow.get(r.id) || [] }));
  const totals = items.reduce((t, r) => ({
    net: round2(t.net + r.netAmount),
    paid: round2(t.paid + (r.status === 'paid' ? r.netAmount : 0)),
    pending: round2(t.pending + (r.status === 'pending' ? r.netAmount : 0))
  }), { net: 0, paid: 0, pending: 0 });
  const locked = await cal.isLocked(m.first);
  return res.json({ success: true, month: m.month, currency: CURRENCY, locked, items, totals });
});

// POST /api/payroll/generate  { month }
// Makes (or refreshes) the pending rows for everyone on payroll. Paid rows,
// bonuses, advances, reimbursements and notes are kept.
router.post('/generate', ownerOnly, async (req, res) => {
  const m = parseMonth(req.body?.month || currentMonth());
  if (!m) return fail(res, 400, 'Month must look like 2026-12.');

  const result = await withTransaction(async (client) => {
    const { rows: people } = await client.query(
      `SELECT s.user_id, s.monthly_amount, s.pay_type, s.rates FROM salaries s JOIN users u ON u.id = s.user_id WHERE u.is_active`
    );
    const absent = await absentDaysByUser(client, m);
    const lastDay = `${m.month}-${String(m.days).padStart(2, '0')}`;
    const workingDays = (await cal.workingDaysBetween(m.first, lastDay, client)).length;
    let made = 0;
    let refreshed = 0;
    for (const p of people) {
      const freelance = p.pay_type === 'freelance';
      const base = freelance ? 0 : Number(p.monthly_amount);
      const days = freelance ? 0 : absent.get(p.user_id) || 0;
      const deduction = freelance ? 0 : deductionFor(base, workingDays, days);
      const pieces = freelance ? await piecesFor(client, p.user_id, p.rates, m) : { detail: [], amount: 0 };

      const { rows: existing } = await client.query(
        'SELECT id, status FROM payroll WHERE user_id = $1 AND month = $2 FOR UPDATE', [p.user_id, m.first]
      );
      const row = existing[0];
      if (row?.status === 'paid') continue;
      const values = [base, m.days, days, deduction, workingDays, freelance ? 'freelance' : 'salaried',
        pieces.detail.length, pieces.amount, JSON.stringify(pieces.detail)];
      let id = row?.id;
      if (row) {
        await client.query(
          `UPDATE payroll SET base_amount = $2, days_in_month = $3, absent_days = $4, deduction = $5, working_days = $6,
                  pay_type = $7, pieces = $8, piece_amount = $9, pieces_detail = $10::jsonb
           WHERE id = $1`, [row.id, ...values]
        );
        refreshed += 1;
      } else {
        id = newId();
        await client.query(
          `INSERT INTO payroll (id, user_id, month, currency, net_amount, bonus, base_amount, days_in_month, absent_days,
                                deduction, working_days, pay_type, pieces, piece_amount, pieces_detail)
           VALUES ($1, $2, $3, $4, 0, 0, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
          [id, p.user_id, m.first, CURRENCY, ...values]
        );
        made += 1;
      }
      await recompute(id, client);
    }
    return { made, refreshed, people: people.length, workingDays, locked: await cal.isLocked(m.first, client) };
  });

  if (!result.people) return fail(res, 400, 'Set at least one salary or freelance rate first.');
  return res.json({
    success: true,
    message: `Payroll for ${m.month} is ready: ${result.made} new, ${result.refreshed} updated.`
      + (result.locked ? '' : ' The month isn\'t locked yet, so attendance can still change; lock it before paying.'),
    warning: result.locked ? null : 'This month is not locked. Lock it on the Attendance page before marking anyone paid.',
    ...result
  });
});

const editable = async (res, id) => {
  const row = await getRow(id);
  if (!row) { fail(res, 404, 'Payroll row not found.'); return null; }
  if (row.status === 'paid') { fail(res, 400, 'This one is already paid. Mark it unpaid to change it.'); return null; }
  return row;
};

// PATCH /api/payroll/:id  { bonus?, deduction?, note? }  (pending rows only)
router.patch('/:id', ownerOnly, async (req, res) => {
  const row = await editable(res, req.params.id);
  if (!row) return undefined;
  const body = req.body || {};
  if (body.bonus !== undefined) {
    const b = parseAmount(body.bonus, { label: 'Bonus', allowZero: true });
    if (b.error) return fail(res, 400, b.error);
    row.bonus = b.value;
  }
  if (body.deduction !== undefined) {
    const d = parseAmount(body.deduction, { label: 'Deduction', allowZero: true });
    if (d.error) return fail(res, 400, d.error);
    row.deduction = d.value;
  }
  const note = body.note !== undefined ? clean(body.note, 300) : row.note;
  await query('UPDATE payroll SET bonus = $2, deduction = $3, note = $4 WHERE id = $1', [row.id, row.bonus, row.deduction, note]);
  return res.json({ success: true, message: 'Saved.', item: await recompute(row.id) });
});

// POST /api/payroll/:id/adjustments  { kind: 'advance' | 'reimbursement', description, amount }
router.post('/:id/adjustments', ownerOnly, async (req, res) => {
  const row = await editable(res, req.params.id);
  if (!row) return undefined;
  const { kind } = req.body || {};
  if (!['advance', 'reimbursement'].includes(kind)) return fail(res, 400, 'Choose an advance or a reimbursement.');
  const description = clean(req.body?.description, 200);
  if (!description) return fail(res, 400, kind === 'advance' ? 'Say what the advance was for.' : 'Say what is being paid back, like "Travel to shoot".');
  const amount = parseAmount(req.body?.amount);
  if (amount.error) return fail(res, 400, amount.error);
  await query(
    'INSERT INTO payroll_adjustments (id, payroll_id, kind, description, amount, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
    [newId('adj'), row.id, kind, description, amount.value, req.user.id]
  );
  return res.status(201).json({ success: true, message: kind === 'advance' ? 'Advance added (taken off pay).' : 'Reimbursement added.', item: await recompute(row.id) });
});

router.delete('/adjustments/:adjId', ownerOnly, async (req, res) => {
  const a = (await query('SELECT payroll_id FROM payroll_adjustments WHERE id = $1', [req.params.adjId])).rows[0];
  if (!a) return fail(res, 404, 'Line not found.');
  const row = await editable(res, a.payroll_id);
  if (!row) return undefined;
  await query('DELETE FROM payroll_adjustments WHERE id = $1', [req.params.adjId]);
  return res.json({ success: true, message: 'Line removed.', item: await recompute(row.id) });
});

// POST /api/payroll/:id/pay   and   /:id/unpay
router.post('/:id/:action(pay|unpay)', ownerOnly, async (req, res) => {
  const paid = req.params.action === 'pay';
  const row = await getRow(req.params.id);
  if (!row) return fail(res, 404, 'Payroll row not found.');
  if (paid && !(await cal.isLocked(`${row.month}-01`))) {
    return fail(res, 409, `Lock ${row.month} on the Attendance page before paying, so the numbers can't change afterwards.`);
  }
  await query(`UPDATE payroll SET status = $2, paid_at = ${paid ? 'NOW()' : 'NULL'} WHERE id = $1`, [row.id, paid ? 'paid' : 'pending']);
  return res.json({ success: true, message: paid ? 'Marked paid.' : 'Marked unpaid.', item: await getRow(row.id) });
});

// ---------- Payslips ----------

// GET /api/payroll/mine : your own paid payslips, newest first.
router.get('/mine', async (req, res) => {
  const { rows } = await query(
    `${SELECT} WHERE user_id = $1 AND status = 'paid' ORDER BY month DESC LIMIT 36`, [req.user.id]
  );
  return res.json({ success: true, currency: CURRENCY, payslips: rows.map(toRow) });
});

// GET /api/payroll/:id/payslip : everything a payslip shows. The owner can open
// any row; others only their own, once it's paid.
router.get('/:id/payslip', async (req, res) => {
  const row = await getRow(req.params.id);
  const isOwner = req.user.role === 'owner';
  if (!row || (!isOwner && (row.userId !== req.user.id || row.status !== 'paid'))) {
    return fail(res, 404, 'Payslip not found.');
  }
  const [member, adjustments, settings, owner] = await Promise.all([
    query('SELECT name, email, title, department FROM users WHERE id = $1', [row.userId]),
    query('SELECT kind, description, amount FROM payroll_adjustments WHERE payroll_id = $1 ORDER BY created_at', [row.id]),
    query("SELECT value FROM agency_settings WHERE key = 'payslip'"),
    query("SELECT name FROM users WHERE role = 'owner' AND is_active ORDER BY created_at LIMIT 1")
  ]);
  const s = settings.rows[0]?.value || {};
  return res.json({
    success: true,
    payslip: {
      ...row,
      member: member.rows[0] || {},
      adjustments: adjustments.rows.map((a) => ({ kind: a.kind, description: a.description, amount: Number(a.amount) })),
      agencyName: s.agencyName || (owner.rows[0] ? `${owner.rows[0].name}'s studio` : 'Your agency'),
      agencyAddress: s.agencyAddress || ''
    }
  });
});

module.exports = router;
