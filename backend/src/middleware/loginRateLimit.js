// Limits for sign-in and sign-up, stored in the database so they work across
// every server copy (see services/rateLimit.js).
//
// Attempts are counted *before* the request is handled: on Vercel, work
// left for after the response may never run, so counting failures
// afterwards would be unreliable.
//
// Login: each (client IP + account identifier) pair gets LOGIN_MAX attempts
// per WINDOW_MS; a successful login resets its counter.
// Sign-up: each client IP gets SIGNUP_MAX attempts per hour.
const rateLimit = require('../services/rateLimit');

const WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX = 20;
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_MAX = 10;

const loginKey = (req) => {
  const identifier = (req.body?.id || req.body?.username || req.body?.email || '')
    .toString().trim().toLowerCase();
  return `login:${req.ip}|${identifier}`;
};

const tooManyResponse = (res, resetAt, message) => {
  const retryAfterSec = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  res.set('Retry-After', String(retryAfterSec));
  return res.status(429).json({ success: false, message: message(retryAfterSec) });
};

// Counts this attempt; answers 429 when over the limit. Never blocks a request
// because the database couldn't be reached.
const limiter = ({ keyOf, max, windowMs, message, resetOnSuccess = false }) => async (req, res, next) => {
  const key = keyOf(req);
  try {
    const { count, resetAt } = await rateLimit.hit(key, windowMs);
    if (count > max) return tooManyResponse(res, resetAt, message);
  } catch (err) {
    console.warn('Rate limit check failed:', err.message);
  }
  if (resetOnSuccess) {
    res.on('finish', () => {
      if (res.statusCode === 200) rateLimit.clear(key).catch(() => {});
    });
  }
  return next();
};

const loginRateLimit = limiter({
  keyOf: loginKey,
  max: LOGIN_MAX,
  windowMs: WINDOW_MS,
  resetOnSuccess: true,
  message: (sec) => `Too many login attempts. Try again in ${Math.ceil(sec / 60)} minute(s).`
});

// However many networks the attempts come from, one account gets
// ACCOUNT_MAX tries per WINDOW_MS, so a password can't be guessed by
// spreading attempts across addresses.
const ACCOUNT_MAX = 10;
const accountLoginRateLimit = limiter({
  keyOf: (req) => `login-account:${(req.body?.id || req.body?.username || req.body?.email || '')
    .toString().trim().toLowerCase()}`,
  max: ACCOUNT_MAX,
  windowMs: WINDOW_MS,
  resetOnSuccess: true,
  message: (sec) => `Too many attempts for this account. Try again in ${Math.ceil(sec / 60)} minute(s).`
});

// Guessing the current password on "Change password" from a signed-in session.
const passwordChangeRateLimit = limiter({
  keyOf: (req) => `password-change:${req.user?.id}`,
  max: ACCOUNT_MAX,
  windowMs: WINDOW_MS,
  resetOnSuccess: true,
  message: (sec) => `Too many attempts. Try again in ${Math.ceil(sec / 60)} minute(s).`
});

const signupRateLimit = limiter({
  keyOf: (req) => `signup:${req.ip}`,
  max: SIGNUP_MAX,
  windowMs: SIGNUP_WINDOW_MS,
  message: () => 'Too many sign-up attempts from this network. Try again later.'
});

// Emails we send on request, and guesses at a link. Per network; each account
// has its own limit in auth.routes.js, so nobody's inbox can be flooded.
const emailRateLimit = limiter({
  keyOf: (req) => `account-email:${req.ip}`,
  max: 20,
  windowMs: SIGNUP_WINDOW_MS,
  message: () => 'Too many attempts from this network. Try again in an hour.'
});

module.exports = { emailRateLimit, loginRateLimit, accountLoginRateLimit, passwordChangeRateLimit, signupRateLimit };
