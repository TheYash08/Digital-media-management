const express = require('express');
const router = express.Router();
const db = require('../services/db');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// GET /api/notifications
router.get('/', (req, res) => {
  const notifications = db.getNotifications(req.user.id);
  const unreadCount = notifications.filter(n => !n.read).length;

  return res.json({
    success: true,
    unreadCount,
    notifications
  });
});

// PATCH /api/notifications/:id/read
router.patch('/:id/read', (req, res) => {
  const success = db.markNotificationRead(req.params.id, req.user.id);
  if (!success) {
    return res.status(404).json({ success: false, message: 'Notification not found.' });
  }

  return res.json({ success: true, message: 'Notification marked as read.' });
});

// PATCH /api/notifications/read-all
router.patch('/read-all', (req, res) => {
  const count = db.markAllNotificationsRead(req.user.id);
  return res.json({ success: true, count, message: `${count} notifications marked as read.` });
});

module.exports = router;
