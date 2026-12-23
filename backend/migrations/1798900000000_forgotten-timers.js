// Forgotten timers (services/timers.js stops them):
//
// - last_active_at: when the person last did something in the app while this
//   timer ran (NULL: not since they started it).
// - auto_stopped: why the timer was stopped for them. 'day_end' = the working
//   day was over, 'idle' = nothing happened in the app for too long.
// - checked_at: when they answered "keep it, or set the real time?".
// - agency_settings 'timer_limits' {"dayEnd": "20:00", "idleHours": 3}: both
//   limits. Those are the defaults until an owner saves their own.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE task_time_entries
      ADD COLUMN last_active_at TIMESTAMPTZ,
      ADD COLUMN auto_stopped   TEXT CHECK (auto_stopped IN ('day_end', 'idle')),
      ADD COLUMN checked_at     TIMESTAMPTZ;
    CREATE INDEX task_time_unchecked_idx ON task_time_entries (user_id) WHERE auto_stopped IS NOT NULL AND checked_at IS NULL;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM agency_settings WHERE key = 'timer_limits';
    ALTER TABLE task_time_entries DROP COLUMN last_active_at, DROP COLUMN auto_stopped, DROP COLUMN checked_at;
  `);
};
