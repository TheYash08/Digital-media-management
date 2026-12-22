// The agency's working calendar: weekly offs, holidays, month locks and how
// many working days fall in a range. Used by attendance, leave and payroll.
const { query } = require('../db/pool');

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Every YYYY-MM-DD from start to end, inclusive (dates in UTC, no time zone shifts).
const eachDay = (start, end) => {
  const out = [];
  const d = new Date(`${start}T00:00:00Z`);
  const stop = new Date(`${end}T00:00:00Z`);
  while (d <= stop && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
};
const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const monthOf = (day) => `${day.slice(0, 7)}-01`;

const getWeeklyOffs = async (q = { query }) => {
  const { rows } = await q.query("SELECT value FROM agency_settings WHERE key = 'weekly_offs'");
  const v = rows[0]?.value;
  return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : [0];
};

const getAllowances = async () => {
  const { rows } = await query('SELECT leave_type, days_per_year FROM leave_allowances');
  const out = { casual: 12, sick: 12, paid: 15 }; // until the owner sets their own
  rows.forEach((r) => { out[r.leave_type] = Number(r.days_per_year); });
  return out;
};

// Map of YYYY-MM-DD -> holiday name between two dates (inclusive).
const holidaysBetween = async (start, end, q = { query }) => {
  const { rows } = await q.query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, name FROM holidays WHERE day >= $1 AND day <= $2 ORDER BY day`,
    [start, end]
  );
  return new Map(rows.map((r) => [r.day, r.name]));
};

// The working days in a range: not a weekly off and not a holiday.
const workingDaysBetween = async (start, end, q = { query }) => {
  const [offs, holidays] = await Promise.all([getWeeklyOffs(q), holidaysBetween(start, end, q)]);
  return eachDay(start, end).filter((d) => !offs.includes(weekdayOf(d)) && !holidays.has(d));
};

// Locked months among the months a set of days falls in ("YYYY-MM" strings).
const lockedMonths = async (days, q = { query }) => {
  const months = [...new Set(days.map(monthOf))];
  if (!months.length) return [];
  const { rows } = await q.query(
    `SELECT to_char(month, 'YYYY-MM') AS m FROM month_locks WHERE month = ANY($1::date[])`, [months]
  );
  return rows.map((r) => r.m);
};

const isLocked = async (day, q) => (await lockedMonths([day], q)).length > 0;

const lockedMessage = (months) =>
  `${months.join(', ')} ${months.length === 1 ? 'is' : 'are'} locked. Ask the owner to unlock it to make changes.`;

module.exports = {
  WEEKDAYS, eachDay, weekdayOf, monthOf, getWeeklyOffs, getAllowances, holidaysBetween,
  workingDaysBetween, lockedMonths, isLocked, lockedMessage
};
