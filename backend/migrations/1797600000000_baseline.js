// Baseline: the whole schema as it stood before migrations were introduced
// (it was backend/src/db/schema.sql). Every statement is idempotent, so on a
// database that already has these tables it changes nothing and just records
// that the baseline is in place. New changes go in new migration files.
const fs = require('fs');
const path = require('path');

exports.up = (pgm) => {
  pgm.sql(fs.readFileSync(path.join(__dirname, 'sql', '0001_baseline.sql'), 'utf8'));
};

exports.down = () => {
  throw new Error('The baseline migration cannot be undone.');
};
