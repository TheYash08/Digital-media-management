const { verifyToken } = require('../config/jwt');
const db = require('../services/db');
const { asSystem, inWorkspace } = require('../db/pool');
const { mustConfirmEmail } = require('../services/members');

const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Access denied. No authentication token provided.' });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(403).json({ success: false, message: 'Invalid or expired authentication token.' });
  }

  let user;
  try {
    user = await asSystem(() => db.getUserById(decoded.id));
  } catch (err) {
    return next(err);
  }
  if (!user || !user.isActive) {
    return res.status(403).json({ success: false, message: 'User account not found or deactivated.' });
  }
  // Signed in before the password was last changed: sign in again.
  if (user.passwordChangedAt && decoded.iat * 1000 < new Date(user.passwordChangedAt).getTime() - 1000) {
    return res.status(401).json({ success: false, message: 'Your password was changed. Please sign in again.' });
  }

  req.user = user;
  // From here on every query is limited to this person's workspace.
  return inWorkspace(user.workspaceId, next);
};

const requireRole = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden. This action requires one of the following roles: [${allowedRoles.join(', ')}]. You are '${req.user.role}'.`
      });
    }

    next();
  };
};

// For what reaches outside people or costs storage: inviting, uploading, sharing.
// Without it, someone could do that under an address that isn't theirs.
const requireConfirmedEmail = (req, res, next) => {
  if (!mustConfirmEmail(req.user)) return next();
  return res.status(403).json({
    success: false, code: 'CONFIRM_EMAIL', message: `Confirm your email first. We sent a link to ${req.user.email}.`
  });
};

module.exports = {
  requireConfirmedEmail,
  authenticateToken,
  requireRole
};
