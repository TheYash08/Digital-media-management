#!/usr/bin/env node
// Runs the backend against a Postgres on this computer instead of Neon:
//
//   npm run dev:local
//
// Pages load instantly even on slow Wi-Fi, and nothing you do touches a shared
// database. The first run creates backend/.localdb and loads the demo data;
// later runs keep whatever you changed. Delete backend/.localdb to start over.

const fs = require('fs');
const path = require('path');

// LOCAL_PG_DIR and LOCAL_PG_PORT let a second copy run beside this one.
const DIR = process.env.LOCAL_PG_DIR || path.join(__dirname, '..', '.localdb');
const PORT = Number(process.env.LOCAL_PG_PORT || 54329);
const URL = `postgresql://postgres:velnox-local@localhost:${PORT}/velnox`;

(async () => {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const fresh = !fs.existsSync(path.join(DIR, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({
    databaseDir: DIR, user: 'postgres', password: 'velnox-local', port: PORT, persistent: true,
    onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C']
  });
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) await pg.createDatabase('velnox');

  const stop = async () => {
    await pg.stop().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  // Set before anything loads .env, so this database wins over the one there.
  process.env.DATABASE_URL = URL;
  const { migrate } = require('./migrate');
  await migrate({ dryRun: false, direction: 'up', log: () => {} });
  if (fresh) {
    await require('../src/services/db').seed();
    console.log('Local database created with the demo data.');
  }
  console.log(`Using the local database on port ${PORT} (${path.relative(process.cwd(), DIR)}).`);
  require('../server');
})().catch((err) => {
  console.error('Could not start the local database:', err.message);
  process.exit(1);
});
