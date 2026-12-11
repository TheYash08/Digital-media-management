const router = require("../utils/asyncRouter")();
const bcrypt = require('bcryptjs');
const db = require('../services/db');
const { generateToken } = require('../config/jwt');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { loginRateLimit, signupRateLimit } = require('../middleware/loginRateLimit');
const { validateMember, createMember } = require('../services/members');

// POST /api/auth/login
// The quick demo IDs shown on the sign-in page are shortcuts for real team members,
// so tasks assigned to those people show up when you sign in with the shortcut.
const DEMO_LOGIN_ALIASES = {
  emp123: 'user_emp_01',
  mgr123: 'user_mgr_01',
  owner123: 'user_owner_01'
};

router.post('/login', loginRateLimit, async (req, res) => {
  try {
    const identifier = (req.body.id || req.body.username || req.body.email || '').toString().trim();
    const password = (req.body.password || '').toString().trim();
    const role = (req.body.role || '').toString().trim().toLowerCase();

    if (!identifier || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'User ID / Email and password are required.' 
      });
    }

    const user = await db.getUserByIdOrEmail(DEMO_LOGIN_ALIASES[identifier.toLowerCase()] || identifier);
    if (!user) {
      return res.status(401).json({ 
        success: false, 
        message: 'No account found with this ID or Email.' 
      });
    }
    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'This account has been removed. Contact the agency owner.'
      });
    }

    // If role is specified, verify it matches
    if (role && user.role.toLowerCase() !== role) {
      return res.status(401).json({
        success: false,
        message: `Account role mismatch. This account is registered as "${user.role.toUpperCase()}". Please switch "Login as" to ${user.role}.`
      });
    }

    // Password check: always against the stored bcrypt hash
    let isPasswordValid = false;
    if (user.passwordHash) {
      try {
        isPasswordValid = bcrypt.compareSync(password, user.passwordHash);
      } catch (err) {
        isPasswordValid = false;
      }
    }

    if (!isPasswordValid) {
      return res.status(401).json({ 
        success: false, 
        message: 'Incorrect password.'
      });
    }

    const tokenPayload = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name
    };

    const token = generateToken(tokenPayload);

    // Exclude passwordHash from response
    const { passwordHash, ...safeUserData } = user;

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: safeUserData
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Authentication service error. Please try again.'
    });
  }
});

// POST /api/auth/signup (public: anyone can create a Manager or Employee account)
router.post('/signup', signupRateLimit, async (req, res) => {
  const { error, member } = validateMember({ ...(req.body || {}), managerId: '' });
  if (error) return res.status(400).json({ success: false, message: error });

  const result = await createMember(member);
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

// POST /api/auth/reset-demo-data (owners only; wipes all data back to the seed)
router.post('/reset-demo-data', authenticateToken, requireRole(['owner']), async (req, res) => {
  await db.seed();
  return res.json({
    success: true,
    message: 'Demo database reset to initial pristine seed data.'
  });
});

module.exports = router;
