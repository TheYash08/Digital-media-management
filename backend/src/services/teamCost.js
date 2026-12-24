// What freelancers cost on each client in a month: their pay for that client's
// tasks finished in the month (the task's own rate, or their rate for its type).
// Salaries aren't split between clients; they count in the month's payroll.
const { query } = require('../db/pool');
const { AGENCY_TZ, parseMonth, round2 } = require('./money');

// Map(clientId | null -> amount)
const freelanceCosts = async (month) => {
  const m = parseMonth(month);
  const { rows } = await query(
    `SELECT t.client_id, t.type, t.payout_rate, s.rates
       FROM tasks t JOIN salaries s ON s.user_id = t.assigned_to AND s.pay_type = 'freelance'
      WHERE t.status = 'finished'
        AND (COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $3) >= $1::date
        AND (COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $3) < $2::date`, [m.first, m.next, AGENCY_TZ]
  );
  const byClient = new Map();
  for (const t of rows) {
    const rate = t.payout_rate !== null ? Number(t.payout_rate) : Number(t.rates?.[t.type] || 0);
    byClient.set(t.client_id, round2((byClient.get(t.client_id) || 0) + rate));
  }
  return byClient;
};

module.exports = { freelanceCosts };
