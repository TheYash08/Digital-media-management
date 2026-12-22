// Attendance: everyone checks in and out for the day; the owner and Project
// Leaders see the whole team's month and can set or correct a day by hand.
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { query } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { AGENCY_TZ, isDate, parseMonth, currentMonth, today, clean } = require('../services/money');
const cal = require('../services/calendar');

router.use(authenticateToken);

const STATUSES = ['present', 'half_day', 'leave', 'absent', 'holiday'];
const newId = () => `att_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const isLead = (user) => user.role === 'owner' || user.role === 'manager';

const toRecord = (r) => r && ({
  id: r.id,
  userId: r.user_id,
  day: typeof r.day === 'string' ? r.day : r.day_text,
  status: r.status,
  leaveType: r.leave_type || null,
  leaveRequestId: r.leave_request_id || null,
  checkIn: r.check_in,
  checkOut: r.check_out,
  note: r.note,
  markedBy: r.marked_by,
  updatedAt: r.updated_at
});

const SELECT = `SELECT *, to_char(day, 'YYYY-MM-DD') AS day_text FROM attendance`;

const getDay = async (userId, day) => {
  const { rows } = await query(`${SELECT} WHERE user_id = $1 AND day = $2`, [userId, day]);
  return toRecord(rows[0]) || null;
};

// GET /api/attendance/today: my record for today (or null).
router.get('/today', async (req, res) => {
  const day = today();
  return res.json({ success: true, day, timeZone: AGENCY_TZ, record: await getDay(req.user.id, day) });
});

// POST /api/attendance/check-in
router.post('/check-in', async (req, res) => {
  const day = today();
  if (await cal.isLocked(day)) return res.status(409).json({ success: false, message: cal.lockedMessage([day.slice(0, 7)]) });
  const existing = await getDay(req.user.id, day);
  if (existing?.checkIn) {
    return res.status(409).json({ success: false, message: 'You already checked in today.', record: existing });
  }
  const { rows } = await query(
    `INSERT INTO attendance (id, user_id, day, status, check_in, marked_by)
     VALUES ($1, $2, $3, 'present', NOW(), $2)
     ON CONFLICT (user_id, day) DO UPDATE SET check_in = NOW(), status = 'present', updated_at = NOW()
     RETURNING *, to_char(day, 'YYYY-MM-DD') AS day_text`,
    [newId(), req.user.id, day]
  );
  return res.json({ success: true, message: 'Checked in. Have a good day.', record: toRecord(rows[0]) });
});

// POST /api/attendance/check-out
router.post('/check-out', async (req, res) => {
  const day = today();
  if (await cal.isLocked(day)) return res.status(409).json({ success: false, message: cal.lockedMessage([day.slice(0, 7)]) });
  const existing = await getDay(req.user.id, day);
  if (!existing?.checkIn) return res.status(400).json({ success: false, message: 'Check in first.' });
  if (existing.checkOut) {
    return res.status(409).json({ success: false, message: 'You already checked out today.', record: existing });
  }
  const { rows } = await query(
    `UPDATE attendance SET check_out = NOW(), updated_at = NOW() WHERE id = $1
     RETURNING *, to_char(day, 'YYYY-MM-DD') AS day_text`,
    [existing.id]
  );
  return res.json({ success: true, message: 'Checked out. See you tomorrow.', record: toRecord(rows[0]) });
});

// GET /api/attendance?month=YYYY-MM
// Owner and Project Leaders: every active member. Others: only themselves.
router.get('/', async (req, res) => {
  const m = parseMonth(req.query.month || currentMonth());
  if (!m) return res.status(400).json({ success: false, message: 'Month must look like 2026-12.' });

  const lead = isLead(req.user);
  const members = lead
    ? (await query(
      `SELECT id, name, title, role, avatar_url FROM users WHERE is_active
        ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, name`
    )).rows
    : [{ id: req.user.id, name: req.user.name, title: req.user.title, role: req.user.role, avatar_url: req.user.avatarUrl }];

  const { rows } = await query(
    `${SELECT} WHERE day >= $1 AND day < $2 ${lead ? '' : 'AND user_id = $3'} ORDER BY day`,
    lead ? [m.first, m.next] : [m.first, m.next, req.user.id]
  );
  const records = rows.map(toRecord);

  // Per person: days by status and hours worked (from check-in/out).
  const summary = {};
  for (const r of records) {
    const s = summary[r.userId] || (summary[r.userId] = { present: 0, half_day: 0, leave: 0, unpaid_leave: 0, absent: 0, holiday: 0, hours: 0 });
    s[r.status] += 1;
    if (r.status === 'leave' && r.leaveType === 'unpaid') s.unpaid_leave += 1;
    if (r.checkIn && r.checkOut) s.hours += (new Date(r.checkOut) - new Date(r.checkIn)) / 3600000;
  }
  Object.values(summary).forEach((s) => { s.hours = Math.round(s.hours * 10) / 10; });

  const lastDay = `${m.month}-${String(m.days).padStart(2, '0')}`;
  const [weeklyOffs, holidays, locked, working] = await Promise.all([
    cal.getWeeklyOffs(),
    cal.holidaysBetween(m.first, lastDay),
    cal.isLocked(m.first),
    cal.workingDaysBetween(m.first, lastDay)
  ]);

  return res.json({
    success: true,
    month: m.month,
    days: m.days,
    workingDays: working.length,
    weeklyOffs,
    holidays: Object.fromEntries(holidays),
    locked,
    today: today(),
    timeZone: AGENCY_TZ,
    canEdit: lead,
    members: members.map((u) => ({ id: u.id, name: u.name, title: u.title, role: u.role, avatarUrl: u.avatar_url })),
    records,
    summary
  });
});

// PUT /api/attendance/:userId/:day  { status, note }  (owner and Project Leaders)
router.put('/:userId/:day', requireRole(['owner', 'manager']), async (req, res) => {
  const { userId, day } = req.params;
  if (!isDate(day)) return res.status(400).json({ success: false, message: 'Day must look like 2026-12-21.' });
  if (day > today()) return res.status(400).json({ success: false, message: "You can't mark a day that hasn't happened yet." });
  if (await cal.isLocked(day)) return res.status(409).json({ success: false, message: cal.lockedMessage([day.slice(0, 7)]) });
  const status = req.body?.status;
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ success: false, message: `Status must be one of: ${STATUSES.join(', ')}.` });
  }
  const member = (await query('SELECT id FROM users WHERE id = $1 AND is_active', [userId])).rows[0];
  if (!member) return res.status(404).json({ success: false, message: 'That team member was not found.' });

  const { rows } = await query(
    `INSERT INTO attendance (id, user_id, day, status, note, marked_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, day) DO UPDATE SET status = $4, note = $5, marked_by = $6, updated_at = NOW(),
       leave_type = CASE WHEN $4 = 'leave' THEN attendance.leave_type ELSE NULL END,
       leave_request_id = CASE WHEN $4 = 'leave' THEN attendance.leave_request_id ELSE NULL END
     RETURNING *, to_char(day, 'YYYY-MM-DD') AS day_text`,
    [newId(), userId, day, status, clean(req.body?.note, 300), req.user.id]
  );
  return res.json({ success: true, message: 'Attendance saved.', record: toRecord(rows[0]) });
});

// DELETE /api/attendance/:userId/:day: clear a day (owner and Project Leaders)
router.delete('/:userId/:day', requireRole(['owner', 'manager']), async (req, res) => {
  const { userId, day } = req.params;
  if (!isDate(day)) return res.status(400).json({ success: false, message: 'Day must look like 2026-12-21.' });
  if (await cal.isLocked(day)) return res.status(409).json({ success: false, message: cal.lockedMessage([day.slice(0, 7)]) });
  await query('DELETE FROM attendance WHERE user_id = $1 AND day = $2', [userId, day]);
  return res.json({ success: true, message: 'Day cleared.' });
});

module.exports = router;
