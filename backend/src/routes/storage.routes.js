// Storage: how full the account is, and what fills it.
//
//   Everyone   the total, for the meter in the sidebar
//   Owner      the breakdown on the Storage page
const router = require('../utils/asyncRouter')();
const { authenticateToken, requireRole } = require('../middleware/auth');
const { usage, breakdown } = require('../services/quota');

router.use(authenticateToken);

router.get('/usage', async (req, res) => res.json({ success: true, ...(await usage()) }));
router.get('/', requireRole(['owner']), async (req, res) => res.json({ success: true, ...(await breakdown()) }));

module.exports = router;
