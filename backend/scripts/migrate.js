#!/usr/bin/env node
// Applies database migrations (backend/migrations), in order, once each.
//
//   npm run migrate                    show what would run (dry run)
//   npm run migrate -- --apply         apply pending migrations
//   npm run migrate -- --down --apply  undo the last migration
//
// A remote database (anything but localhost) needs --apply on purpose, and
// the live (production) database is meant to be migrated only after the same
// migration has passed on the staging branch.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { runner } = require('node-pg-migrate');
const { pool } = require('../src/db/pool');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const down = args.includes('--down');

const isLocal = () => {
  try {
    return ['localhost', '127.0.0.1', '::1'].includes(new URL(process.env.DATABASE_URL).hostname);
  } catch {
    return false;
  }
};

const migrate = async ({ dryRun = !apply, direction = down ? 'down' : 'up', log = console.log } = {}) => {
  const client = await pool.connect();
  try {
    return await runner({
      dbClient: client,
      dir: path.join(__dirname, '..', 'migrations'),
      migrationsTable: 'pgmigrations',
      direction,
      count: direction === 'down' ? 1 : Infinity,
      dryRun,
      checkOrder: true,
      log,
      logger: { info: log, warn: log, error: log, debug: () => {} }
    });
  } finally {
    client.release();
  }
};

module.exports = { migrate };

if (require.main === module) {
  (async () => {
    console.log(`Database: ${isLocal() ? 'local' : 'remote'}. ${apply ? 'Applying' : 'Dry run (add --apply to change the database)'}.`);
    const ran = await migrate();
    console.log(ran.length ? `${apply ? 'Ran' : 'Would run'}: ${ran.map((m) => m.name).join(', ')}` : 'Already up to date.');
  })()
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
