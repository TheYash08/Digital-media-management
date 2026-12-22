// Time spent on tasks: a start/stop timer or time logged by hand.
//
// - task_time_entries: one row per stretch of work. ended_at NULL means the
//   timer is still running; each person has at most one running timer.
//   minutes is filled in when the timer stops (or given for a hand log).
// - agency_settings 'work_hours_per_day': the hours in a working day, used to
//   turn a monthly salary into an hourly cost (salary ÷ working days ÷ hours).
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS task_time_entries (
      id         TEXT PRIMARY KEY,
      task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      started_at TIMESTAMPTZ NOT NULL,
      ended_at   TIMESTAMPTZ,
      minutes    INT CHECK (minutes >= 0 AND minutes <= 1440),
      source     TEXT NOT NULL DEFAULT 'timer' CHECK (source IN ('timer', 'manual')),
      note       TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS task_time_task_idx ON task_time_entries (task_id);
    CREATE INDEX IF NOT EXISTS task_time_user_idx ON task_time_entries (user_id, started_at);
    CREATE UNIQUE INDEX IF NOT EXISTS task_time_one_running_idx ON task_time_entries (user_id) WHERE ended_at IS NULL;

    INSERT INTO agency_settings (key, value) VALUES ('work_hours_per_day', '8'::jsonb) ON CONFLICT (key) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM agency_settings WHERE key = 'work_hours_per_day';
    DROP TABLE IF EXISTS task_time_entries;
  `);
};
