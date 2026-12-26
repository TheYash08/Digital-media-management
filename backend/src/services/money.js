// Shared helpers for attendance, payroll and client billing: the agency's
// calendar day and currency, and checks for amounts, dates and months.

// Days start and end in the agency's own time zone, not the server's.
// (AGENCY_TIMEZONE is the setting's older name.) A name that isn't a real time
// zone is ignored; the check also keeps it safe to write into a query.
const zone = process.env.AGENCY_TZ || process.env.AGENCY_TIMEZONE || '';
const isZone = (v) => { try { return /^[A-Za-z0-9_+/-]+$/.test(v) && !!new Intl.DateTimeFormat('en', { timeZone: v }); } catch { return false; } };
const AGENCY_TZ = isZone(zone) ? zone : 'Asia/Kolkata';
// Every amount is in one currency so totals add up.
const CURRENCY = (process.env.AGENCY_CURRENCY || 'INR').toUpperCase();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const isDate = (v) => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

// "2026-12" -> { month: '2026-12', first: '2026-12-01', next: '2027-01-01', days: 31 }
const parseMonth = (v) => {
  if (typeof v !== 'string' || !MONTH_RE.test(v)) return null;
  const [y, m] = v.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { month: v, first: `${v}-01`, next, days: new Date(Date.UTC(y, m, 0)).getUTCDate() };
};

// Today's month in the agency's time zone, as "YYYY-MM".
const currentMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: AGENCY_TZ, year: 'numeric', month: '2-digit' })
  .format(new Date()).slice(0, 7);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: AGENCY_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
  .format(new Date());

// A money amount from a form: a number with at most 2 decimals.
// Returns { value } or { error }.
const parseAmount = (v, { label = 'Amount', allowZero = false } = {}) => {
  const n = typeof v === 'string' ? Number(v.replace(/[, ]/g, '')) : Number(v);
  if (v === '' || v === null || v === undefined || !Number.isFinite(n)) return { error: `${label} must be a number.` };
  if (n < 0 || (!allowZero && n === 0)) return { error: `${label} must be more than 0.` };
  if (n > 1e10) return { error: `${label} is too large.` };
  return { value: Math.round(n * 100) / 100 };
};

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

module.exports = { AGENCY_TZ, CURRENCY, isDate, parseMonth, currentMonth, today, parseAmount, round2, clean };
