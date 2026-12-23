// Stops timers people forgot: at the end of the working day, or after hours
// with nothing happening in the app, whichever comes first.
//
// There is no background job. stopForgotten() runs before anything reads or
// changes time, and stops each timer at the moment it should have stopped, so
// the result is the same as if a clock had been watching.
const { query } = require('../db/pool');
const { AGENCY_TZ } = require('./money');

const DEFAULTS = { dayEnd: '20:00', idleHours: 3 };
const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isIdleHours = (n) => Number.isFinite(n) && n >= 0.5 && n <= 12 && Number.isInteger(n * 2);

const getTimerLimits = async () => {
  const v = (await query("SELECT value FROM agency_settings WHERE key = 'timer_limits'")).rows[0]?.value || {};
  return {
    dayEnd: isTime(v.dayEnd) ? v.dayEnd : DEFAULTS.dayEnd,
    idleHours: isIdleHours(v.idleHours) ? v.idleHours : DEFAULTS.idleHours
  };
};

// Everyone's running timers in this workspace. A timer started after the end
// of the day runs until the end of the next one.
const stopForgotten = async () => {
  const running = await query('SELECT 1 FROM task_time_entries WHERE ended_at IS NULL LIMIT 1');
  if (!running.rowCount) return;
  const { dayEnd, idleHours } = await getTimerLimits();
  await query(
    `UPDATE task_time_entries e
        SET ended_at = LEAST(c.day_end, c.idle),
            minutes = GREATEST(1, LEAST(1440, ROUND(EXTRACT(EPOCH FROM LEAST(c.day_end, c.idle) - e.started_at) / 60)))::int,
            auto_stopped = CASE WHEN c.day_end <= c.idle THEN 'day_end' ELSE 'idle' END
       FROM (SELECT r.id, GREATEST(r.started_at, r.last_active_at) + make_interval(mins => $3::int) AS idle,
                    (d.today_end + CASE WHEN d.today_end <= r.started_at AT TIME ZONE $1 THEN INTERVAL '1 day' ELSE INTERVAL '0' END) AT TIME ZONE $1 AS day_end
               FROM task_time_entries r
              CROSS JOIN LATERAL (SELECT (r.started_at AT TIME ZONE $1)::date + $2::time AS today_end) d
              WHERE r.ended_at IS NULL) c
      WHERE e.id = c.id AND e.ended_at IS NULL AND LEAST(c.day_end, c.idle) <= NOW()`,
    [AGENCY_TZ, dayEnd, Math.round(idleHours * 60)]
  );
};

module.exports = { stopForgotten, getTimerLimits, isTime, isIdleHours };
