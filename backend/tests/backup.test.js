// The nightly copy: make one, put it into an empty database, compare every row.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { Client } = require('pg');
const { app, request } = require('./helpers');
const { pool } = require('../src/db/pool');
const backup = require('../src/services/backup');

const KEY = 'a-long-test-password-for-backups';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'velnox-bk-'));
const urlFor = (db) => { const u = new URL(process.env.DATABASE_URL); u.pathname = `/${db}`; return u.toString(); };
const DB = `velnox_restore_${Date.now()}`;
let admin;
beforeAll(async () => {
  admin = new Client({ connectionString: urlFor('postgres') });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${DB} ENCODING 'UTF8' TEMPLATE template0`);
});
afterAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.end();
  fs.rmSync(dir, { recursive: true, force: true });
});

const contents = async (url) => {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const out = {};
    const { rows } = await c.query("SELECT relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND relkind = 'r' ORDER BY 1");
    for (const { t } of rows) {
      if (backup.SKIP.includes(t)) continue;
      out[t] = (await c.query(`SELECT to_jsonb(x)::text AS r FROM ${t} x ORDER BY 1`)).rows.map((r) => r.r);
    }
    const links = (await c.query("SELECT conrelid::regclass::text || ' ' || pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE contype = 'f' ORDER BY 1")).rows.map((r) => r.d);
    return { out, links };
  } finally { await c.end(); }
};
const restore = (file, url, key = KEY) => execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'restore-backup.js'), file], {
  env: { ...process.env, RESTORE_DATABASE_URL: url, BACKUP_KEY: key }, encoding: 'utf8', stdio: 'pipe'
});

test('a copy put into an empty database has every row, exactly', async () => {
  // Things that are easy to break: line breaks, odd characters, pictures, big text, links to rows of the same table.
  await pool.query("UPDATE tasks SET description = $1 WHERE id = (SELECT id FROM tasks ORDER BY id LIMIT 1)",
    [`line one\nline two\r\n"quotes" \\ back\u2028slash दिसंबर 🎬 #{"table":"users"} ${'x'.repeat(20000)}`]);
  await pool.query(`INSERT INTO user_photos (user_id, workspace_id, id, type, data) VALUES ('user_owner_01', 'ws_main', 'p1', 'image/png', $1)`, [Buffer.from([...Array(256).keys()])]);
  await pool.query(`INSERT INTO file_folders (id, workspace_id, parent_id, name) VALUES ('a_child', 'ws_main', NULL, 'Child'), ('z_parent', 'ws_main', NULL, 'Parent')`);
  await pool.query(`UPDATE file_folders SET parent_id = 'z_parent' WHERE id = 'a_child'`);
  await pool.query(`INSERT INTO tasks (id, workspace_id, title, type, deadline) SELECT 'bulk_' || g, 'ws_main', 'Task ' || g, 'video_editing', NOW() FROM generate_series(1, 1200) g`);

  const file = path.join(dir, 'copy');
  const counts = await backup.writeBackup(file, KEY);
  expect(counts.tasks).toBeGreaterThan(1200);
  expect(fs.readFileSync(file).includes('Obsidian')).toBe(false); // nothing readable in it

  const said = restore(file, urlFor(DB));
  expect(said).toContain('Every count matches');
  const [before, after] = [await contents(process.env.DATABASE_URL), await contents(urlFor(DB))];
  expect(after.out).toEqual(before.out);
  expect(after.links).toEqual(before.links);
  // It never writes over a database that has something in it.
  expect(() => restore(file, urlFor(DB))).toThrow(/already has tables/);
}, 90000);

test('a wrong password, a changed file and half a file are refused', async () => {
  const file = path.join(dir, 'copy');
  await expect(backup.readBackup(file, 'another-password-altogether')).rejects.toThrow(/password is wrong or the file is damaged/);
  const bytes = fs.readFileSync(file);
  const bad = path.join(dir, 'bad');
  bytes[Math.floor(bytes.length / 2)] ^= 1;
  fs.writeFileSync(bad, bytes);
  await expect(backup.readBackup(bad, KEY)).rejects.toThrow(/damaged/);
  fs.writeFileSync(bad, bytes.subarray(0, 5000));
  await expect(backup.readBackup(bad, KEY)).rejects.toThrow(/damaged/);
  fs.writeFileSync(bad, 'hello');
  await expect(backup.readBackup(bad, KEY)).rejects.toThrow(/not a Velnox backup/);
  await expect(backup.writeBackup(bad, 'short')).rejects.toThrow(/BACKUP_KEY/);
});

test('one a night, tried again after a failure, and old ones go', async () => {
  const kept = new Map();
  const store = {
    broken: false,
    put: async (name, f) => { if (store.broken) throw new Error('bucket is away'); kept.set(name, fs.readFileSync(f)); },
    get: async (name, f) => fs.writeFileSync(f, kept.get(name)),
    remove: async (name) => { kept.delete(name); }
  };
  const opts = (iso) => ({ now: new Date(iso), store, password: KEY, log: () => {} });
  expect((await request(app).get('/api/health?backup=1')).body.status).toBe('backup-off');

  expect(await backup.runIfDue(opts('2026-12-23T20:00:00Z'))).toBeNull(); // 01:30 in India
  store.broken = true;
  expect(await backup.runIfDue(opts('2026-12-23T21:00:00Z'))).toBe('failed');
  store.broken = false;
  expect(await backup.runIfDue(opts('2026-12-23T21:01:00Z'))).toBeNull(); // waits a little first
  await pool.query("UPDATE backups SET started_at = NOW() - INTERVAL '20 minutes'");
  // Two workers at the same moment: one makes it.
  expect((await Promise.all([backup.runIfDue(opts('2026-12-23T21:20:00Z')), backup.runIfDue(opts('2026-12-23T21:20:00Z'))])).filter(Boolean)).toEqual(['done']);
  expect([...kept.keys()]).toEqual(['database/2026-12-24.velnox']);
  expect(await backup.runIfDue(opts('2026-12-24T10:00:00Z'))).toBeNull();

  for (const day of ['2025-11-01', '2026-02-01', '2026-02-02', '2026-11-23', '2026-11-30']) {
    kept.set(`database/${day}.velnox`, 'x');
    await pool.query("INSERT INTO backups (day, status, storage_key, finished_at) VALUES ($1, 'done', $2, NOW())", [day, `database/${day}.velnox`]);
  }
  expect(await backup.runIfDue(opts('2026-12-24T21:00:00Z'))).toBe('done');
  expect([...kept.keys()].sort().map((k) => k.slice(9, 19))).toEqual(['2026-02-01', '2026-11-30', '2026-12-24', '2026-12-25']);

  expect((await request(app).get('/api/health?backup=1')).status).toBe(200);
  await pool.query("UPDATE backups SET finished_at = NOW() - INTERVAL '40 hours'");
  const late = await request(app).get('/api/health?backup=1');
  expect([late.status, late.body.status]).toEqual([503, 'backup-late']);
}, 60000);
