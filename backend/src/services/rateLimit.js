// Rate limits kept in Postgres, so they hold across every server copy (on
// Vercel each request may land on a different one, and in-memory counters
// would barely limit anything). Fixed windows: a key's counter resets once
// its window has passed. Keys are hashed before they are stored.
const crypto = require('crypto');
const db = require('../db/pool');

// Counters are shared by everyone, signed in or not.
const query = (text, params) => db.asSystem(() => db.query(text, params));

const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

// Count one hit and return how many hits the key has in its current window.
const hit = async (key, windowMs) => {
  const { rows } = await query(
    `INSERT INTO rate_limits (key, count, window_start) VALUES ($1, 1, NOW())
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start < NOW() - ($2 * INTERVAL '1 millisecond') THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start < NOW() - ($2 * INTERVAL '1 millisecond') THEN NOW() ELSE rate_limits.window_start END
     RETURNING count, window_start`,
    [hashKey(key), windowMs]
  );
  // Now and then, sweep counters nobody has touched for a day.
  if (Math.random() < 0.01) {
    query("DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL '1 day'").catch(() => {});
  }
  return { count: rows[0].count, resetAt: new Date(rows[0].window_start).getTime() + windowMs };
};

// How many hits the key has in its current window, without counting one.
const peek = async (key, windowMs) => {
  const { rows } = await query(
    `SELECT count, window_start FROM rate_limits
      WHERE key = $1 AND window_start >= NOW() - ($2 * INTERVAL '1 millisecond')`,
    [hashKey(key), windowMs]
  );
  if (!rows.length) return { count: 0, resetAt: 0 };
  return { count: rows[0].count, resetAt: new Date(rows[0].window_start).getTime() + windowMs };
};

const clear = async (key) => {
  await query('DELETE FROM rate_limits WHERE key = $1', [hashKey(key)]);
};

// true when this hit goes over `max` in the window. If the database can't be
// reached the request is let through (the request itself will fail anyway).
const tooMany = async (key, max, windowMs) => {
  try {
    return (await hit(key, windowMs)).count > max;
  } catch (err) {
    console.warn('Rate limit check failed:', err.message);
    return false;
  }
};

module.exports = { hit, peek, clear, tooMany };
