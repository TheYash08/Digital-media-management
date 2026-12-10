const router = require("../utils/asyncRouter")();
const bcrypt = require('bcryptjs');
const db = require('../services/db');
const { generateToken } = require('../config/jwt');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { loginRateLimit } = require('../middleware/loginRateLimit');

// POST /api/auth/login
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

    const user = await db.getUserByIdOrEmail(identifier);
    if (!user) {
      return res.status(401).json({ 
        success: false, 
        message: 'No account found with this ID or Email.' 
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
