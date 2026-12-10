// In-memory limiter for failed login attempts.
// Each (client IP + account identifier) pair may fail MAX_FAILURES times within
// WINDOW_MS; after that, further attempts get 429 until the window expires.
// A successful login clears the counter for that pair.

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

const attempts = new Map(); // key -> { count, firstAt }

const keyFor = (req) => {
  const identifier = (req.body?.id || req.body?.username || req.body?.email || '')
    .toString().trim().toLowerCase();
  return `${req.ip}|${identifier}`;
};

const loginRateLimit = (req, res, next) => {
  const key = keyFor(req);
  const now = Date.now();
  const entry = attempts.get(key);

  if (entry && now - entry.firstAt > WINDOW_MS) {
    attempts.delete(key);
  } else if (entry && entry.count >= MAX_FAILURES) {
    const retryAfterSec = Math.ceil((entry.firstAt + WINDOW_MS - now) / 1000);
    res.set('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      success: false,
      message: `Too many failed login attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`
    });
  }

  res.on('finish', () => {
    if (res.statusCode === 401) {
      const current = attempts.get(key);
      if (current) {
        current.count += 1;
      } else {
        attempts.set(key, { count: 1, firstAt: Date.now() });
      }
    } else if (res.statusCode === 200) {
      attempts.delete(key);
    }
  });

  next();
};

// Drop expired entries so the map does not grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    if (now - entry.firstAt > WINDOW_MS) attempts.delete(key);
  }
}, WINDOW_MS).unref();

// Sign-up limiter: each client IP may create SIGNUP_MAX accounts per hour.
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_MAX = 5;
const signups = new Map(); // ip -> { count, firstAt }

const signupRateLimit = (req, res, next) => {
  const now = Date.now();
  const entry = signups.get(req.ip);
  if (entry && now - entry.firstAt > SIGNUP_WINDOW_MS) signups.delete(req.ip);

  const current = signups.get(req.ip);
  if (current && current.count >= SIGNUP_MAX) {
    const retryAfterSec = Math.ceil((current.firstAt + SIGNUP_WINDOW_MS - now) / 1000);
    res.set('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      success: false,
      message: 'Too many accounts created from this network. Try again later.'
    });
  }

  res.on('finish', () => {
    if (res.statusCode !== 201) return;
    const e = signups.get(req.ip);
    if (e) e.count += 1;
    else signups.set(req.ip, { count: 1, firstAt: Date.now() });
  });
  next();
};

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of signups) {
    if (now - entry.firstAt > SIGNUP_WINDOW_MS) signups.delete(ip);
  }
}, SIGNUP_WINDOW_MS).unref();

module.exports = { loginRateLimit, signupRateLimit };
