const { AsyncLocalStorage } = require('async_hooks');
const { Pool } = require('pg');
const dns = require('dns');
const net = require('net');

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

// Some networks (college and office Wi-Fi) run DNS servers that refuse to look up
// the Neon host while the rest of the internet works. On your own computer, fall
// back to public DNS when that happens. The connection still goes to the same
// hostname over TLS with full certificate checks; only the address lookup changes.
const FALLBACK_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EREFUSED', 'ESERVFAIL']);
const publicResolver = new dns.Resolver();
publicResolver.setServers(['1.1.1.1', '8.8.8.8']);

const lookupWithFallback = (hostname, options, callback) => {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, options, (err, address, family) => {
    if (!err || !FALLBACK_CODES.has(err.code)) return callback(err, address, family);
    publicResolver.resolve4(hostname, (err2, addresses) => {
      if (err2 || !addresses?.length) return callback(err);
      if (!fallbackLogged) {
        fallbackLogged = true;
        console.warn(`This network's DNS could not find ${hostname}; using public DNS instead.`);
      }
      if (options?.all) return callback(null, addresses.map((a) => ({ address: a, family: 4 })));
      return callback(null, addresses[0], 4);
    });
  });
};
let fallbackLogged = false;

// pg calls socket.connect(port, host); add the fallback lookup to that call.
const socketWithFallbackDns = () => {
  const socket = new net.Socket();
  const connect = socket.connect.bind(socket);
  socket.connect = (port, host) => connect({ port, host, lookup: lookupWithFallback });
  return socket;
};

// A small pool: on Vercel each serverless instance keeps its own pool, and Neon's
// pooled endpoint (the "-pooler" host) multiplexes them on the database side.
const pool = new Pool({
  connectionString: normalizeConnectionString(process.env.DATABASE_URL),
  ...(process.env.VERCEL ? {} : { stream: socketWithFallbackDns }),
  max: Number(process.env.PG_POOL_MAX || 5),
  // Keep connections across requests on a warm instance; reconnecting to Neon
  // costs a TLS handshake each time.
  // Off Vercel (your own Wi-Fi), routers silently drop idle connections, so
  // keep idle ones briefly there.
  idleTimeoutMillis: process.env.VERCEL ? 60000 : 15000,
  connectionTimeoutMillis: 10000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  // A connection that died without closing would otherwise hang its query (and
  // every request queued behind it) forever. After this long the query fails,
  // the pool throws that connection away, and reads are retried on a fresh one.
  query_timeout: Number(process.env.PG_QUERY_TIMEOUT_MS || 12000),
  statement_timeout: 10000
});

pool.on('error', (err) => {
  console.error('Postgres pool error:', err.message);
});

// Network-level failures (DNS hiccup, dropped or stale connection, database
// waking up) are worth one retry; SQL errors are not.
const TRANSIENT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', '57P01', '57P03']);
const isTransient = (err) =>
  TRANSIENT_CODES.has(err.code) || /Connection terminated|timeout exceeded when trying to connect/i.test(err.message);
// A timed-out query may still have run, so only reads are retried after one.
const isReadTimeout = (err, text) => /Query read timeout/i.test(err.message) && /^\s*(SELECT|WITH)\b/i.test(text);

// ---------- Whose data a query may touch ----------
// Every query runs either inside one workspace or, for the few jobs that come
// before a workspace is known (sign-in, opening a link) or serve all of them
// (rate limits, the transcode worker), as the system. A query with neither
// fails instead of returning everyone's data.
const scope = new AsyncLocalStorage();
const WORKSPACE_ID = /^ws_[A-Za-z0-9_]{1,60}$/;

// Runs fn with every query inside it limited to this workspace.
const inWorkspace = (workspaceId, fn) => {
  if (!WORKSPACE_ID.test(workspaceId || '')) throw new Error('Not a workspace id.');
  return scope.run({ workspaceId }, fn);
};
// Runs fn with access to every workspace. Keep what goes in here small.
const asSystem = (fn) => scope.run({ system: true }, fn);

const currentScope = () => {
  const s = scope.getStore();
  if (!s) throw new Error('A database query ran without a workspace. Wrap it in inWorkspace() or asSystem().');
  return s;
};
// SET LOCAL lasts until the end of the transaction, so nothing carries over to
// the next request on the same connection (also with Neon's pooler).
const beginSql = (s) => (s.system ? 'BEGIN'
  : `BEGIN; SET LOCAL ROLE velnox_app; SET LOCAL app.workspace_id = '${s.workspaceId}'`);

const NOT_SENT = Symbol('commit not sent');
const transaction = async (s, fn) => {
  const client = await pool.connect().catch((err) => { err[NOT_SENT] = true; throw err; });
  let broken;
  let committing = false;
  try {
    await client.query(beginSql(s));
    const result = await fn(client);
    committing = true;
    await client.query('COMMIT');
    return result;
  } catch (err) {
    if (!committing) err[NOT_SENT] = true;
    // If even ROLLBACK fails the connection is unusable: throw it away.
    await client.query('ROLLBACK').catch((e) => { broken = e; });
    throw err;
  } finally {
    client.release(broken);
  }
};

const query = async (text, params) => {
  const s = currentScope();
  const run = () => (s.system ? pool.query(text, params) : transaction(s, (client) => client.query(text, params)));
  try {
    return await run();
  } catch (err) {
    // Never repeat a write whose COMMIT may have gone through.
    const safe = s.system || err[NOT_SENT] || /^\s*SELECT\b/i.test(text);
    if (!safe || (!isTransient(err) && !isReadTimeout(err, text))) throw err;
    console.warn('Retrying query after transient database error:', err.code || err.message);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return run();
  }
};

// Runs fn(client) inside BEGIN/COMMIT; rolls back if fn throws.
const withTransaction = async (fn) => transaction(currentScope(), fn);

module.exports = { pool, query, withTransaction, inWorkspace, asSystem };
