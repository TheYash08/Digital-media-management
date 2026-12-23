const express = require('express');
const router = require("../utils/asyncRouter")();
const { asSystem } = require('../db/pool');
const db = require('../services/db');
const { generateToken } = require('../config/jwt');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { loginRateLimit, accountLoginRateLimit, passwordChangeRateLimit, signupRateLimit } = require('../middleware/loginRateLimit');
const { MAX_PASSWORD, checkPassword, hashPassword, verifyPassword } = require('../services/passwords');
const { validateSignup, validateProfile, createOwner } = require('../services/members');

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
  const { passwordHash, ...safeUserData } = user;
  return res.json({ success: true, message: 'Login successful.', token, user: safeUserData });
});

// POST /api/auth/signup (public). Freelancers and agency owners sign up here and
// become owners. Team members don't: the owner sends them an invite link.
router.post('/signup', signupRateLimit, async (req, res) => {
  const { error, member } = validateSignup(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });

  const result = await createOwner(member);
  if (result.error) return res.status(result.status).json({ success: false, message: result.error });

  const { passwordHash, ...safeUserData } = result.user;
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
  const { passwordHash, ...safeUserData } = req.user;
  return res.json({
    success: true,
    user: safeUserData
  });
});

// PATCH /api/auth/me (edit your own name, email and job title)
router.patch('/me', authenticateToken, async (req, res) => {
  const { error, profile } = validateProfile(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });
  if (profile.email !== undefined && profile.email !== req.user.email.toLowerCase() && DEMO_ACCOUNTS.has(req.user.id)) {
    return refuseForDemo(req, res);
  }
  try {
    const user = await db.updateProfile(req.user.id, profile);
    if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
    const { passwordHash, ...safeUserData } = user;
    return res.json({ success: true, message: 'Profile saved.', user: safeUserData });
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
  const { passwordHash, ...safeUserData } = await db.setPhoto(req.user.id, { type, data });
  return res.json({ success: true, message: 'Photo saved.', user: safeUserData });
});

// DELETE /api/auth/me/photo (back to initials)
router.delete('/me/photo', authenticateToken, refuseForDemo, async (req, res) => {
  const { passwordHash, ...safeUserData } = await db.removePhoto(req.user.id);
  return res.json({ success: true, message: 'Photo removed.', user: safeUserData });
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
  const token = generateToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  return res.json({ success: true, message: 'Password changed. Other devices have been signed out.', token });
});

module.exports = router;
