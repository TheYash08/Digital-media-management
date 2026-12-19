#!/usr/bin/env node
// Creates the database tables and loads data into them.
//
//   npm run db:setup                      tables + built-in demo data
//   npm run db:setup -- --from data.json  tables + data from an old data.json export
//   npm run db:setup -- --schema-only     tables only (runs the migrations), keeps data
//
// For local demo databases only. Loading data REPLACES everything currently in
// the database, so it refuses to run in production, and on any database that
// isn't on this computer it also needs --wipe-remote.

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { pool } = require('../src/db/pool');
const db = require('../src/services/db');
const { migrate } = require('./migrate');

const args = process.argv.slice(2);
const schemaOnly = args.includes('--schema-only');
const fromIndex = args.indexOf('--from');
const fromPath = fromIndex !== -1 ? args[fromIndex + 1] : null;

const isLocal = () => {
  try {
    return ['localhost', '127.0.0.1', '::1'].includes(new URL(process.env.DATABASE_URL).hostname);
  } catch {
    return false;
  }
};

if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
  console.error('db:setup is for local demo databases and does not run in production. Use `npm run migrate` instead.');
  process.exit(1);
}
if (!schemaOnly && !isLocal() && !args.includes('--wipe-remote')) {
  console.error('This would DELETE all data in a database that is not on this computer.');
  console.error('Use --schema-only to only update tables, or add --wipe-remote if you really mean to replace everything.');
  process.exit(1);
}

(async () => {
  try {
    const ran = await migrate({ dryRun: false, direction: 'up', log: () => {} });
    console.log(ran.length ? `Tables are ready (ran ${ran.map((m) => m.name).join(', ')}).` : 'Tables are ready.');

    if (schemaOnly) return;

    let dataset;
    if (fromPath) {
      const resolved = path.resolve(process.cwd(), fromPath);
      dataset = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      console.log(`Loading data from ${resolved} ...`);
    } else {
      console.log('Loading built-in demo data ...');
    }

    const counts = await db.seed(dataset);
    console.log(`Loaded ${counts.users} users, ${counts.tasks} tasks, ${counts.notifications} notifications.`);
  } catch (err) {
    console.error('Database setup failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
