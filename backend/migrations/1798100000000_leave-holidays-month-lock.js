// Leave requests and balances, the agency holiday calendar, weekly offs and
// the month lock.
//
// - agency_settings: small key/value settings. 'weekly_offs' is a JSON list of
//   weekdays (0 = Sunday ... 6 = Saturday) that aren't working days.
// - leave_allowances: days per year for each leave type the owner sets.
//   Unpaid leave has no allowance.
// - leave_requests: a member asks for days off; the owner or a Project Leader
//   approves or rejects. Approving writes 'leave' into attendance for each
//   working day, tagged with the type and the request.
// - holidays: agency holidays. They're shown as Holiday in attendance and
//   aren't working days.
// - month_locks: once the owner locks a month, its attendance, leave and
//   holidays can't change. Payroll is paid from locked months only.
// - payroll.working_days: working days used for that row's pro-rata deduction.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS agency_settings (
      key        TEXT PRIMARY KEY,
      value      JSONB NOT NULL,
      updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO agency_settings (key, value) VALUES ('weekly_offs', '[0]'::jsonb) ON CONFLICT (key) DO NOTHING;

    CREATE TABLE IF NOT EXISTS leave_allowances (
      leave_type    TEXT PRIMARY KEY CHECK (leave_type IN ('casual', 'sick', 'paid')),
      days_per_year NUMERIC(5,1) NOT NULL CHECK (days_per_year >= 0 AND days_per_year <= 366)
    );
    INSERT INTO leave_allowances (leave_type, days_per_year)
      VALUES ('casual', 12), ('sick', 12), ('paid', 15) ON CONFLICT (leave_type) DO NOTHING;

    CREATE TABLE IF NOT EXISTS leave_requests (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      leave_type    TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'paid', 'unpaid')),
      start_date    DATE NOT NULL,
      end_date      DATE NOT NULL,
      days          NUMERIC(5,1) NOT NULL,
      reason        TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
      decided_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
      decided_at    TIMESTAMPTZ,
      decision_note TEXT NOT NULL DEFAULT '',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (end_date >= start_date)
    );
    CREATE INDEX IF NOT EXISTS leave_requests_user_idx ON leave_requests (user_id, start_date);
    CREATE INDEX IF NOT EXISTS leave_requests_status_idx ON leave_requests (status);

    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS leave_type TEXT
      CHECK (leave_type IN ('casual', 'sick', 'paid', 'unpaid'));
    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS leave_request_id TEXT
      REFERENCES leave_requests(id) ON DELETE SET NULL;

    CREATE TABLE IF NOT EXISTS holidays (
      id         TEXT PRIMARY KEY,
      day        DATE NOT NULL UNIQUE,
      name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS month_locks (
      month     DATE PRIMARY KEY,
      locked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS working_days INT;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE payroll DROP COLUMN IF EXISTS working_days;
    DROP TABLE IF EXISTS month_locks;
    DROP TABLE IF EXISTS holidays;
    ALTER TABLE attendance DROP COLUMN IF EXISTS leave_request_id;
    ALTER TABLE attendance DROP COLUMN IF EXISTS leave_type;
    DROP TABLE IF EXISTS leave_requests;
    DROP TABLE IF EXISTS leave_allowances;
    DROP TABLE IF EXISTS agency_settings;
  `);
};
