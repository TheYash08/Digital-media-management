// What the team's work on each client cost in a month.
//
//   Salaried member   hourly cost = monthly salary ÷ (working days × hours per day).
//                     Cost on a client = hours logged on that client's tasks × hourly cost.
//   Freelancer        their per-piece pay for that client's tasks finished in
//                     the month (rate per type, or the task's own rate).
//   No pay set        costs nothing here (an owner who doesn't pay themselves).
const { query } = require('../db/pool');
const { AGENCY_TZ, parseMonth, round2 } = require('./money');
const cal = require('./calendar');
const { stopForgotten } = require('./timers');

const getHoursPerDay = async () => {
  const v = (await query("SELECT value FROM agency_settings WHERE key = 'work_hours_per_day'")).rows[0]?.value;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 24 ? n : 8;
};

// { members: Map(userId -> { name, payType, hourly }), byClient: Map(clientId|null -> {...}) }
const monthCosts = async (month) => {
  const m = parseMonth(month);
  await stopForgotten(); // so their time counts, and only up to the limit
  const lastDay = `${m.month}-${String(m.days).padStart(2, '0')}`;
  const [hoursPerDay, working, pay, time, pieces] = await Promise.all([
    getHoursPerDay(),
    cal.workingDaysBetween(m.first, lastDay),
    query(`SELECT s.user_id, s.monthly_amount, s.pay_type, s.rates, u.name FROM salaries s JOIN users u ON u.id = s.user_id`),
    query(
      `SELECT e.user_id, t.client_id, SUM(e.minutes)::int AS minutes
         FROM task_time_entries e JOIN tasks t ON t.id = e.task_id
        WHERE e.minutes IS NOT NULL
          AND (e.started_at AT TIME ZONE $3) >= $1::date AND (e.started_at AT TIME ZONE $3) < $2::date
        GROUP BY e.user_id, t.client_id`, [m.first, m.next, AGENCY_TZ]
    ),
    query(
      `SELECT t.assigned_to AS user_id, t.client_id, t.type, t.payout_rate
         FROM tasks t
        WHERE t.status = 'finished'
          AND (COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $3) >= $1::date
          AND (COALESCE(t.finished_at, t.approved_at) AT TIME ZONE $3) < $2::date`, [m.first, m.next, AGENCY_TZ]
    )
  ]);

  const workingHours = working.length * hoursPerDay;
  const members = new Map(pay.rows.map((p) => [p.user_id, {
    name: p.name,
    payType: p.pay_type,
    rates: p.rates || {},
    hourly: p.pay_type === 'salaried' && workingHours > 0 ? round2(Number(p.monthly_amount) / workingHours) : 0
  }]));

  const byClient = new Map();
  const slot = (clientId) => {
    if (!byClient.has(clientId)) byClient.set(clientId, { minutes: 0, timeCost: 0, pieceCost: 0, cost: 0 });
    return byClient.get(clientId);
  };
  for (const r of time.rows) {
    const s = slot(r.client_id || null);
    s.minutes += r.minutes;
    const member = members.get(r.user_id);
    if (member?.payType === 'salaried') s.timeCost = round2(s.timeCost + (r.minutes / 60) * member.hourly);
  }
  for (const t of pieces.rows) {
    const member = members.get(t.user_id);
    if (member?.payType !== 'freelance') continue;
    const rate = t.payout_rate !== null ? Number(t.payout_rate) : Number(member.rates[t.type] || 0);
    const s = slot(t.client_id || null);
    s.pieceCost = round2(s.pieceCost + rate);
  }
  byClient.forEach((s) => { s.cost = round2(s.timeCost + s.pieceCost); });
  return { members, byClient, hoursPerDay, workingDays: working.length, workingHours };
};

module.exports = { monthCosts, getHoursPerDay };
