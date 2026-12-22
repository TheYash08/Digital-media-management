// Attendance, salaries and payroll for the team; subscriptions, payments and
// costs for each client.
//
// - attendance: one row per person per day (the agency's calendar day).
//   Check-in/out times when they used the buttons; the owner or a Project
//   Leader can set the day's status by hand.
// - salaries: each member's monthly pay. payroll: one row per member per
//   month, worked out from attendance and adjustable before it's paid.
// - client_subscriptions: what a client pays the agency (a retainer or plan).
//   client_payments: money received. client_costs: money spent on a client
//   (freelancers, stock footage, ad spend, software...).
// Amounts are NUMERIC(12,2) in the subscription's or agency's currency.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS attendance (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day        DATE NOT NULL,
      status     TEXT NOT NULL DEFAULT 'present'
                   CHECK (status IN ('present', 'half_day', 'leave', 'absent', 'holiday')),
      check_in   TIMESTAMPTZ,
      check_out  TIMESTAMPTZ,
      note       TEXT NOT NULL DEFAULT '',
      marked_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, day)
    );
    CREATE INDEX IF NOT EXISTS attendance_day_idx ON attendance (day);

    CREATE TABLE IF NOT EXISTS salaries (
      user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      monthly_amount NUMERIC(12,2) NOT NULL CHECK (monthly_amount >= 0),
      currency       TEXT NOT NULL DEFAULT 'INR',
      updated_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS payroll (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      month        DATE NOT NULL,
      base_amount  NUMERIC(12,2) NOT NULL DEFAULT 0,
      days_in_month INT NOT NULL,
      absent_days  NUMERIC(5,1) NOT NULL DEFAULT 0,
      deduction    NUMERIC(12,2) NOT NULL DEFAULT 0,
      bonus        NUMERIC(12,2) NOT NULL DEFAULT 0,
      net_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
      currency     TEXT NOT NULL DEFAULT 'INR',
      status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
      paid_at      TIMESTAMPTZ,
      note         TEXT NOT NULL DEFAULT '',
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, month)
    );
    CREATE INDEX IF NOT EXISTS payroll_month_idx ON payroll (month);

    CREATE TABLE IF NOT EXISTS client_subscriptions (
      id                TEXT PRIMARY KEY,
      client_id         TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      plan_name         TEXT NOT NULL,
      amount            NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
      currency          TEXT NOT NULL DEFAULT 'INR',
      billing_cycle     TEXT NOT NULL DEFAULT 'monthly'
                          CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly', 'one_time')),
      start_date        DATE NOT NULL,
      next_billing_date DATE,
      status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
      notes             TEXT NOT NULL DEFAULT '',
      created_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS client_subscriptions_client_idx ON client_subscriptions (client_id);

    CREATE TABLE IF NOT EXISTS client_payments (
      id              TEXT PRIMARY KEY,
      client_id       TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      subscription_id TEXT REFERENCES client_subscriptions(id) ON DELETE SET NULL,
      amount          NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      currency        TEXT NOT NULL DEFAULT 'INR',
      paid_on         DATE NOT NULL,
      method          TEXT NOT NULL DEFAULT '',
      note            TEXT NOT NULL DEFAULT '',
      created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS client_payments_client_idx ON client_payments (client_id, paid_on);

    CREATE TABLE IF NOT EXISTS client_costs (
      id          TEXT PRIMARY KEY,
      client_id   TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      category    TEXT NOT NULL DEFAULT 'other'
                    CHECK (category IN ('freelancer', 'stock', 'ads', 'software', 'travel', 'equipment', 'other')),
      amount      NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      currency    TEXT NOT NULL DEFAULT 'INR',
      spent_on    DATE NOT NULL,
      created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS client_costs_client_idx ON client_costs (client_id, spent_on);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS client_costs;
    DROP TABLE IF EXISTS client_payments;
    DROP TABLE IF EXISTS client_subscriptions;
    DROP TABLE IF EXISTS payroll;
    DROP TABLE IF EXISTS salaries;
    DROP TABLE IF EXISTS attendance;
  `);
};
