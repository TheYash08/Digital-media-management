// Freelance per-piece pay, advances and reimbursements, and payslips.
//
// - salaries.pay_type: 'salaried' (monthly salary, attendance deductions) or
//   'freelance' (paid per finished task). salaries.rates: the freelancer's
//   rate per task type, e.g. {"video_editing": 1500}.
// - tasks.payout_rate: a rate for this one task that replaces the type rate.
// - payroll: pay_type, pieces and piece_amount for freelancers; pieces_detail
//   keeps the tasks that were counted, for the payslip.
// - payroll_adjustments: lines on a payroll row. An advance (paid earlier) is
//   taken off; a reimbursement (money the member spent for work) is added.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE salaries ADD COLUMN IF NOT EXISTS pay_type TEXT NOT NULL DEFAULT 'salaried'
      CHECK (pay_type IN ('salaried', 'freelance'));
    ALTER TABLE salaries ADD COLUMN IF NOT EXISTS rates JSONB NOT NULL DEFAULT '{}'::jsonb;

    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS payout_rate NUMERIC(12,2) CHECK (payout_rate >= 0);

    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS pay_type TEXT NOT NULL DEFAULT 'salaried';
    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS pieces INT NOT NULL DEFAULT 0;
    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS piece_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS pieces_detail JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS advances NUMERIC(12,2) NOT NULL DEFAULT 0;
    ALTER TABLE payroll ADD COLUMN IF NOT EXISTS reimbursements NUMERIC(12,2) NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS payroll_adjustments (
      id          TEXT PRIMARY KEY,
      payroll_id  TEXT NOT NULL REFERENCES payroll(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('advance', 'reimbursement')),
      description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
      amount      NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS payroll_adjustments_row_idx ON payroll_adjustments (payroll_id);

    INSERT INTO agency_settings (key, value) VALUES ('payslip', '{"agencyName": "", "agencyAddress": ""}'::jsonb)
      ON CONFLICT (key) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM agency_settings WHERE key = 'payslip';
    DROP TABLE IF EXISTS payroll_adjustments;
    ALTER TABLE payroll DROP COLUMN IF EXISTS reimbursements;
    ALTER TABLE payroll DROP COLUMN IF EXISTS advances;
    ALTER TABLE payroll DROP COLUMN IF EXISTS pieces_detail;
    ALTER TABLE payroll DROP COLUMN IF EXISTS piece_amount;
    ALTER TABLE payroll DROP COLUMN IF EXISTS pieces;
    ALTER TABLE payroll DROP COLUMN IF EXISTS pay_type;
    ALTER TABLE tasks DROP COLUMN IF EXISTS payout_rate;
    ALTER TABLE salaries DROP COLUMN IF EXISTS rates;
    ALTER TABLE salaries DROP COLUMN IF EXISTS pay_type;
  `);
};
