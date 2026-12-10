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
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 15000
});

pool.on('error', (err) => {
  console.error('Postgres pool error:', err.message);
});

const query = (text, params) => pool.query(text, params);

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
