// Forgot password, confirming an email address, and changing it.
//
// - users.email_verified_at: when the person showed the address is theirs.
//   Everyone who already has an account counts as confirmed.
// - account_tokens: the one-time links sent by email. Only the SHA-256 hash of
//   a link's token is stored, so the database alone can't be used to get into
//   an account. The app's own role can't read this table at all.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMPTZ;
    UPDATE users SET email_verified_at = created_at;

    CREATE TABLE account_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('reset', 'confirm', 'change')),
      email      TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX account_tokens_user_idx ON account_tokens (user_id, kind);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE account_tokens;
    ALTER TABLE users DROP COLUMN email_verified_at;
  `);
};
