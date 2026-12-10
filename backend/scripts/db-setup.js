#!/usr/bin/env node
// Creates the database tables and loads data into them.
//
//   npm run db:setup                      tables + built-in demo data
//   npm run db:setup -- --from data.json  tables + data from an old data.json export
//   npm run db:setup -- --schema-only     tables only, leave existing data alone
//
// Loading data REPLACES everything currently in the database.

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { pool } = require('../src/db/pool');
const db = require('../src/services/db');

const args = process.argv.slice(2);
const schemaOnly = args.includes('--schema-only');
const fromIndex = args.indexOf('--from');
const fromPath = fromIndex !== -1 ? args[fromIndex + 1] : null;

(async () => {
  try {
    const schema = fs.readFileSync(path.join(__dirname, '..', 'src', 'db', 'schema.sql'), 'utf8');
    await pool.query(schema);
    console.log('Tables are ready.');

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
