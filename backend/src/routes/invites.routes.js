// Invite links. The owner fills in a team member's details and gets a link to
// send them; the member opens it, checks or edits the details, picks a password
// and is signed in. The link's token is random and only its SHA-256 hash is
// stored, so the database alone can't be used to join. A link works once and
// expires after 7 days; the owner can make a new one or cancel it.
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { inWorkspace } = require('../db/pool');
const db = require('../services/db');
const { generateToken } = require('../config/jwt');
const { authenticateToken, requireConfirmedEmail, requireRole } = require('../middleware/auth');
const { signupRateLimit } = require('../middleware/loginRateLimit');
const { validateInvite, validateProfile, checkReportsTo, createMember, selfView, mustConfirmEmail } = require('../services/members');

const accountEmails = require('../services/accountEmails');

const INVITE_DAYS = 7;
const { checkPassword } = require('../services/passwords');

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86400000) };
};
const looksLikeToken = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(t);

const NOT_USABLE = 'This invite link has expired, was already used, or was cancelled. Ask for a new one.';

// ---------- Public: opening and accepting a link ----------

// GET /api/invites/accept/:token  (the details to show on the join page)
router.get('/accept/:token', async (req, res) => {
  const invite = looksLikeToken(req.params.token)
    && await db.getUsableInviteByTokenHash(hashToken(req.params.token));
  if (!invite) return res.status(404).json({ success: false, message: NOT_USABLE });
  return res.json({
    success: true,
    invite: {
      name: invite.name,
      email: invite.email,
      role: invite.role,
      department: invite.department,
      title: invite.title,
      invitedByName: invite.invitedByName,
      expiresAt: invite.expiresAt
    }
  });
});

// POST /api/invites/accept/:token  { name, email, title, password }
router.post('/accept/:token', signupRateLimit, async (req, res) => {
  const invite = looksLikeToken(req.params.token)
    && await db.getUsableInviteByTokenHash(hashToken(req.params.token));
  if (!invite) return res.status(404).json({ success: false, message: NOT_USABLE });

  const body = req.body || {};
  const { error, profile } = validateProfile({
    name: body.name ?? invite.name,
    email: body.email ?? invite.email,
    title: body.title ?? invite.title ?? ''
  });
  if (error) return res.status(400).json({ success: false, message: error });
  const password = typeof body.password === 'string' ? body.password : '';
  const weak = checkPassword(password, profile);
  if (weak) return res.status(400).json({ success: false, message: weak });

  return inWorkspace(invite.workspaceId, () => accept(res, invite, profile, password));
});

const accept = async (res, invite, profile, password) => {
  // Use the invite up first, so two tabs can't both create an account from it.
  if (!await db.claimInvite(invite.id)) return res.status(404).json({ success: false, message: NOT_USABLE });

  // Role, department and reports-to come from the invite, never from the form.
  const result = await createMember({
    ...profile,
    password,
    role: invite.role,
    department: invite.department,
    managerId: invite.managerId || invite.invitedBy || '',
    // The owner vouches for the address they invited. A different one has to be confirmed.
    verified: profile.email.toLowerCase() === invite.email.toLowerCase(),
    // Someone removed earlier gets their old account back only on the email the
    // owner invited, never by typing somebody else's.
    restore: profile.email.toLowerCase() === invite.email.toLowerCase()
  }).catch((err) => ({ thrown: err }));
  if (!result.user) {
    await db.unclaimInvite(invite.id);
    if (result.thrown) throw result.thrown;
    return res.status(result.status).json({ success: false, message: result.error });
  }
  await db.markInviteUsedBy(invite.id, result.user.id);

  if (mustConfirmEmail(result.user)) await accountEmails.sendConfirm(result.user);

  const safeUserData = selfView(result.user);
  const token = generateToken({ id: safeUserData.id, email: safeUserData.email, role: safeUserData.role, name: safeUserData.name });
  return res.status(201).json({ success: true, message: 'Welcome to the team.', token, user: safeUserData });
};

// ---------- Owner: making and managing invites ----------

router.use(authenticateToken, requireRole(['owner']));

// GET /api/invites  (open invites, without their links)
router.get('/', async (req, res) => {
  const invites = await db.listOpenInvites();
  const now = Date.now();
  return res.json({
    success: true,
    invites: invites.map((i) => ({ ...i, expired: new Date(i.expiresAt).getTime() <= now }))
  });
});

// POST /api/invites  { name, email, role, department, title, managerId }
// Returns the token once; the app turns it into the link to send.
router.post('/', requireConfirmedEmail, async (req, res) => {
  const { error, invite } = validateInvite(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });

  const existing = await db.getUserByIdOrEmail(invite.email);
  if (existing && existing.isActive) {
    return res.status(409).json({ success: false, message: 'Someone with this email is already on the team.' });
  }
  const reportsToError = await checkReportsTo(invite.role, invite.managerId);
  if (reportsToError) return res.status(400).json({ success: false, message: reportsToError });

  const { token, tokenHash, expiresAt } = newToken();
  const created = await db.createInvite({ ...invite, tokenHash, expiresAt, invitedBy: req.user.id });
  return res.status(201).json({
    success: true,
    message: `Invite link ready for ${created.name}.`,
    invite: created,
    token
  });
});

// POST /api/invites/:id/renew  (a new link; the old one stops working)
router.post('/:id/renew', requireConfirmedEmail, async (req, res) => {
  const { token, tokenHash, expiresAt } = newToken();
  const invite = await db.renewInvite(req.params.id, tokenHash, expiresAt);
  if (!invite) return res.status(404).json({ success: false, message: 'Invite not found, or it was already used.' });
  return res.json({ success: true, message: `New link ready for ${invite.name}.`, invite, token });
});

// DELETE /api/invites/:id  (cancel)
router.delete('/:id', async (req, res) => {
  const ok = await db.revokeInvite(req.params.id);
  if (!ok) return res.status(404).json({ success: false, message: 'Invite not found, or it was already used.' });
  return res.json({ success: true, message: 'Invite cancelled. Its link no longer works.' });
});

module.exports = router;
