// Sign-up as a Freelancer or an Agency owner, and invite links for team members.
//
// - users.account_type: 'freelancer' or 'agency' for people who signed up
//   themselves (they become owners). NULL for members who joined by invite and
//   for older accounts.
// - invites: an owner fills in a member's details and gets a one-time link.
//   Only the SHA-256 hash of the link's token is stored. A link expires after
//   7 days and works once; a new link for the same email replaces the old one.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type TEXT
      CHECK (account_type IN ('freelancer', 'agency'));

    CREATE TABLE IF NOT EXISTS invites (
      id          TEXT PRIMARY KEY,
      token_hash  TEXT NOT NULL UNIQUE,
      name        TEXT NOT NULL,
      email       TEXT NOT NULL,
      role        TEXT NOT NULL CHECK (role IN ('manager', 'employee')),
      department  TEXT,
      title       TEXT,
      manager_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
      invited_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
      expires_at  TIMESTAMPTZ NOT NULL,
      accepted_at TIMESTAMPTZ,
      revoked_at  TIMESTAMPTZ,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS invites_invited_by_idx ON invites (invited_by);
    CREATE UNIQUE INDEX IF NOT EXISTS invites_open_email_idx ON invites (LOWER(email))
      WHERE accepted_at IS NULL AND revoked_at IS NULL;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS invites;
    ALTER TABLE users DROP COLUMN IF EXISTS account_type;
  `);
};
