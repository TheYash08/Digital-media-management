// Agency expenses (owner only): one-off expenses, repeating ones (rent,
// software...) that fill in each month by themselves, and the month's list.
const router = require('../utils/asyncRouter')();
const { query } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { CURRENCY, isDate, parseMonth, currentMonth, parseAmount, round2, clean } = require('../services/money');
const { materializeMonth, newId } = require('../services/expenses');

router.use(authenticateToken, requireRole(['owner']));

const CATEGORIES = ['rent', 'software', 'internet', 'equipment', 'utilities', 'marketing', 'other'];
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const toEntry = (r) => ({
  id: r.id, description: r.description, category: r.category, amount: Number(r.amount), currency: r.currency,
  spentOn: r.spent_text, recurringId: r.recurring_id, repeating: !!r.month, createdAt: r.created_at
});
const toRule = (r) => ({
  id: r.id, description: r.description, category: r.category, amount: Number(r.amount), currency: r.currency,
  dayOfMonth: r.day_of_month, startMonth: r.start_text, endMonth: r.end_text, active: r.active
});
const RULE_SELECT = `SELECT *, to_char(start_month, 'YYYY-MM') AS start_text, to_char(end_month, 'YYYY-MM') AS end_text
  FROM recurring_expenses`;

const readFields = (body, { partial = false, recurring = false } = {}) => {
  const f = {};
  if (!partial || body.description !== undefined) {
    f.description = clean(body.description, 200);
    if (!f.description) return { error: 'Say what the expense is, like "Office rent".' };
  }
  if (!partial || body.category !== undefined) {
    f.category = body.category || 'other';
    if (!CATEGORIES.includes(f.category)) return { error: `Category must be one of: ${CATEGORIES.join(', ')}.` };
  }
  if (!partial || body.amount !== undefined) {
    const a = parseAmount(body.amount);
    if (a.error) return { error: a.error };
    f.amount = a.value;
  }
  if (recurring) {
    if (!partial || body.dayOfMonth !== undefined) {
      f.dayOfMonth = body.dayOfMonth === undefined ? 1 : Number(body.dayOfMonth);
      if (!Number.isInteger(f.dayOfMonth) || f.dayOfMonth < 1 || f.dayOfMonth > 28) return { error: 'Day of the month must be 1 to 28.' };
    }
    if (!partial || body.startMonth !== undefined) {
      f.startMonth = body.startMonth || currentMonth();
      if (!MONTH_RE.test(f.startMonth)) return { error: 'Start month must look like 2026-12.' };
    }
    if (body.endMonth !== undefined) {
      f.endMonth = body.endMonth || null;
      if (f.endMonth && !MONTH_RE.test(f.endMonth)) return { error: 'End month must look like 2026-12.' };
    }
    if (body.active !== undefined) f.active = !!body.active;
  } else if (!partial || body.spentOn !== undefined) {
    f.spentOn = body.spentOn;
    if (!isDate(f.spentOn)) return { error: 'Pick the date the money was spent.' };
  }
  return { fields: f };
};

// GET /api/expenses?month=YYYY-MM : that month's expenses (repeating ones filled in) and totals.
router.get('/', async (req, res) => {
  const m = parseMonth(req.query.month || currentMonth());
  if (!m) return fail(res, 400, 'Month must look like 2026-12.');
  await materializeMonth(m.month);
  const [entries, rules] = await Promise.all([
    query(`SELECT *, to_char(spent_on, 'YYYY-MM-DD') AS spent_text FROM agency_expenses
            WHERE NOT skipped AND spent_on >= $1 AND spent_on < $2 ORDER BY spent_on, created_at`, [m.first, m.next]),
    query(`${RULE_SELECT} ORDER BY active DESC, description`)
  ]);
  const items = entries.rows.map(toEntry);
  const byCategory = {};
  items.forEach((e) => { byCategory[e.category] = round2((byCategory[e.category] || 0) + e.amount); });
  return res.json({
    success: true, month: m.month, currency: CURRENCY, items, recurring: rules.rows.map(toRule),
    total: round2(items.reduce((n, e) => n + e.amount, 0)), byCategory
  });
});

// POST /api/expenses  { description, category, amount, spentOn }  (one-off)
router.post('/', async (req, res) => {
  const { error, fields } = readFields(req.body || {});
  if (error) return fail(res, 400, error);
  const { rows } = await query(
    `INSERT INTO agency_expenses (id, description, category, amount, currency, spent_on, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *, to_char(spent_on, 'YYYY-MM-DD') AS spent_text`,
    [newId('exp'), fields.description, fields.category, fields.amount, CURRENCY, fields.spentOn, req.user.id]
  );
  return res.status(201).json({ success: true, message: 'Expense added.', expense: toEntry(rows[0]) });
});

// PATCH /api/expenses/:id  { description?, category?, amount?, spentOn? }
// (e.g. this month's electricity bill came in higher than usual)
router.patch('/:id', async (req, res) => {
  const { error, fields } = readFields(req.body || {}, { partial: true });
  if (error) return fail(res, 400, error);
  const cols = { description: 'description', category: 'category', amount: 'amount', spentOn: 'spent_on' };
  const sets = [];
  const values = [req.params.id];
  for (const [k, c] of Object.entries(cols)) {
    if (fields[k] !== undefined) { values.push(fields[k]); sets.push(`${c} = $${values.length}`); }
  }
  if (!sets.length) return fail(res, 400, 'Nothing to change.');
  const { rows } = await query(
    `UPDATE agency_expenses SET ${sets.join(', ')} WHERE id = $1 AND NOT skipped
     RETURNING *, to_char(spent_on, 'YYYY-MM-DD') AS spent_text`, values
  );
  if (!rows[0]) return fail(res, 404, 'Expense not found.');
  return res.json({ success: true, message: 'Expense saved.', expense: toEntry(rows[0]) });
});

// DELETE /api/expenses/:id : a one-off is deleted; a month's repeating entry is
// skipped for that month (the repeating expense carries on).
router.delete('/:id', async (req, res) => {
  const row = (await query('SELECT id, month FROM agency_expenses WHERE id = $1 AND NOT skipped', [req.params.id])).rows[0];
  if (!row) return fail(res, 404, 'Expense not found.');
  if (row.month) {
    await query('UPDATE agency_expenses SET skipped = TRUE WHERE id = $1', [row.id]);
    return res.json({ success: true, message: 'Removed for this month. It still repeats in other months.' });
  }
  await query('DELETE FROM agency_expenses WHERE id = $1', [row.id]);
  return res.json({ success: true, message: 'Expense removed.' });
});

// ---------- Repeating expenses ----------

// POST /api/expenses/recurring  { description, category, amount, dayOfMonth?, startMonth? }
router.post('/recurring', async (req, res) => {
  const { error, fields } = readFields(req.body || {}, { recurring: true });
  if (error) return fail(res, 400, error);
  if (fields.endMonth && fields.endMonth < fields.startMonth) return fail(res, 400, 'The end month is before the start month.');
  const { rows } = await query(
    `INSERT INTO recurring_expenses (id, description, category, amount, currency, day_of_month, start_month, end_month, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [newId('rexp'), fields.description, fields.category, fields.amount, CURRENCY, fields.dayOfMonth,
      `${fields.startMonth}-01`, fields.endMonth ? `${fields.endMonth}-01` : null, req.user.id]
  );
  const rule = toRule((await query(`${RULE_SELECT} WHERE id = $1`, [rows[0].id])).rows[0]);
  await materializeMonth(currentMonth());
  return res.status(201).json({ success: true, message: `${rule.description} will be added every month.`, recurring: rule });
});

// PATCH /api/expenses/recurring/:id  { amount?, description?, category?, dayOfMonth?, endMonth?, active? }
// Changes apply to months not made yet; existing entries stay as they are.
router.patch('/recurring/:id', async (req, res) => {
  const { error, fields } = readFields(req.body || {}, { partial: true, recurring: true });
  if (error) return fail(res, 400, error);
  const cols = { description: 'description', category: 'category', amount: 'amount', dayOfMonth: 'day_of_month', active: 'active' };
  const sets = [];
  const values = [req.params.id];
  for (const [k, c] of Object.entries(cols)) {
    if (fields[k] !== undefined) { values.push(fields[k]); sets.push(`${c} = $${values.length}`); }
  }
  if (fields.startMonth !== undefined) { values.push(`${fields.startMonth}-01`); sets.push(`start_month = $${values.length}`); }
  if (fields.endMonth !== undefined) { values.push(fields.endMonth ? `${fields.endMonth}-01` : null); sets.push(`end_month = $${values.length}`); }
  if (!sets.length) return fail(res, 400, 'Nothing to change.');
  const { rowCount } = await query(`UPDATE recurring_expenses SET ${sets.join(', ')} WHERE id = $1`, values);
  if (!rowCount) return fail(res, 404, 'Repeating expense not found.');
  const rule = toRule((await query(`${RULE_SELECT} WHERE id = $1`, [req.params.id])).rows[0]);
  if (rule.endMonth && rule.endMonth < rule.startMonth) return fail(res, 400, 'The end month is before the start month.');
  return res.json({ success: true, message: 'Saved. Months already added keep their amount.', recurring: rule });
});

// DELETE /api/expenses/recurring/:id : stops it. Entries already made are kept.
router.delete('/recurring/:id', async (req, res) => {
  const { rowCount } = await query('DELETE FROM recurring_expenses WHERE id = $1', [req.params.id]);
  if (!rowCount) return fail(res, 404, 'Repeating expense not found.');
  return res.json({ success: true, message: 'It won\'t repeat any more. Months already added are kept.' });
});

module.exports = router;
