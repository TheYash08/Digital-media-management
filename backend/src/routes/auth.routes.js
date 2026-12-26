const express = require('express');
const router = require("../utils/asyncRouter")();
const { asSystem } = require('../db/pool');
const db = require('../services/db');
const { generateToken } = require('../config/jwt');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { loginRateLimit, accountLoginRateLimit, passwordChangeRateLimit, signupRateLimit, emailRateLimit } = require('../middleware/loginRateLimit');
const { MAX_PASSWORD, checkPassword, hashPassword, verifyPassword } = require('../services/passwords');
const { validateSignup, validateProfile, createOwner, selfView, mustConfirmEmail } = require('../services/members');
const accountEmails = require('../services/accountEmails');
const mailer = require('../services/mailer');
const rateLimit = require('../services/rateLimit');

// POST /api/auth/login
// The quick demo IDs shown on the sign-in page are shortcuts for real team members,
// so tasks assigned to those people show up when you sign in with the shortcut.
const DEMO_LOGIN_ALIASES = {
  emp123: 'user_emp_01',
  mgr123: 'user_mgr_01',
  owner123: 'user_owner_01'
};

// Everyone knows these accounts' password, so nobody may change it or the email:
// one visitor could otherwise lock the demo for all the others.
const DEMO_ACCOUNTS = new Set(Object.values(DEMO_LOGIN_ALIASES));
const refuseForDemo = (req, res, next) => {
  if (!DEMO_ACCOUNTS.has(req.user.id)) return next();
  return res.status(403).json({ success: false, message: 'This is a shared demo account, so its photo and sign-in details stay as they are. Sign up for your own.' });
};

// No inbox gets more than a few emails an hour, whoever asks for them.
const TOO_MANY_EMAILS = 'We already sent a few emails. Look in your spam folder, or try again in an hour.';
const NOT_SENT = 'The email could not be sent. Try again in a few minutes.';
const tooManyEmails = (userId) => rateLimit.tooMany(`emails-to:${userId}`, 5, 60 * 60 * 1000);

// One message for every failed sign-in, so nobody can find out which emails
// have accounts (or what role they have) by trying them.
const BAD_LOGIN = 'Email or password is incorrect.';

router.post('/login', loginRateLimit, accountLoginRateLimit, async (req, res) => {
  const identifier = (req.body.id || req.body.username || req.body.email || '').toString().trim();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!identifier || !password) {
    return res.status(400).json({ success: false, message: 'Enter your email and password.' });
  }
  if (password.length > MAX_PASSWORD) return res.status(401).json({ success: false, message: BAD_LOGIN });

  const user = await asSystem(() => db.getUserByIdOrEmail(DEMO_LOGIN_ALIASES[identifier.toLowerCase()] || identifier));
  // Always run the slow hash check, even without an account.
  const ok = await verifyPassword(password, user?.passwordHash);
  if (!user || !ok) return res.status(401).json({ success: false, message: BAD_LOGIN });
  // Only someone who knows the password learns the account was removed.
  if (!user.isActive) {
    return res.status(401).json({ success: false, message: 'This account has been removed. Contact the agency owner.' });
  }

  // Your role comes from your account; the old "Login as" choice is ignored.
  const token = generateToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  return res.json({ success: true, message: 'Login successful.', token, user: selfView(user) });
});

// POST /api/auth/signup (public). Freelancers and agency owners sign up here and
// become owners. Team members don't: the owner sends them an invite link.
router.post('/signup', signupRateLimit, async (req, res) => {
  const { error, member } = validateSignup(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });

  const result = await createOwner(member);
  if (result.error) return res.status(result.status).json({ success: false, message: result.error });

  if (mustConfirmEmail(result.user)) await accountEmails.sendConfirm(result.user);
  const safeUserData = selfView(result.user);
  const token = generateToken({
    id: safeUserData.id,
    email: safeUserData.email,
    role: safeUserData.role,
    name: safeUserData.name
  });

  return res.status(201).json({
    success: true,
    message: 'Account created.',
    token,
    user: safeUserData
  });
});

// GET /api/auth/me
router.get('/me', authenticateToken, async (req, res) => {
  return res.json({ success: true, user: { ...selfView(req.user), pendingEmail: await accountEmails.pendingChange(req.user.id) } });
});

// PATCH /api/auth/me (edit your own name, email and job title)
router.patch('/me', authenticateToken, async (req, res) => {
  const { error, profile } = validateProfile(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });
  if (profile.email !== undefined && profile.email !== req.user.email.toLowerCase() && DEMO_ACCOUNTS.has(req.user.id)) {
    return refuseForDemo(req, res);
  }
  // The email is what you sign in with, so changing it takes the password, and a
  // click in the new inbox. Someone at an unlocked computer has neither.
  const newEmail = profile.email !== undefined && profile.email !== req.user.email.toLowerCase() ? profile.email : null;
  if (newEmail) {
    const key = `password-change:${req.user.id}`;
    if (await rateLimit.tooMany(key, 10, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, message: 'Too many attempts. Try again in 15 minutes.' });
    }
    if (!await verifyPassword(req.body.currentPassword, req.user.passwordHash)) {
      return res.status(400).json({ success: false, code: 'PASSWORD_NEEDED', message: 'Enter your current password to change your email.' });
    }
    await rateLimit.clear(key);
    if (mailer.enabled()) delete profile.email;
  }
  try {
    if (newEmail && mailer.enabled() && await asSystem(() => db.emailInUse(newEmail))) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }
    const user = Object.keys(profile).length ? await db.updateProfile(req.user.id, profile) : req.user;
    if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
    let message = 'Profile saved.';
    if (newEmail && mailer.enabled()) {
      if (await tooManyEmails(req.user.id)) return res.status(429).json({ success: false, message: TOO_MANY_EMAILS });
      if (!await accountEmails.sendChange(user, newEmail)) return res.status(502).json({ success: false, message: NOT_SENT });
      message = `We sent a link to ${newEmail}. Your email changes when you click it.`;
    }
    return res.json({ success: true, message, user: { ...selfView(user), pendingEmail: await accountEmails.pendingChange(user.id) } });
  } catch (err) {
    if (err.code === 'EMAIL_TAKEN') return res.status(409).json({ success: false, message: err.message });
    throw err;
  }
});

// PUT /api/auth/me/photo (the picture itself as the body, any image type)
// The app crops and shrinks it first, so anything big isn't from the app.
const MAX_PHOTO = 1024 * 1024;
// Goes by what the file is, not what the request calls it. No SVG: it can hold scripts.
const imageType = (b) => {
  if (b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 50 && b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};
router.put('/me/photo', authenticateToken, refuseForDemo, express.raw({ type: () => true, limit: '4mb' }), async (req, res) => {
  const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (data.length > MAX_PHOTO) return res.status(413).json({ success: false, message: 'That photo is too large. The limit is 1 MB.' });
  const type = imageType(data);
  if (!type) return res.status(400).json({ success: false, message: 'Choose a JPG, PNG or WebP picture.' });
  return res.json({ success: true, message: 'Photo saved.', user: selfView(await db.setPhoto(req.user.id, { type, data })) });
});

// DELETE /api/auth/me/photo (back to initials)
router.delete('/me/photo', authenticateToken, refuseForDemo, async (req, res) => {
  return res.json({ success: true, message: 'Photo removed.', user: selfView(await db.removePhoto(req.user.id)) });
});

// POST /api/auth/change-password  { currentPassword, newPassword }
// Signs out every other session; the reply carries a fresh token for this one.
router.post('/change-password', authenticateToken, refuseForDemo, passwordChangeRateLimit, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!await verifyPassword(currentPassword, req.user.passwordHash)) {
    return res.status(400).json({ success: false, message: 'Your current password is not right.' });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ success: false, message: 'Pick a password different from your current one.' });
  }
  const weak = checkPassword(newPassword, req.user);
  if (weak) return res.status(400).json({ success: false, message: weak });

  const user = await db.setPassword(req.user.id, await hashPassword(newPassword));
  if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
  await accountEmails.cancelLinks(user.id);
  const token = generateToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  return res.json({ success: true, message: 'Password changed. Other devices have been signed out.', token });
});

// ---------- Emailed links ----------

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FORGOT_TAKES = process.env.NODE_ENV === 'test' ? 0 : 1200;
const FORGOT_SENT = 'If an account uses that address, we just sent it a link. Look in your spam folder too.';
const LINK_USED = 'This link has expired or was already used. Ask for a new one.';

// POST /api/auth/forgot-password  { email }  (public)
// The answer, and how long it takes, is the same whether or not there is an account.
router.post('/forgot-password', emailRateLimit, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, message: 'Enter the email you sign in with.' });
  if (!mailer.enabled()) {
    return res.status(503).json({ success: false, message: 'Resetting a password by email isn’t available yet. Ask your agency’s owner, or write to us.' });
  }
  const work = (async () => {
    const user = await asSystem(() => db.getUserByIdOrEmail(email));
    if (!user?.isActive || user.email.toLowerCase() !== email || DEMO_ACCOUNTS.has(user.id)) return;
    if (await tooManyEmails(user.id)) return;
    await accountEmails.sendReset(user);
  })().catch((err) => console.error('Forgot password failed:', err.message));
  await Promise.all([work, wait(FORGOT_TAKES)]);
  return res.json({ success: true, message: FORGOT_SENT });
});

// POST /api/auth/reset-password  { token, password }  (public)
// Without a password it only says whether the link still works.
router.post('/reset-password', emailRateLimit, async (req, res) => {
  const { token, password } = req.body || {};
  const found = await accountEmails.find(token, ['reset']);
  if (!found) return res.status(404).json({ success: false, message: LINK_USED });
  if (password === undefined) return res.json({ success: true, email: found.email });
  // Checked before the link is used up, so a weak password doesn't cost them the link.
  const weak = checkPassword(password, { name: found.name, email: found.email });
  if (weak) return res.status(400).json({ success: false, message: weak });
  const done = await accountEmails.resetPassword(token, await hashPassword(password));
  if (!done) return res.status(404).json({ success: false, message: LINK_USED });
  await rateLimit.clear(`login-account:${done.email.toLowerCase()}`);
  return res.json({ success: true, message: 'Your new password is set. Sign in with it.', email: done.email });
});

// POST /api/auth/confirm-email  { token }  (public: the link may be opened on another device)
router.post('/confirm-email', emailRateLimit, async (req, res) => {
  try {
    const done = await accountEmails.confirm(req.body?.token);
    if (!done) return res.status(404).json({ success: false, message: LINK_USED });
    return res.json({ success: true, email: done.email, message: done.kind === 'change' ? `You now sign in with ${done.email}.` : 'Your email is confirmed.' });
  } catch (err) {
    if (err.code === 'EMAIL_TAKEN') return res.status(409).json({ success: false, message: err.message });
    throw err;
  }
});

// POST /api/auth/confirm-email/resend
router.post('/confirm-email/resend', authenticateToken, async (req, res) => {
  if (!mustConfirmEmail(req.user)) return res.json({ success: true, message: 'Your email is already confirmed.' });
  if (await tooManyEmails(req.user.id)) return res.status(429).json({ success: false, message: TOO_MANY_EMAILS });
  if (!await accountEmails.sendConfirm(req.user)) return res.status(502).json({ success: false, message: NOT_SENT });
  return res.json({ success: true, message: `We sent a new link to ${req.user.email}.` });
});

module.exports = router;
