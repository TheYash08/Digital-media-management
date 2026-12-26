// Starts a private Postgres for the test run, applies the migrations and loads
// the demo data. Its address is written to a temp file that tests/env.js reads.
const fs = require('fs');
const os = require('os');
const path = require('path');

// One file per run, so parts of the suite can run side by side:
//   npx jest --runInBand --shard=1/3
const INFO = path.join(os.tmpdir(), `velnox-test-db-${process.pid}.json`);

const freePort = () => new Promise((resolve, reject) => {
  const server = require('net').createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

module.exports = async () => {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'velnox-pg-'));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir, user: 'postgres', password: 'velnox-test', port, persistent: false, onLog: () => {},
    initdbFlags: ['--encoding=UTF8', '--locale=C']
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('velnox_test');
  const url = `postgresql://postgres:velnox-test@localhost:${port}/velnox_test`;
  fs.writeFileSync(INFO, JSON.stringify({ url, dir }));
  process.env.VELNOX_TEST_DB_INFO = INFO;
  globalThis.__VELNOX_PG__ = pg;

  // Schema + demo data, using the app's own code.
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = process.env.JWT_SECRET_TEST || 'velnox-test-secret-only-for-local-tests-0123456789';
  const { migrate } = require('../scripts/migrate');
  const { pool } = require('../src/db/pool');
  const db = require('../src/services/db');
  await migrate({ dryRun: false, direction: 'up', log: () => {} });
  await db.seed();
  await pool.end();
};
