// A nightly copy of the whole database, encrypted, in a bucket of its own.
//
//   BACKUP_R2_BUCKET              the bucket; not the one videos are in
//   BACKUP_R2_ACCESS_KEY_ID       an R2 token that can only reach that bucket
//   BACKUP_R2_SECRET_ACCESS_KEY
//   BACKUP_KEY                    a long password that encrypts the copies.
//                                 Without it a copy can't be opened by anyone.
//
// The worker (worker.js) makes one each night after 02:00 Indian time and tries
// again if it fails. Every copy is read back and counted before it is called
// done. Kept: 30 days, and the first of each month for a year.
//
// What a copy looks like: a line about the copy, then for every table a line with
// its name and columns followed by one line of JSON per row, and a last line with
// the counts. Lines that aren't rows start with "#". That is gzipped, then encrypted (AES-256-GCM).
// The tables themselves come from the migrations. See scripts/restore-backup.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { Readable, PassThrough } = require('stream');
const { StringDecoder } = require('string_decoder');
const { query, pool, asSystem } = require('../db/pool');

const MAGIC = Buffer.from('VELNOXB1');
const KEEP_DAYS = 30;
const KEEP_MONTHS = 12;
const MAX_ATTEMPTS = 4;
const START_HOUR = 2; // Indian time
// Not worth keeping: counters, half-finished sign-ins and links that expire in hours.
const SKIP = ['pgmigrations', 'rate_limits', 'oauth_states', 'account_tokens', 'backups'];

const quote = (name) => `"${name.replace(/"/g, '""')}"`;
const keyFrom = (password, salt) => crypto.scryptSync(password, salt, 32);
const checkKey = (key) => {
  if (!key || key.length < 24) throw new Error('BACKUP_KEY is missing or shorter than 24 characters.');
  return key;
};

// ---------- Making a copy ----------

// Yields the lines, all read inside one transaction, so the copy shows a single
// moment even while people keep working. Rows come in small batches: the size
// of the database doesn't matter to the worker's memory.
async function* dump(client, counts) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query('SET LOCAL statement_timeout = 0');
  const migrations = (await client.query('SELECT name FROM pgmigrations ORDER BY id')).rows.map((r) => r.name);
  yield `#${JSON.stringify({ velnox: 1, at: new Date().toISOString(), migrations })}\n`;
  const { rows: tables } = await client.query(`
    SELECT c.relname AS name,
           (SELECT json_agg(a.attname ORDER BY a.attnum) FROM pg_attribute a
             WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '') AS columns,
           EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.atttypid = 'bytea'::regtype) AS heavy
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`);
  for (const t of tables) {
    if (SKIP.includes(t.name)) continue;
    yield `#${JSON.stringify({ table: t.name, columns: t.columns })}\n`;
    counts[t.name] = 0;
    await client.query(`DECLARE rows_of NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS r FROM (SELECT ${t.columns.map(quote).join(', ')} FROM ${quote(t.name)}) t`);
    for (;;) {
      const { rows } = await client.query(`FETCH ${t.heavy ? 10 : 500} FROM rows_of`);
      if (!rows.length) break;
      counts[t.name] += rows.length;
      // Postgres writes line breaks inside text as \n, so a row is always one line.
      yield `${rows.map((r) => r.r).join('\n')}\n`;
    }
    await client.query('CLOSE rows_of');
  }
  yield `#${JSON.stringify({ end: true, counts })}\n`;
  await client.query('COMMIT');
}

const totalOf = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

// Writes the encrypted copy to `file`; returns how many rows each table had.
const writeBackup = async (file, password) => {
  checkKey(password);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFrom(password, salt), iv);
  const counts = {};
  // Its own connection: the pool's time limits are for web requests.
  const { Client } = require('pg');
  const client = new Client({ connectionString: pool.options.connectionString, stream: pool.options.stream, connectionTimeoutMillis: 20000, keepAlive: true });
  await client.connect();
  try {
    const out = fs.createWriteStream(file, { mode: 0o600 });
    out.write(Buffer.concat([MAGIC, salt, iv]));
    await pipeline(Readable.from(dump(client, counts)), zlib.createGzip({ level: 6 }), cipher, out);
    // The seal at the end shows whether even one byte was changed.
    await fs.promises.appendFile(file, cipher.getAuthTag());
  } finally {
    await client.end().catch(() => {});
  }
  return counts;
};

// ---------- Reading one ----------

// Splits on \n only. Node's own readline also splits on U+2028, which can sit
// inside pasted text.
async function* linesOf(stream) {
  const decoder = new StringDecoder('utf8');
  let rest = '';
  for await (const piece of stream) {
    const parts = (rest + decoder.write(piece)).split('\n');
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}

// Calls onTable(table, columns) and onRow(table, line). Fails on a wrong
// password, a changed file, or one that ends early.
const readBackup = async (file, password, { onStart = () => {}, onTable = () => {}, onRow = () => {} } = {}) => {
  checkKey(password);
  const { size } = await fs.promises.stat(file);
  const head = Buffer.alloc(36);
  const tag = Buffer.alloc(16);
  const fd = await fs.promises.open(file, 'r');
  try {
    if (size < 52) throw new Error('This is not a Velnox backup.');
    await fd.read(head, 0, 36, 0);
    await fd.read(tag, 0, 16, size - 16);
  } finally {
    await fd.close();
  }
  if (!head.subarray(0, 8).equals(MAGIC)) throw new Error('This is not a Velnox backup.');
  const key = keyFrom(password, head.subarray(8, 24));
  const open = () => {
    const d = crypto.createDecipheriv('aes-256-gcm', key, head.subarray(24, 36));
    d.setAuthTag(tag);
    return d;
  };
  const body = () => fs.createReadStream(file, { start: 36, end: size - 17 });
  // First the seal, over the whole file; only then is anything in it used.
  try {
    for await (const piece of body().pipe(open())) void piece;
  } catch {
    throw new Error('The backup could not be opened: the password is wrong or the file is damaged.');
  }

  const lines = new PassThrough();
  const flow = pipeline(body(), open(), zlib.createGunzip(), lines);
  flow.catch(() => {}); // reported below
  const counts = {};
  let info = null;
  let table = null;
  let promised = null; // the counts on the last line
  for await (const line of linesOf(lines)) {
    if (line[0] !== '#') {
      counts[table] += 1;
      await onRow(table, line);
      continue;
    }
    const note = JSON.parse(line.slice(1));
    if (!info) {
      info = note;
      if (info.velnox !== 1) throw new Error('This backup was made by a newer version.');
      await onStart(info);
    } else if (note.end) {
      promised = note.counts;
    } else {
      table = note.table;
      counts[table] = 0;
      await onTable(table, note.columns);
    }
  }
  await flow;
  if (!promised || JSON.stringify(promised) !== JSON.stringify(counts)) throw new Error('The backup is not complete.');
  return { info, counts };
};

// ---------- Where they are kept ----------

const settings = () => ({
  bucket: process.env.BACKUP_R2_BUCKET,
  accountId: process.env.BACKUP_R2_ACCOUNT_ID || process.env.R2_ACCOUNT_ID,
  accessKeyId: process.env.BACKUP_R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.BACKUP_R2_SECRET_ACCESS_KEY,
  key: process.env.BACKUP_KEY
});
const enabled = () => Object.values(settings()).every(Boolean);

const r2Store = () => {
  const s = settings();
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
  const s3 = new S3Client({
    region: 'auto', endpoint: `https://${s.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey }
  });
  return {
    put: async (name, file) => s3.send(new PutObjectCommand({
      Bucket: s.bucket, Key: name, Body: fs.createReadStream(file), ContentLength: (await fs.promises.stat(file)).size, ContentType: 'application/octet-stream'
    })),
    get: async (name, file) => pipeline((await s3.send(new GetObjectCommand({ Bucket: s.bucket, Key: name }))).Body, fs.createWriteStream(file, { mode: 0o600 })),
    remove: (name) => s3.send(new DeleteObjectCommand({ Bucket: s.bucket, Key: name }))
  };
};

// ---------- Every night ----------

const indian = (date) => new Date(date.getTime() + 5.5 * 3600 * 1000).toISOString();

// Makes today's copy when it is due. Returns 'done', 'failed' or null (not due).
// Several workers can run: the row for the day decides who makes it.
const runIfDue = async ({ now = new Date(), log = console.log, store = r2Store(), password = settings().key } = {}) => asSystem(async () => {
  const local = indian(now);
  if (Number(local.slice(11, 13)) < START_HOUR) return null;
  const day = local.slice(0, 10);
  const { rowCount } = await query(
    `INSERT INTO backups (day, status) VALUES ($1, 'running')
     ON CONFLICT (day) DO UPDATE SET status = 'running', attempts = backups.attempts + 1, started_at = NOW(), error = NULL
       WHERE backups.attempts < $2
         AND ((backups.status = 'failed' AND backups.started_at < NOW() - INTERVAL '15 minutes')
           OR (backups.status = 'running' AND backups.started_at < NOW() - INTERVAL '2 hours'))`, [day, MAX_ATTEMPTS]
  );
  if (!rowCount) return null;

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'velnox-backup-'));
  try {
    const file = path.join(dir, 'copy');
    const counts = await writeBackup(file, password);
    const name = `database/${day}.velnox`;
    await store.put(name, file);
    // Read back what is really in the bucket.
    const check = path.join(dir, 'check');
    await store.get(name, check);
    const back = await readBackup(check, password);
    if (JSON.stringify(back.counts) !== JSON.stringify(counts)) throw new Error('The stored copy differs from the database.');
    const { size } = await fs.promises.stat(file);
    await query("UPDATE backups SET status = 'done', storage_key = $2, bytes = $3, row_count = $4, finished_at = NOW() WHERE day = $1",
      [day, name, size, totalOf(counts)]);
    log(`[backup] ${day}: ${totalOf(counts)} rows, ${(size / 1024 / 1024).toFixed(1)} MB, stored and read back`);
    await removeOld(day, store).catch((err) => log(`[backup] could not remove old copies: ${err.message}`));
    return 'done';
  } catch (err) {
    await query("UPDATE backups SET status = 'failed', error = $2 WHERE day = $1", [day, String(err.message).slice(0, 500)]);
    log(`[backup] ${day} failed: ${err.message}`);
    return 'failed';
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

const removeOld = async (today, store) => {
  const { rows } = await query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, storage_key FROM backups
      WHERE day < $1::date - $2::int AND NOT (EXTRACT(DAY FROM day) = 1 AND day > $1::date - make_interval(months => $3))`,
    [today, KEEP_DAYS, KEEP_MONTHS]
  );
  for (const r of rows) {
    if (r.storage_key) await store.remove(r.storage_key);
    await query('DELETE FROM backups WHERE day = $1', [r.day]);
  }
};

// For the uptime monitor: once there has been a copy, a day and a half without
// a new one is a problem.
const health = () => asSystem(async () => {
  const { rows } = await query("SELECT MAX(finished_at) AS last FROM backups WHERE status = 'done'");
  const last = rows[0].last;
  if (!last) return { state: 'off', last: null };
  return { state: Date.now() - new Date(last).getTime() > 36 * 3600 * 1000 ? 'late' : 'ok', last };
});

module.exports = { enabled, settings, r2Store, writeBackup, readBackup, runIfDue, health, SKIP };
