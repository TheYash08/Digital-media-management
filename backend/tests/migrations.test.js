// The live database already has every table but no migration history. The
// baseline must apply on top of that without changing or losing anything.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { execFileSync } = require('child_process');

const baseUrl = new URL(process.env.DATABASE_URL);
const urlFor = (db) => { const u = new URL(baseUrl); u.pathname = `/${db}`; return u.toString(); };
const DB = `velnox_mig_${Date.now()}`;

let admin;
beforeAll(async () => {
  admin = new Client({ connectionString: urlFor('postgres') });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${DB} ENCODING 'UTF8' TEMPLATE template0`);
});
afterAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.end();
});

// The real command, as run against live (its package can't be loaded inside Jest).
const run = (...args) => execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'migrate.js'), ...args], {
  env: { ...process.env, DATABASE_URL: urlFor(DB) }, encoding: 'utf8'
});

test('the baseline applies on a database that already has the tables, and keeps its data', async () => {
  const client = new Client({ connectionString: urlFor(DB) });
  await client.connect();
  try {
    // Today's live state: the schema applied by hand, with data, no history.
    await client.query(fs.readFileSync(path.join(__dirname, '..', 'migrations', 'sql', '0001_baseline.sql'), 'utf8'));
    await client.query("INSERT INTO users (id, name, email, password_hash, role) VALUES ('u1', 'Kept', 'kept@example.test', 'x', 'owner')");

    // Every migration runs once, in order, starting with the baseline.
    const all = fs.readdirSync(path.join(__dirname, '..', 'migrations'))
      .filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, '')).sort();
    expect(all[0]).toBe('1797600000000_baseline');
    expect(run()).toContain('Would run'); // a dry run changes nothing
    expect((await client.query("SELECT to_regclass('workspaces') AS t")).rows[0].t).toBeNull();
    run('--apply');
    expect(run('--apply')).toContain('Already up to date'); // recorded, so it doesn't run twice

    const { rows } = await client.query("SELECT name FROM users WHERE id = 'u1'");
    expect(rows[0].name).toBe('Kept');
    // Everything that was there stays together, in the main workspace.
    expect((await client.query("SELECT workspace_id FROM users WHERE id = 'u1'")).rows[0].workspace_id).toBe('ws_main');
    const history = await client.query('SELECT name FROM pgmigrations');
    expect(history.rows.map((r) => r.name)).toEqual(all);
  } finally {
    await client.end();
  }
});
