// Salaries and monthly payroll. Owner only: pay is private.
//
// A month's payroll starts from each member's monthly salary. Days marked
// Absent in attendance are taken off pro rata (a Half day counts as half);
// Leave and Holiday are paid. The owner can add a bonus or change the
// deduction before marking a row paid.
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { query, withTransaction } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { CURRENCY, parseMonth, currentMonth, parseAmount, round2, clean } = require('../services/money');

router.use(authenticateToken, requireRole(['owner']));

const newId = () => `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

const toRow = (r) => r && ({
  id: r.id,
  userId: r.user_id,
  month: r.month_text,
  baseAmount: Number(r.base_amount),
  daysInMonth: r.days_in_month,
  absentDays: Number(r.absent_days),
  deduction: Number(r.deduction),
  bonus: Number(r.bonus),
  netAmount: Number(r.net_amount),
  currency: r.currency,
  status: r.status,
  paidAt: r.paid_at,
  note: r.note
});
const SELECT = `SELECT *, to_char(month, 'YYYY-MM') AS month_text FROM payroll`;

// GET /api/payroll/salaries: every active member and their monthly pay.
router.get('/salaries', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.title, u.role, u.avatar_url, s.monthly_amount, s.updated_at
       FROM users u LEFT JOIN salaries s ON s.user_id = u.id
      WHERE u.is_active
      ORDER BY CASE u.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, u.name`
  );
  return res.json({
    success: true,
    currency: CURRENCY,
    members: rows.map((r) => ({
      id: r.id, name: r.name, title: r.title, role: r.role, avatarUrl: r.avatar_url,
      monthlySalary: r.monthly_amount === null ? null : Number(r.monthly_amount), updatedAt: r.updated_at
    }))
  });
});

// PUT /api/payroll/salaries/:userId  { monthlySalary }  (empty or null removes it)
router.put('/salaries/:userId', async (req, res) => {
  const member = (await query('SELECT id FROM users WHERE id = $1 AND is_active', [req.params.userId])).rows[0];
  if (!member) return res.status(404).json({ success: false, message: 'That team member was not found.' });
  const raw = req.body?.monthlySalary;
  if (raw === null || raw === '') {
    await query('DELETE FROM salaries WHERE user_id = $1', [member.id]);
    return res.json({ success: true, message: 'Salary removed.', monthlySalary: null });
  }
  const amount = parseAmount(raw, { label: 'Monthly salary', allowZero: true });
  if (amount.error) return res.status(400).json({ success: false, message: amount.error });
  await query(
    `INSERT INTO salaries (user_id, monthly_amount, currency, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE SET monthly_amount = $2, currency = $3, updated_by = $4, updated_at = NOW()`,
    [member.id, amount.value, CURRENCY, req.user.id]
  );
  return res.json({ success: true, message: 'Salary saved.', monthlySalary: amount.value });
});

// Absent days for each member in a month (half days count as half).
const absentDaysByUser = async (client, m) => {
  const { rows } = await client.query(
    `SELECT user_id, SUM(CASE status WHEN 'absent' THEN 1 WHEN 'half_day' THEN 0.5 ELSE 0 END)::numeric AS absent
       FROM attendance WHERE day >= $1 AND day < $2 GROUP BY user_id`,
    [m.first, m.next]
  );
  return new Map(rows.map((r) => [r.user_id, Number(r.absent)]));
};

const compute = (base, days, absent, bonus, deductionOverride = null) => {
  const deduction = deductionOverride !== null ? deductionOverride : round2((base / days) * absent);
  return { deduction, net: round2(Math.max(0, base - deduction + bonus)) };
};

// GET /api/payroll?month=YYYY-MM: the month's rows, with each member's name.
router.get('/', async (req, res) => {
  const m = parseMonth(req.query.month || currentMonth());
  if (!m) return res.status(400).json({ success: false, message: 'Month must look like 2026-12.' });
  const { rows } = await query(
    `SELECT p.*, to_char(p.month, 'YYYY-MM') AS month_text, u.name, u.title, u.avatar_url
       FROM payroll p JOIN users u ON u.id = p.user_id WHERE p.month = $1 ORDER BY u.name`,
    [m.first]
  );
  const items = rows.map((r) => ({ ...toRow(r), name: r.name, title: r.title, avatarUrl: r.avatar_url }));
  const totals = items.reduce((t, r) => ({
    net: round2(t.net + r.netAmount),
    paid: round2(t.paid + (r.status === 'paid' ? r.netAmount : 0)),
    pending: round2(t.pending + (r.status === 'pending' ? r.netAmount : 0))
  }), { net: 0, paid: 0, pending: 0 });
  return res.json({ success: true, month: m.month, currency: CURRENCY, items, totals });
});

// POST /api/payroll/generate  { month }
// Makes (or refreshes) the pending rows for everyone with a salary. Paid rows,
// bonuses and notes are kept.
router.post('/generate', async (req, res) => {
  const m = parseMonth(req.body?.month || currentMonth());
  if (!m) return res.status(400).json({ success: false, message: 'Month must look like 2026-12.' });

  const result = await withTransaction(async (client) => {
    const { rows: people } = await client.query(
      `SELECT s.user_id, s.monthly_amount FROM salaries s JOIN users u ON u.id = s.user_id WHERE u.is_active`
    );
    const absent = await absentDaysByUser(client, m);
    let made = 0;
    let refreshed = 0;
    for (const p of people) {
      const base = Number(p.monthly_amount);
      const days = absent.get(p.user_id) || 0;
      const { rows: existing } = await client.query(
        'SELECT * FROM payroll WHERE user_id = $1 AND month = $2 FOR UPDATE', [p.user_id, m.first]
      );
      const row = existing[0];
      if (row?.status === 'paid') continue;
      const bonus = row ? Number(row.bonus) : 0;
      const { deduction, net } = compute(base, m.days, days, bonus);
      if (row) {
        await client.query(
          `UPDATE payroll SET base_amount = $2, days_in_month = $3, absent_days = $4, deduction = $5, net_amount = $6
           WHERE id = $1`,
          [row.id, base, m.days, days, deduction, net]
        );
        refreshed += 1;
      } else {
        await client.query(
          `INSERT INTO payroll (id, user_id, month, base_amount, days_in_month, absent_days, deduction, bonus, net_amount, currency)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9)`,
          [newId(), p.user_id, m.first, base, m.days, days, deduction, net, CURRENCY]
        );
        made += 1;
      }
    }
    return { made, refreshed, people: people.length };
  });

  if (!result.people) {
    return res.status(400).json({ success: false, message: 'Set at least one salary first.' });
  }
  return res.json({
    success: true,
    message: `Payroll for ${m.month} is ready: ${result.made} new, ${result.refreshed} updated from attendance.`,
    ...result
  });
});

// PATCH /api/payroll/:id  { bonus?, deduction?, note? }  (pending rows only)
router.patch('/:id', async (req, res) => {
  const { rows } = await query(`${SELECT} WHERE id = $1`, [req.params.id]);
  const row = toRow(rows[0]);
  if (!row) return res.status(404).json({ success: false, message: 'Payroll row not found.' });
  if (row.status === 'paid') return res.status(400).json({ success: false, message: 'This one is already paid. Mark it unpaid to change it.' });

  const body = req.body || {};
  let bonus = row.bonus;
  let deduction = row.deduction;
  if (body.bonus !== undefined) {
    const b = parseAmount(body.bonus, { label: 'Bonus', allowZero: true });
    if (b.error) return res.status(400).json({ success: false, message: b.error });
    bonus = b.value;
  }
  if (body.deduction !== undefined) {
    const d = parseAmount(body.deduction, { label: 'Deduction', allowZero: true });
    if (d.error) return res.status(400).json({ success: false, message: d.error });
    deduction = d.value;
  }
  const { net } = compute(row.baseAmount, row.daysInMonth, row.absentDays, bonus, deduction);
  const note = body.note !== undefined ? clean(body.note, 300) : row.note;
  const { rows: updated } = await query(
    `UPDATE payroll SET bonus = $2, deduction = $3, net_amount = $4, note = $5 WHERE id = $1
     RETURNING *, to_char(month, 'YYYY-MM') AS month_text`,
    [row.id, bonus, deduction, net, note]
  );
  return res.json({ success: true, message: 'Saved.', item: toRow(updated[0]) });
});

// POST /api/payroll/:id/pay   and   /:id/unpay
router.post('/:id/:action(pay|unpay)', async (req, res) => {
  const paid = req.params.action === 'pay';
  const { rows } = await query(
    `UPDATE payroll SET status = $2, paid_at = ${paid ? 'NOW()' : 'NULL'} WHERE id = $1
     RETURNING *, to_char(month, 'YYYY-MM') AS month_text`,
    [req.params.id, paid ? 'paid' : 'pending']
  );
  if (!rows[0]) return res.status(404).json({ success: false, message: 'Payroll row not found.' });
  return res.json({ success: true, message: paid ? 'Marked paid.' : 'Marked unpaid.', item: toRow(rows[0]) });
});

module.exports = router;
