// When someone changes their password, sign-ins made before that stop working
// (a stolen or forgotten session can't carry on). The auth check compares a
// token's issue time with this column.
exports.up = (pgm) => {
  pgm.sql('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ');
};

exports.down = (pgm) => {
  pgm.sql('ALTER TABLE users DROP COLUMN IF EXISTS password_changed_at');
};
