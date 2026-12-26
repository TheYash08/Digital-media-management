// Small HMAC helpers for links that can't carry a login header: video
// playback URLs, local upload part URLs and client review links.
const crypto = require('crypto');

const secret = () => {
  const s = process.env.REVIEW_SIGNING_SECRET || process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set.');
  return s;
};

const sign = (payload) =>
  crypto.createHmac('sha256', secret()).update(payload).digest('base64url').slice(0, 43);

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Checks a signature that also carries an expiry time (ms since epoch).
const verifyExpiring = (payload, exp, sig) => {
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Date.now()) return false;
  return safeEqual(sign(payload), sig || '');
};

// Client review link tokens: "<link id>.<signature>". Only the id is stored,
// so the database alone can't be used to open a link, and the owner can copy
// the same link again later.
const reviewLinkToken = (linkId) => `${linkId}.${sign(`review-link:${linkId}`).slice(0, 32)}`;
const parseReviewLinkToken = (token) => {
  if (typeof token !== 'string' || token.length > 120) return null;
  const [id, sig] = token.split('.');
  if (!id || !sig || !safeEqual(sign(`review-link:${id}`).slice(0, 32), sig)) return null;
  return id;
};

// A client's calendar link, made the same way.
const calendarLinkToken = (linkId) => `${linkId}.${sign(`calendar-link:${linkId}`).slice(0, 32)}`;
const parseCalendarLinkToken = (token) => {
  if (typeof token !== 'string' || token.length > 120) return null;
  const [id, sig] = token.split('.');
  if (!id || !sig || !safeEqual(sign(`calendar-link:${id}`).slice(0, 32), sig)) return null;
  return id;
};

module.exports = { calendarLinkToken, parseCalendarLinkToken, sign, verifyExpiring, safeEqual, reviewLinkToken, parseReviewLinkToken };
