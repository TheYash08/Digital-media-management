const router = require("../utils/asyncRouter")();
const db = require('../services/db');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// GET /api/notifications
router.get('/', async (req, res) => {
  const notifications = await db.getNotifications(req.user.id);
  const unreadCount = notifications.filter(n => !n.read).length;

  return res.json({
    success: true,
    unreadCount,
    notifications
  });
});

// PATCH /api/notifications/:id/read
router.patch('/:id/read', async (req, res) => {
  const success = await db.markNotificationRead(req.params.id, req.user.id);
  if (!success) {
    return res.status(404).json({ success: false, message: 'Notification not found.' });
  }

  return res.json({ success: true, message: 'Notification marked as read.' });
});

// PATCH /api/notifications/read-all
router.patch('/read-all', async (req, res) => {
  const count = await db.markAllNotificationsRead(req.user.id);
  return res.json({ success: true, count, message: `${count} notifications marked as read.` });
});

module.exports = router;
