// GET /api/avatars/:id: a profile photo. <img> tags can't send a sign-in
// header, so the long random id in the address is what gives access.
const router = require('../utils/asyncRouter')();
const { asSystem } = require('../db/pool');
const db = require('../services/db');

router.get('/:id', async (req, res) => {
  const photo = /^[0-9a-f]{32}$/.test(req.params.id) ? await asSystem(() => db.getPhoto(req.params.id)) : null;
  if (!photo) return res.status(404).json({ success: false, message: 'Photo not found.' });
  // A new photo gets a new address, so this one never changes.
  res.set({ 'Content-Type': photo.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  return res.send(photo.data);
});

module.exports = router;
