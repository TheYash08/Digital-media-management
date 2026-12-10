const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is missing. Add your Neon (Postgres) connection string to backend/.env. ' +
    'See backend/.env.example.'
  );
}

// Neon connection strings use sslmode=require. The pg driver already treats that as
// full certificate verification; say so explicitly so the behaviour is stable across
// driver versions (and the driver's deprecation notice goes away).
const normalizeConnectionString = (raw) => {
  const url = new URL(raw);
  const mode = url.searchParams.get('sslmode');
  if (mode && ['require', 'prefer', 'verify-ca'].includes(mode)) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.toString();
};

// A small pool: on Vercel each serverless instance keeps its own pool, and Neon's
// pooled endpoint (the "-pooler" host) multiplexes them on the database side.
const pool = new Pool({
  connectionString: normalizeConnectionString(process.env.DATABASE_URL),
  max: Number(process.env.PG_POOL_MAX || 5),
  // Keep connections across requests on a warm instance; reconnecting to Neon
  // costs a TLS handshake each time.
  idleTimeoutMillis: 60000,
  connectionTimeoutMillis: 15000,
  keepAlive: true
});

pool.on('error', (err) => {
  console.error('Postgres pool error:', err.message);
});

// Network-level failures (DNS hiccup, dropped or stale connection, database
// waking up) are worth one retry; SQL errors are not.
const TRANSIENT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', '57P01', '57P03']);
const isTransient = (err) =>
  TRANSIENT_CODES.has(err.code) || /Connection terminated|timeout exceeded when trying to connect/i.test(err.message);

const query = async (text, params) => {
  try {
    return await pool.query(text, params);
  } catch (err) {
    if (!isTransient(err)) throw err;
    console.warn('Retrying query after transient database error:', err.code || err.message);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return pool.query(text, params);
  }
};

// Runs fn(client) inside BEGIN/COMMIT; rolls back if fn throws.
const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { pool, query, withTransaction };
