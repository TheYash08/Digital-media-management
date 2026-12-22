// The agency's own expenses, not tied to a client: rent, software, internet,
// equipment, utilities and so on.
//
// - recurring_expenses: set up once (e.g. rent, monthly). Each month's entry is
//   created from it automatically the first time that month is looked at.
// - agency_expenses: one row per expense. recurring_id/month mark an entry
//   made from a repeating expense (one per month). Removing such an entry
//   only marks it skipped, so it isn't made again for that month.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS recurring_expenses (
      id           TEXT PRIMARY KEY,
      description  TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
      category     TEXT NOT NULL DEFAULT 'other'
                     CHECK (category IN ('rent', 'software', 'internet', 'equipment', 'utilities', 'marketing', 'other')),
      amount       NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      currency     TEXT NOT NULL DEFAULT 'INR',
      day_of_month INT NOT NULL DEFAULT 1 CHECK (day_of_month BETWEEN 1 AND 28),
      start_month  DATE NOT NULL,
      end_month    DATE,
      active       BOOLEAN NOT NULL DEFAULT TRUE,
      created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS agency_expenses (
      id           TEXT PRIMARY KEY,
      description  TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
      category     TEXT NOT NULL DEFAULT 'other'
                     CHECK (category IN ('rent', 'software', 'internet', 'equipment', 'utilities', 'marketing', 'other')),
      amount       NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
      currency     TEXT NOT NULL DEFAULT 'INR',
      spent_on     DATE NOT NULL,
      recurring_id TEXT REFERENCES recurring_expenses(id) ON DELETE SET NULL,
      month        DATE,
      skipped      BOOLEAN NOT NULL DEFAULT FALSE,
      created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS agency_expenses_spent_idx ON agency_expenses (spent_on);
    CREATE UNIQUE INDEX IF NOT EXISTS agency_expenses_recurring_month_idx
      ON agency_expenses (recurring_id, month) WHERE recurring_id IS NOT NULL;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS agency_expenses;
    DROP TABLE IF EXISTS recurring_expenses;
  `);
};
