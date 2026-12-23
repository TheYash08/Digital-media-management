// Leave, holidays, weekly offs and the month lock.
//
//   Everyone      ask for leave, cancel their own pending request, see their
//                 own requests and balances, see holidays and settings
//   Owner / PL    approve or reject requests (a Project Leader can't approve
//                 their own), cancel approved leave, add or remove holidays
//   Owner         weekly offs, yearly allowances, lock or unlock a month
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { query, withTransaction } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { isDate, currentMonth, today, clean, round2 } = require('../services/money');
const cal = require('../services/calendar');

router.use(authenticateToken);

const LEAVE_TYPES = ['casual', 'sick', 'paid', 'unpaid'];
const LEAVE_LABELS = { casual: 'Casual', sick: 'Sick', paid: 'Paid', unpaid: 'Unpaid' };
const MAX_DAYS = 60;
const newId = (p) => `${p}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const isLead = (u) => u.role === 'owner' || u.role === 'manager';
const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

const toRequest = (r) => r && ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  avatarUrl: r.avatar_url,
  leaveType: r.leave_type,
  startDate: r.start_text,
  endDate: r.end_text,
  days: Number(r.days),
  reason: r.reason,
  status: r.status,
  decidedBy: r.decided_by,
  decidedByName: r.decided_by_name || null,
  decidedAt: r.decided_at,
  decisionNote: r.decision_note,
  createdAt: r.created_at
});
const REQ_SELECT = `SELECT r.*, to_char(r.start_date, 'YYYY-MM-DD') AS start_text, to_char(r.end_date, 'YYYY-MM-DD') AS end_text,
  u.name AS user_name, u.avatar_url, d.name AS decided_by_name
  FROM leave_requests r JOIN users u ON u.id = r.user_id LEFT JOIN users d ON d.id = r.decided_by`;
const getRequest = async (id, q = { query }) => toRequest((await q.query(`${REQ_SELECT} WHERE r.id = $1`, [id])).rows[0]);

// Approved (and optionally pending) leave days per type for one person in a year.
const usedDays = async (userId, year, { includePending = false, exceptId = null } = {}) => {
  const { rows } = await query(
    `SELECT leave_type, status, COALESCE(SUM(days), 0) AS n FROM leave_requests
      WHERE user_id = $1 AND EXTRACT(YEAR FROM start_date) = $2 AND status = ANY($3) AND id IS DISTINCT FROM $4
      GROUP BY leave_type, status`,
    [userId, year, includePending ? ['approved', 'pending'] : ['approved'], exceptId]
  );
  const out = { casual: 0, sick: 0, paid: 0, unpaid: 0 };
  rows.forEach((r) => { out[r.leave_type] = round2(out[r.leave_type] + Number(r.n)); });
  return out;
};

const balanceFor = (allowances, used) => {
  const out = {};
  for (const t of ['casual', 'sick', 'paid']) {
    out[t] = { allowance: allowances[t], used: used[t], left: round2(allowances[t] - used[t]) };
  }
  out.unpaid = { allowance: null, used: used.unpaid, left: null };
  return out;
};

// ---------- Settings ----------

router.get('/settings', async (req, res) => {
  const [weeklyOffs, allowances] = await Promise.all([cal.getWeeklyOffs(), cal.getAllowances()]);
  return res.json({ success: true, weeklyOffs, allowances, leaveTypes: LEAVE_LABELS, weekdays: cal.WEEKDAYS });
});

// PUT /api/leave/settings  { weeklyOffs?: [0..6], allowances?: { casual, sick, paid } }
router.put('/settings', requireRole(['owner']), async (req, res) => {
  const body = req.body || {};
  if (body.weeklyOffs !== undefined) {
    const offs = body.weeklyOffs;
    if (!Array.isArray(offs) || offs.some((n) => !Number.isInteger(n) || n < 0 || n > 6) || new Set(offs).size !== offs.length) {
      return fail(res, 400, 'Weekly offs must be a list of different weekdays, 0 (Sunday) to 6 (Saturday).');
    }
    if (offs.length > 3) return fail(res, 400, 'Pick at most 3 weekly off days.');
  }
  if (body.allowances !== undefined) {
    const a = body.allowances;
    if (!a || typeof a !== 'object') return fail(res, 400, 'Allowances must list days for casual, sick and paid leave.');
    for (const [k, v] of Object.entries(a)) {
      if (!['casual', 'sick', 'paid'].includes(k)) return fail(res, 400, `Unknown leave type: ${k}.`);
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 366 || Math.round(v * 2) !== v * 2) {
        return fail(res, 400, `${LEAVE_LABELS[k]} leave must be 0 to 366 days, in whole or half days.`);
      }
    }
  }
  await withTransaction(async (client) => {
    if (body.weeklyOffs !== undefined) {
      await client.query(
        `INSERT INTO agency_settings (key, value, updated_by) VALUES ('weekly_offs', $1::jsonb, $2)
         ON CONFLICT (workspace_id, key) DO UPDATE SET value = $1::jsonb, updated_by = $2, updated_at = NOW()`,
        [JSON.stringify([...body.weeklyOffs].sort()), req.user.id]
      );
    }
    for (const [k, v] of Object.entries(body.allowances || {})) {
      await client.query(
        `INSERT INTO leave_allowances (leave_type, days_per_year) VALUES ($1, $2)
         ON CONFLICT (workspace_id, leave_type) DO UPDATE SET days_per_year = $2`, [k, v]
      );
    }
  });
  const [weeklyOffs, allowances] = await Promise.all([cal.getWeeklyOffs(), cal.getAllowances()]);
  return res.json({ success: true, message: 'Settings saved.', weeklyOffs, allowances });
});

// ---------- Balances ----------

// GET /api/leave/balances?year=2026 : yours, or everyone's for the owner and Project Leaders.
router.get('/balances', async (req, res) => {
  const year = Number(req.query.year || today().slice(0, 4));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return fail(res, 400, 'Year must look like 2026.');
  const allowances = await cal.getAllowances();
  const members = isLead(req.user)
    ? (await query(`SELECT id, name, title, role, avatar_url FROM users WHERE is_active
        ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, name`)).rows
    : [{ id: req.user.id, name: req.user.name, title: req.user.title, role: req.user.role, avatar_url: req.user.avatarUrl }];
  const out = [];
  for (const m of members) {
    out.push({
      id: m.id, name: m.name, title: m.title, role: m.role, avatarUrl: m.avatar_url,
      balance: balanceFor(allowances, await usedDays(m.id, year))
    });
  }
  return res.json({ success: true, year, allowances, members: out });
});

// ---------- Requests ----------

// GET /api/leave/requests?status=pending : yours, or everyone's for leads.
router.get('/requests', async (req, res) => {
  const params = [];
  const where = [];
  if (!isLead(req.user) || req.query.mine === '1') { params.push(req.user.id); where.push(`r.user_id = $${params.length}`); }
  if (req.query.status) {
    if (!['pending', 'approved', 'rejected', 'cancelled'].includes(req.query.status)) return fail(res, 400, 'Unknown status.');
    params.push(req.query.status);
    where.push(`r.status = $${params.length}`);
  }
  const { rows } = await query(
    `${REQ_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY (r.status = 'pending') DESC, r.start_date DESC, r.created_at DESC LIMIT 300`, params
  );
  return res.json({ success: true, requests: rows.map(toRequest) });
});

// POST /api/leave/requests  { leaveType, startDate, endDate, reason }  (for yourself)
router.post('/requests', async (req, res) => {
  const body = req.body || {};
  const leaveType = body.leaveType;
  if (!LEAVE_TYPES.includes(leaveType)) return fail(res, 400, 'Pick casual, sick, paid or unpaid leave.');
  const startDate = body.startDate;
  const endDate = body.endDate || body.startDate;
  if (!isDate(startDate) || !isDate(endDate)) return fail(res, 400, 'Pick real start and end dates.');
  if (endDate < startDate) return fail(res, 400, 'The end date is before the start date.');
  if (startDate.slice(0, 4) !== endDate.slice(0, 4)) return fail(res, 400, 'Split leave that crosses into a new year into two requests.');
  const range = cal.eachDay(startDate, endDate);
  if (range.length > MAX_DAYS) return fail(res, 400, `Ask for at most ${MAX_DAYS} days at a time.`);

  const locked = await cal.lockedMonths(range);
  if (locked.length) return fail(res, 409, cal.lockedMessage(locked));

  const working = await cal.workingDaysBetween(startDate, endDate);
  if (!working.length) return fail(res, 400, 'Those dates are all weekly offs or holidays, so no leave is needed.');

  const overlap = (await query(
    `SELECT 1 FROM leave_requests WHERE user_id = $1 AND status IN ('pending', 'approved')
        AND start_date <= $3 AND end_date >= $2 LIMIT 1`, [req.user.id, startDate, endDate]
  )).rowCount;
  if (overlap) return fail(res, 409, 'You already have leave asked for or approved on some of these days.');

  if (leaveType !== 'unpaid') {
    const allowances = await cal.getAllowances();
    const used = await usedDays(req.user.id, Number(startDate.slice(0, 4)), { includePending: true });
    const left = round2(allowances[leaveType] - used[leaveType]);
    if (working.length > left) {
      return fail(res, 400, `You have ${Math.max(0, left)} ${LEAVE_LABELS[leaveType].toLowerCase()} leave day${left === 1 ? '' : 's'} left (counting requests still waiting). Ask for fewer days or unpaid leave.`);
    }
  }

  const id = newId('leave');
  await query(
    `INSERT INTO leave_requests (id, user_id, leave_type, start_date, end_date, days, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, req.user.id, leaveType, startDate, endDate, working.length, clean(body.reason, 500)]
  );
  return res.status(201).json({
    success: true,
    message: `Leave asked for: ${working.length} working day${working.length === 1 ? '' : 's'}.`,
    request: await getRequest(id)
  });
});

// POST /api/leave/requests/:id/approve  { note? }
router.post('/requests/:id/approve', requireRole(['owner', 'manager']), async (req, res) => {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id FROM leave_requests WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!rows[0]) return { error: [404, 'Leave request not found.'] };
    const r = await getRequest(req.params.id, client);
    if (r.status !== 'pending') return { error: [409, `This request is already ${r.status}.`] };
    if (r.userId === req.user.id && req.user.role !== 'owner') return { error: [403, 'Ask the owner to approve your own leave.'] };

    const range = cal.eachDay(r.startDate, r.endDate);
    const locked = await cal.lockedMonths(range, client);
    if (locked.length) return { error: [409, cal.lockedMessage(locked)] };
    const working = await cal.workingDaysBetween(r.startDate, r.endDate, client);

    // Someone who checked in that day was at work: don't overwrite it.
    const { rows: worked } = await client.query(
      `SELECT to_char(day, 'YYYY-MM-DD') AS day FROM attendance
        WHERE user_id = $1 AND day = ANY($2::date[]) AND check_in IS NOT NULL ORDER BY day`,
      [r.userId, working]
    );
    if (worked.length) {
      return { error: [409, `${r.userName} checked in on ${worked.map((w) => w.day).join(', ')}. Change the dates first.`] };
    }

    if (r.leaveType !== 'unpaid') {
      const allowances = await cal.getAllowances();
      const used = await usedDays(r.userId, Number(r.startDate.slice(0, 4)));
      const left = round2(allowances[r.leaveType] - used[r.leaveType]);
      if (working.length > left) {
        return { error: [400, `${r.userName} has only ${Math.max(0, left)} ${LEAVE_LABELS[r.leaveType].toLowerCase()} leave day(s) left this year.`] };
      }
    }

    for (const day of working) {
      await client.query(
        `INSERT INTO attendance (id, user_id, day, status, leave_type, leave_request_id, note, marked_by)
         VALUES ($1, $2, $3, 'leave', $4, $5, $6, $7)
         ON CONFLICT (user_id, day) DO UPDATE SET status = 'leave', leave_type = $4, leave_request_id = $5,
           note = $6, marked_by = $7, updated_at = NOW()`,
        [newId('att'), r.userId, day, r.leaveType, r.id, `${LEAVE_LABELS[r.leaveType]} leave`, req.user.id]
      );
    }
    await client.query(
      `UPDATE leave_requests SET status = 'approved', days = $2, decided_by = $3, decided_at = NOW(), decision_note = $4 WHERE id = $1`,
      [r.id, working.length, req.user.id, clean(req.body?.note, 300)]
    );
    await client.query(
      `INSERT INTO notifications (id, recipient_id, type, title, message, link) VALUES ($1, $2, 'LEAVE', $3, $4, '/attendance')`,
      [newId('notif'), r.userId, 'Leave approved',
        `${req.user.name} approved your ${LEAVE_LABELS[r.leaveType].toLowerCase()} leave (${r.startDate}${r.endDate !== r.startDate ? ` to ${r.endDate}` : ''}).`]
    );
    return { days: working.length };
  });
  if (result.error) return fail(res, ...result.error);
  return res.json({ success: true, message: `Approved. ${result.days} day(s) marked as leave.`, request: await getRequest(req.params.id) });
});

// POST /api/leave/requests/:id/reject  { note? }
router.post('/requests/:id/reject', requireRole(['owner', 'manager']), async (req, res) => {
  const r = await getRequest(req.params.id);
  if (!r) return fail(res, 404, 'Leave request not found.');
  if (r.status !== 'pending') return fail(res, 409, `This request is already ${r.status}.`);
  if (r.userId === req.user.id && req.user.role !== 'owner') return fail(res, 403, 'Ask the owner to decide your own leave.');
  await query(
    `UPDATE leave_requests SET status = 'rejected', decided_by = $2, decided_at = NOW(), decision_note = $3 WHERE id = $1 AND status = 'pending'`,
    [r.id, req.user.id, clean(req.body?.note, 300)]
  );
  await query(
    `INSERT INTO notifications (id, recipient_id, type, title, message, link) VALUES ($1, $2, 'LEAVE', 'Leave not approved', $3, '/attendance')`,
    [newId('notif'), r.userId, `${req.user.name} didn't approve your leave for ${r.startDate}${req.body?.note ? `: ${clean(req.body.note, 300)}` : '.'}`]
  );
  return res.json({ success: true, message: 'Rejected.', request: await getRequest(r.id) });
});

// POST /api/leave/requests/:id/cancel
// Your own pending request; or, for the owner and Project Leaders, approved
// leave (its attendance days are cleared) while the month isn't locked.
router.post('/requests/:id/cancel', async (req, res) => {
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id FROM leave_requests WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!rows[0]) return { error: [404, 'Leave request not found.'] };
    const r = await getRequest(req.params.id, client);
    const own = r.userId === req.user.id;
    if (r.status === 'pending') {
      if (!own && !isLead(req.user)) return { error: [403, 'You can only cancel your own requests.'] };
    } else if (r.status === 'approved') {
      if (!isLead(req.user)) return { error: [403, 'Approved leave can be cancelled by the owner or a Project Leader.'] };
      const locked = await cal.lockedMonths(cal.eachDay(r.startDate, r.endDate), client);
      if (locked.length) return { error: [409, cal.lockedMessage(locked)] };
      await client.query("DELETE FROM attendance WHERE leave_request_id = $1 AND status = 'leave'", [r.id]);
    } else {
      return { error: [409, `This request is already ${r.status}.`] };
    }
    await client.query(
      `UPDATE leave_requests SET status = 'cancelled', decided_by = $2, decided_at = NOW() WHERE id = $1`, [r.id, req.user.id]
    );
    return {};
  });
  if (result.error) return fail(res, ...result.error);
  return res.json({ success: true, message: 'Leave cancelled.', request: await getRequest(req.params.id) });
});

// ---------- Holidays ----------

router.get('/holidays', async (req, res) => {
  const year = Number(req.query.year || today().slice(0, 4));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return fail(res, 400, 'Year must look like 2026.');
  const { rows } = await query(
    `SELECT id, to_char(day, 'YYYY-MM-DD') AS day, name FROM holidays WHERE EXTRACT(YEAR FROM day) = $1 ORDER BY day`, [year]
  );
  return res.json({ success: true, year, holidays: rows });
});

// POST /api/leave/holidays  { day, name }
router.post('/holidays', requireRole(['owner', 'manager']), async (req, res) => {
  const { day } = req.body || {};
  const name = clean(req.body?.name, 120);
  if (!isDate(day)) return fail(res, 400, 'Pick a real date.');
  if (!name) return fail(res, 400, 'Give the holiday a name, like "Diwali".');
  if (await cal.isLocked(day)) return fail(res, 409, cal.lockedMessage([day.slice(0, 7)]));
  const exists = (await query('SELECT name FROM holidays WHERE day = $1', [day])).rows[0];
  if (exists) return fail(res, 409, `${day} is already a holiday (${exists.name}).`);
  const id = newId('hol');
  await query('INSERT INTO holidays (id, day, name, created_by) VALUES ($1, $2, $3, $4)', [id, day, name, req.user.id]);
  return res.status(201).json({ success: true, message: `${name} added.`, holiday: { id, day, name } });
});

router.delete('/holidays/:id', requireRole(['owner', 'manager']), async (req, res) => {
  const h = (await query(`SELECT id, to_char(day, 'YYYY-MM-DD') AS day, name FROM holidays WHERE id = $1`, [req.params.id])).rows[0];
  if (!h) return fail(res, 404, 'Holiday not found.');
  if (await cal.isLocked(h.day)) return fail(res, 409, cal.lockedMessage([h.day.slice(0, 7)]));
  await query('DELETE FROM holidays WHERE id = $1', [h.id]);
  return res.json({ success: true, message: `${h.name} removed.` });
});

// ---------- Month lock ----------

router.get('/locks', async (req, res) => {
  const { rows } = await query(
    `SELECT to_char(l.month, 'YYYY-MM') AS month, l.locked_at, u.name AS locked_by_name
       FROM month_locks l LEFT JOIN users u ON u.id = l.locked_by ORDER BY l.month DESC LIMIT 36`
  );
  return res.json({ success: true, locks: rows.map((r) => ({ month: r.month, lockedAt: r.locked_at, lockedByName: r.locked_by_name })) });
});

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// POST /api/leave/locks  { month: 'YYYY-MM' }
router.post('/locks', requireRole(['owner']), async (req, res) => {
  const month = req.body?.month;
  if (typeof month !== 'string' || !MONTH_RE.test(month)) return fail(res, 400, 'Month must look like 2026-12.');
  // Only finished months: locking the current one would stop today's check-ins.
  if (month >= currentMonth()) return fail(res, 400, 'You can lock a month once it is over.');
  const first = `${month}-01`;
  const pending = (await query(
    `SELECT COUNT(*)::int AS n FROM leave_requests WHERE status = 'pending'
        AND start_date < ($1::date + INTERVAL '1 month') AND end_date >= $1::date`, [first]
  )).rows[0].n;
  if (pending) {
    return fail(res, 409, `${pending} leave request${pending === 1 ? ' is' : 's are'} still waiting for this month. Approve or reject ${pending === 1 ? 'it' : 'them'} first.`, { pending });
  }
  const { rowCount } = await query(
    'INSERT INTO month_locks (month, locked_by) VALUES ($1, $2) ON CONFLICT (workspace_id, month) DO NOTHING', [first, req.user.id]
  );
  if (!rowCount) return fail(res, 409, `${month} is already locked.`);
  return res.status(201).json({ success: true, message: `${month} locked. Attendance and leave for it can't change now.` });
});

// DELETE /api/leave/locks/:month  (not once anyone has been paid for it)
router.delete('/locks/:month', requireRole(['owner']), async (req, res) => {
  const month = req.params.month;
  if (!MONTH_RE.test(month)) return fail(res, 400, 'Month must look like 2026-12.');
  const paid = (await query(
    "SELECT COUNT(*)::int AS n FROM payroll WHERE month = $1 AND status = 'paid'", [`${month}-01`]
  )).rows[0].n;
  if (paid) return fail(res, 409, `${paid} payroll row${paid === 1 ? ' is' : 's are'} already paid for ${month}. Mark ${paid === 1 ? 'it' : 'them'} unpaid first.`);
  const { rowCount } = await query('DELETE FROM month_locks WHERE month = $1', [`${month}-01`]);
  if (!rowCount) return fail(res, 404, `${month} isn't locked.`);
  return res.json({ success: true, message: `${month} unlocked.` });
});

module.exports = router;
module.exports.LEAVE_TYPES = LEAVE_TYPES;
