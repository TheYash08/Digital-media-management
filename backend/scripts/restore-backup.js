#!/usr/bin/env node
// Puts a backup into an EMPTY database, to test it or to recover.
//
//   npm run backup:restore -- 2026-12-24
//
// It asks for nothing and reads these settings (never type them in a chat):
//   RESTORE_DATABASE_URL   the empty database to fill. In Neon: open the project,
//                          Databases, New database (e.g. "restore_test"), and copy
//                          its connection string.
//   BACKUP_KEY, BACKUP_R2_BUCKET, BACKUP_R2_ACCESS_KEY_ID,
//   BACKUP_R2_SECRET_ACCESS_KEY, R2_ACCOUNT_ID   the same values as on Railway
// Instead of a date you can give a file you downloaded from the bucket.
//
// It refuses a database that already has tables, so it can't overwrite the live
// one. Point the site at the new database only after looking at it.
const fs = require('fs');
const os = require('os');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const BATCH = 500;
const BATCH_BYTES = 4 * 1024 * 1024;
const quote = (name) => `"${name.replace(/"/g, '""')}"`;

const restore = async ({ file, password, url, log = console.log }) => {
  // The app's own code connects through DATABASE_URL.
  process.env.DATABASE_URL = url;
  const { pool } = require('../src/db/pool');
  const { readBackup } = require('../src/services/backup');
  const { runner } = require('node-pg-migrate');
  const client = await pool.connect();
  const run = (sql, params) => client.query({ text: sql, values: params, query_timeout: 10 * 60 * 1000 });
  try {
    const { rows } = await run("SELECT COUNT(*)::int AS n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind = 'r'");
    if (rows[0].n) throw new Error('That database already has tables in it. Make a new, empty one.');
    await run('SET statement_timeout = 0');

    let keys = [];
    let current = null;
    let lines = [];
    let bytes = 0;
    const flush = async () => {
      if (!lines.length) return;
      const cols = current.columns.map(quote).join(', ');
      await run(`INSERT INTO ${quote(current.table)} (${cols}) SELECT ${cols} FROM json_populate_recordset(NULL::${quote(current.table)}, $1::json)`, [`[${lines.join(',')}]`]);
      lines = [];
      bytes = 0;
    };
    const { counts } = await readBackup(file, password, {
      // The tables as they were on that day. Newer migrations run afterwards, on the restored rows.
      onStart: async ({ migrations, at }) => {
        log(`Backup from ${at}. Making the tables (${migrations.length} migrations)...`);
        const ran = await runner({
          dbClient: client, dir: path.join(__dirname, '..', 'migrations'), migrationsTable: 'pgmigrations',
          direction: 'up', count: migrations.length, checkOrder: true, log: () => {}
        });
        if (ran.map((m) => m.name).join() !== migrations.join()) throw new Error('This code does not have the migrations the backup was made with. Use the newest version of the code.');
        // Links between tables are put back at the end, which also checks them all.
        keys = (await run(`SELECT conrelid::regclass::text AS t, quote_ident(conname) AS name, pg_get_constraintdef(oid) AS def
                             FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`)).rows;
        await run('BEGIN');
        for (const k of keys) await run(`ALTER TABLE ${k.t} DROP CONSTRAINT ${k.name}`);
        // Rows the migrations themselves add are in the backup too.
        const made = (await run("SELECT c.oid::regclass::text AS t FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'pgmigrations'")).rows;
        await run(`TRUNCATE ${made.map((m) => m.t).join(', ')}`);
      },
      onTable: async (table, columns) => { await flush(); current = { table, columns }; },
      onRow: async (table, line) => {
        lines.push(line);
        bytes += line.length;
        if (lines.length >= BATCH || bytes > BATCH_BYTES) await flush();
      }
    });
    await flush();
    log('Rows are in. Checking the links between them...');
    for (const k of keys) await run(`ALTER TABLE ${k.t} ADD CONSTRAINT ${k.name} ${k.def}`);
    for (const [table, n] of Object.entries(counts)) {
      const got = Number((await run(`SELECT COUNT(*) AS n FROM ${quote(table)}`)).rows[0].n);
      if (got !== n) throw new Error(`${table} has ${got} rows instead of ${n}.`);
    }
    await run('COMMIT');
    await runner({
      dbClient: client, dir: path.join(__dirname, '..', 'migrations'), migrationsTable: 'pgmigrations',
      direction: 'up', count: Infinity, checkOrder: true, log: () => {}
    });
    return counts;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
};

module.exports = { restore };

if (require.main === module) {
  (async () => {
    const what = process.argv[2] || '';
    const url = process.env.RESTORE_DATABASE_URL;
    if (!what) throw new Error('Say which backup: npm run backup:restore -- 2026-12-24');
    if (!url) throw new Error('Set RESTORE_DATABASE_URL to an empty database first.');
    if (url === process.env.DATABASE_URL) throw new Error('RESTORE_DATABASE_URL is the database in use. Make a new, empty one.');
    const password = process.env.BACKUP_KEY;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'velnox-restore-'));
    try {
      let file = path.resolve(what);
      if (/^\d{4}-\d{2}-\d{2}$/.test(what)) {
        // backup.js needs a DATABASE_URL to load; the restore one will do.
        process.env.DATABASE_URL = url;
        const backup = require('../src/services/backup');
        if (!backup.enabled()) throw new Error('The BACKUP_ settings are missing. Copy them from Railway into this terminal.');
        file = path.join(dir, 'copy');
        await backup.r2Store().get(`database/${what}.velnox`, file);
      }
      const counts = await restore({ file, password, url });
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      console.log(`Restored ${total} rows in ${Object.keys(counts).length} tables. Every count matches the backup.`);
      for (const t of ['workspaces', 'users', 'clients', 'tasks', 'review_items', 'files']) console.log(`  ${t}: ${counts[t]}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  })().catch((err) => { console.error(`Not restored: ${err.message}`); process.exitCode = 1; });
}
