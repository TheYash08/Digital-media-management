// Close this test file's database connections before the server stops.
afterAll(async () => {
  const { pool } = require('../src/db/pool');
  await pool.end().catch(() => {});
});
