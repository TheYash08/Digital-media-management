// Time on tasks: start/stop a timer or log time by hand.
//
//   Everyone      time their own work on tasks they can open; see a task's time
//   Owner / PL    correct or remove anyone's entry
//   Owner         hours in a working day, when forgotten timers stop; the month's
//                 hours and costs per member
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { query, withTransaction } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { AGENCY_TZ, isDate, parseMonth, currentMonth, today, clean, round2 } = require('../services/money');
const { monthCosts, getHoursPerDay } = require('../services/teamCost');
const { stopForgotten, getTimerLimits, isTime, isIdleHours } = require('../services/timers');

router.use(authenticateToken);

const newId = () => `time_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const isLead = (u) => u.role === 'owner' || u.role === 'manager';
const MAX_MINUTES = 12 * 60;

const toEntry = (r) => ({
  id: r.id, taskId: r.task_id, taskTitle: r.task_title, userId: r.user_id, userName: r.user_name,
  startedAt: r.started_at, endedAt: r.ended_at, minutes: r.minutes, source: r.source, note: r.note,
  day: r.day_text, running: !r.ended_at, autoStopped: r.auto_stopped || null
});
const ENTRY_SELECT = `SELECT e.*, t.title AS task_title, u.name AS user_name,
  to_char(e.started_at AT TIME ZONE '${AGENCY_TZ.replace(/'/g, '')}', 'YYYY-MM-DD') AS day_text
  FROM task_time_entries e JOIN tasks t ON t.id = e.task_id JOIN users u ON u.id = e.user_id`;

// A task this person may time: leads any task, members their own.
const taskFor = async (user, taskId) => {
  const t = (await query('SELECT id, title, assigned_to, status FROM tasks WHERE id = $1', [taskId])).rows[0];
  if (!t) return { error: [404, 'Task not found.'] };
  if (!isLead(user) && t.assigned_to !== user.id) return { error: [403, 'You can only time tasks assigned to you.'] };
  return { task: t };
};

const minutesBetween = (a, b) => Math.max(1, Math.min(1440, Math.round((new Date(b) - new Date(a)) / 60000)));

// Your timer if one is going, and the oldest one that was stopped for you and
// you haven't answered for yet.
const timerState = async (user) => {
  await stopForgotten();
  const { rows } = await query(
    `${ENTRY_SELECT} WHERE e.user_id = $1 AND (e.ended_at IS NULL OR (e.auto_stopped IS NOT NULL AND e.checked_at IS NULL))
      ORDER BY e.started_at`, [user.id]
  );
  const running = rows.find((r) => !r.ended_at);
  const check = rows.find((r) => r.ended_at);
  return { running: running ? toEntry(running) : null, check: check ? toEntry(check) : null };
};

// GET /api/time/running
router.get('/running', async (req, res) => res.json({ success: true, ...(await timerState(req.user)) }));

// POST /api/time/activity : you're using the app, so your timer isn't forgotten.
// Too late once it has been stopped.
router.post('/activity', async (req, res) => {
  await stopForgotten();
  await query('UPDATE task_time_entries SET last_active_at = NOW() WHERE user_id = $1 AND ended_at IS NULL', [req.user.id]);
  return res.json({ success: true, ...(await timerState(req.user)) });
});

// POST /api/time/tasks/:taskId/start : starts a timer (stopping any other one of yours).
router.post('/tasks/:taskId/start', async (req, res) => {
  const { task, error } = await taskFor(req.user, req.params.taskId);
  if (error) return fail(res, ...error);
  if (task.status === 'finished') return fail(res, 400, 'This task is finished. Log time by hand if you need to.');
  await stopForgotten();
  const stopped = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM task_time_entries WHERE user_id = $1 AND ended_at IS NULL FOR UPDATE', [req.user.id]
    );
    let prev = null;
    if (rows[0]) {
      if (rows[0].task_id === task.id) return { same: true };
      await client.query('UPDATE task_time_entries SET ended_at = NOW(), minutes = $2 WHERE id = $1',
        [rows[0].id, minutesBetween(rows[0].started_at, new Date())]);
      prev = rows[0].task_id;
    }
    await client.query(
      `INSERT INTO task_time_entries (id, task_id, user_id, started_at, source) VALUES ($1, $2, $3, NOW(), 'timer')`,
      [newId(), task.id, req.user.id]
    );
    return { prev };
  });
  if (stopped.same) return fail(res, 409, 'Your timer is already running on this task.');
  const running = (await query(`${ENTRY_SELECT} WHERE e.user_id = $1 AND e.ended_at IS NULL`, [req.user.id])).rows[0];
  return res.status(201).json({
    success: true,
    message: stopped.prev ? 'Timer started. Your other timer was stopped.' : 'Timer started.',
    running: toEntry(running)
  });
});

// POST /api/time/stop  { note? } : stops your timer.
router.post('/stop', async (req, res) => {
  await stopForgotten();
  const r = (await query('SELECT * FROM task_time_entries WHERE user_id = $1 AND ended_at IS NULL', [req.user.id])).rows[0];
  if (!r) return fail(res, 400, 'No timer is running.');
  const minutes = minutesBetween(r.started_at, new Date());
  await query('UPDATE task_time_entries SET ended_at = NOW(), minutes = $2, note = $3 WHERE id = $1',
    [r.id, minutes, clean(req.body?.note, 300)]);
  const entry = (await query(`${ENTRY_SELECT} WHERE e.id = $1`, [r.id])).rows[0];
  return res.json({ success: true, message: `Stopped: ${Math.floor(minutes / 60)}h ${minutes % 60}m logged.`, entry: toEntry(entry) });
});

// POST /api/time/tasks/:taskId/entries  { minutes, day?, note? } : time logged by hand.
router.post('/tasks/:taskId/entries', async (req, res) => {
  const { task, error } = await taskFor(req.user, req.params.taskId);
  if (error) return fail(res, ...error);
  const minutes = Number(req.body?.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
    return fail(res, 400, `Log between 1 minute and ${MAX_MINUTES / 60} hours at a time.`);
  }
  const day = req.body?.day || today();
  if (!isDate(day)) return fail(res, 400, 'Pick a real date.');
  if (day > today()) return fail(res, 400, "You can't log time for a day that hasn't happened yet.");
  const id = newId();
  // Noon that day in the agency's time zone, so the day never shifts.
  await query(
    `INSERT INTO task_time_entries (id, task_id, user_id, started_at, ended_at, minutes, source, note)
     VALUES ($1, $2, $3, ($4::date + TIME '12:00') AT TIME ZONE $7, ($4::date + TIME '12:00') AT TIME ZONE $7, $5, 'manual', $6)`,
    [id, task.id, req.user.id, day, minutes, clean(req.body?.note, 300), AGENCY_TZ]
  );
  const entry = (await query(`${ENTRY_SELECT} WHERE e.id = $1`, [id])).rows[0];
  return res.status(201).json({ success: true, message: 'Time logged.', entry: toEntry(entry) });
});

// GET /api/time/tasks/:taskId/entries : a task's time, newest first, with totals.
router.get('/tasks/:taskId/entries', async (req, res) => {
  const { task, error } = await taskFor(req.user, req.params.taskId);
  if (error) return fail(res, ...error);
  await stopForgotten();
  const { rows } = await query(`${ENTRY_SELECT} WHERE e.task_id = $1 ORDER BY e.started_at DESC LIMIT 200`, [task.id]);
  const entries = rows.map(toEntry);
  const total = entries.reduce((n, e) => n + (e.minutes || 0), 0);
  const byPerson = {};
  entries.forEach((e) => { byPerson[e.userName] = (byPerson[e.userName] || 0) + (e.minutes || 0); });
  return res.json({ success: true, entries, totalMinutes: total, byPerson });
});

// PATCH /api/time/entries/:id  { keep: true } or { minutes }
// The answer to "your timer ran 3h: keep it, or set the real time?". Setting
// the minutes also corrects any other finished entry.
router.patch('/entries/:id', async (req, res) => {
  const e = (await query('SELECT id, user_id, ended_at FROM task_time_entries WHERE id = $1', [req.params.id])).rows[0];
  if (!e) return fail(res, 404, 'Time entry not found.');
  if (e.user_id !== req.user.id && !isLead(req.user)) return fail(res, 403, 'You can only change your own time.');
  if (!e.ended_at) return fail(res, 400, 'Stop the timer first.');
  const { keep, minutes } = req.body || {};
  if (keep !== true && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES)) {
    return fail(res, 400, `Set between 1 minute and ${MAX_MINUTES / 60} hours.`);
  }
  // A timer's end follows its length; time logged by hand has no real end.
  await query(
    `UPDATE task_time_entries SET checked_at = NOW(), minutes = COALESCE($2::int, minutes),
            ended_at = CASE WHEN $2::int IS NOT NULL AND source = 'timer' THEN started_at + make_interval(mins => $2::int) ELSE ended_at END
      WHERE id = $1`, [e.id, keep === true ? null : minutes]
  );
  const entry = toEntry((await query(`${ENTRY_SELECT} WHERE e.id = $1`, [e.id])).rows[0]);
  return res.json({ success: true, message: `${Math.floor(entry.minutes / 60)}h ${entry.minutes % 60}m saved.`, entry });
});

// DELETE /api/time/entries/:id : your own entry, or anyone's for leads.
router.delete('/entries/:id', async (req, res) => {
  const e = (await query('SELECT id, user_id FROM task_time_entries WHERE id = $1', [req.params.id])).rows[0];
  if (!e) return fail(res, 404, 'Time entry not found.');
  if (e.user_id !== req.user.id && !isLead(req.user)) return fail(res, 403, 'You can only remove your own time.');
  await query('DELETE FROM task_time_entries WHERE id = $1', [e.id]);
  return res.json({ success: true, message: 'Time entry removed.' });
});

// ---------- Owner: settings and the month ----------

const allSettings = async () => ({ hoursPerDay: await getHoursPerDay(), ...(await getTimerLimits()) });
const saveSetting = (key, value, user) => query(
  `INSERT INTO agency_settings (key, value, updated_by) VALUES ($1, $2::jsonb, $3)
   ON CONFLICT (workspace_id, key) DO UPDATE SET value = $2::jsonb, updated_by = $3, updated_at = NOW()`,
  [key, JSON.stringify(value), user.id]
);

router.get('/settings', async (req, res) => res.json({ success: true, ...(await allSettings()) }));

// PUT /api/time/settings  { hoursPerDay } and/or { dayEnd: "20:00", idleHours: 3 }

router.put('/settings', requireRole(['owner']), async (req, res) => {
  const { hoursPerDay, dayEnd, idleHours } = req.body || {};
  const timers = dayEnd !== undefined || idleHours !== undefined;
  const n = Number(hoursPerDay);
  if ((hoursPerDay !== undefined || !timers) && (!Number.isFinite(n) || n < 1 || n > 16 || Math.round(n * 2) !== n * 2)) {
    return fail(res, 400, 'Hours in a working day must be 1 to 16, in whole or half hours.');
  }
  if (dayEnd !== undefined && !isTime(dayEnd)) return fail(res, 400, 'Pick the time your working day ends.');
  if (idleHours !== undefined && !isIdleHours(idleHours)) {
    return fail(res, 400, 'Hours without activity must be 0.5 to 12, in whole or half hours.');
  }
  await stopForgotten(); // what is already over stops by the old limits
  if (hoursPerDay !== undefined) await saveSetting('work_hours_per_day', n, req.user);
  if (timers) {
    const now = await getTimerLimits();
    await saveSetting('timer_limits', { dayEnd: dayEnd ?? now.dayEnd, idleHours: idleHours ?? now.idleHours }, req.user);
  }
  return res.json({ success: true, message: 'Saved.', ...(await allSettings()) });
});

// GET /api/time/summary?month=YYYY-MM : hours and cost per member (owner).
router.get('/summary', requireRole(['owner']), async (req, res) => {
  const m = parseMonth(req.query.month || currentMonth());
  if (!m) return fail(res, 400, 'Month must look like 2026-12.');
  const costs = await monthCosts(m.month);
  const { rows } = await query(
    `SELECT e.user_id, u.name, SUM(e.minutes)::int AS minutes
       FROM task_time_entries e JOIN users u ON u.id = e.user_id
      WHERE e.minutes IS NOT NULL
        AND (e.started_at AT TIME ZONE $3) >= $1::date AND (e.started_at AT TIME ZONE $3) < $2::date
      GROUP BY e.user_id, u.name ORDER BY u.name`, [m.first, m.next, AGENCY_TZ]
  );
  return res.json({
    success: true,
    month: m.month,
    hoursPerDay: costs.hoursPerDay,
    workingDays: costs.workingDays,
    members: rows.map((r) => {
      const p = costs.members.get(r.user_id);
      return {
        userId: r.user_id, name: r.name, minutes: r.minutes, payType: p?.payType || null, hourlyCost: p?.hourly || 0,
        timeCost: p?.payType === 'salaried' ? round2((r.minutes / 60) * p.hourly) : 0
      };
    })
  });
});

module.exports = router;
