// Storage: how full the account is, and what fills it.
//
//   Everyone   the total, for the meter in the sidebar
//   Owner      the breakdown on the Storage page
const router = require('../utils/asyncRouter')();
const { authenticateToken, requireRole } = require('../middleware/auth');
const { usage, breakdown } = require('../services/quota');
const bin = require('../services/bin');

router.use(authenticateToken);

router.get('/usage', async (req, res) => res.json({ success: true, ...(await usage()) }));
router.get('/', requireRole(['owner']), async (req, res) => res.json({ success: true, ...(await breakdown()) }));

// ---------- Recently deleted (owner) ----------
router.use('/deleted', requireRole(['owner']));
router.get('/deleted', async (req, res) => res.json({ success: true, days: bin.KEEP_DAYS, items: await bin.list() }));

router.post('/deleted/:id/restore', async (req, res) => {
  try {
    const done = await bin.restore(req.params.id);
    if (!done) return res.status(404).json({ success: false, message: 'That is not in Recently deleted any more.' });
    return res.json({ success: true, ...done });
  } catch (err) {
    if (err.status !== 409) throw err;
    return res.status(409).json({ success: false, message: err.message });
  }
});

// For good: one thing, or everything.
router.delete('/deleted/:id', async (req, res) => {
  const n = await bin.empty([req.params.id]);
  if (!n) return res.status(404).json({ success: false, message: 'That is not in Recently deleted any more.' });
  return res.json({ success: true, message: 'Deleted for good.' });
});
router.delete('/deleted', async (req, res) => {
  const n = await bin.empty();
  return res.json({ success: true, message: n ? 'Recently deleted is empty.' : 'It was already empty.' });
});

module.exports = router;
