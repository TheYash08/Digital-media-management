// Agency expenses: making each month's entries from repeating expenses, and
// the month's totals used by the profit-and-loss.
const crypto = require('crypto');
const { query } = require('../db/pool');
const { currentMonth, parseMonth } = require('./money');

const newId = (p) => `${p}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

// Makes the entries for one month ("YYYY-MM") from every repeating expense
// that runs in it. Never for months that haven't started. Safe to call often:
// an entry that exists (or was skipped) is left alone.
const materializeMonth = async (month) => {
  if (month > currentMonth()) return 0;
  const m = parseMonth(month);
  const { rows } = await query(
    `SELECT * FROM recurring_expenses
      WHERE active AND start_month <= $1 AND (end_month IS NULL OR end_month >= $1)`, [m.first]
  );
  let made = 0;
  for (const r of rows) {
    const day = `${month}-${String(Math.min(r.day_of_month, m.days)).padStart(2, '0')}`;
    const res = await query(
      `INSERT INTO agency_expenses (id, description, category, amount, currency, spent_on, recurring_id, month, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (recurring_id, month) WHERE recurring_id IS NOT NULL DO NOTHING`,
      [newId('exp'), r.description, r.category, r.amount, r.currency, day, r.id, m.first, r.created_by]
    );
    made += res.rowCount;
  }
  return made;
};

// Total agency expenses in a month (entries not skipped), after making that
// month's repeating entries.
const monthTotal = async (month) => {
  await materializeMonth(month);
  const m = parseMonth(month);
  const { rows } = await query(
    `SELECT COALESCE(SUM(amount), 0) AS n FROM agency_expenses WHERE NOT skipped AND spent_on >= $1 AND spent_on < $2`,
    [m.first, m.next]
  );
  return Number(rows[0].n);
};

module.exports = { materializeMonth, monthTotal, newId };
