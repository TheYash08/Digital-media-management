const express = require('express');
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const db = require('../services/db');
const storage = require('../services/storage');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.use(authenticateToken);

// Vercel functions accept request bodies up to 4.5 MB, so keep uploads under that.
const MAX_BYTES = 4 * 1024 * 1024;

// GET /api/files/status: whether uploads work on this server
router.get('/status', (req, res) => {
  const mode = storage.mode();
  res.json({ success: true, uploads: mode !== 'off', storage: mode, maxBytes: MAX_BYTES });
});

// POST /api/files?clientId=<id>
// Body: the raw PDF bytes (Content-Type: application/pdf). File name in X-File-Name.
router.post(
  '/',
  requireRole(['owner', 'manager']),
  express.raw({ type: 'application/pdf', limit: MAX_BYTES }),
  async (req, res) => {
    const buffer = req.body;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      return res.status(400).json({ success: false, message: 'Choose a PDF file to upload.' });
    }
    // Check the content really is a PDF, not just labelled as one.
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      return res.status(400).json({ success: false, message: 'Only PDF files can be uploaded.' });
    }

    let name = 'document.pdf';
    try {
      name = decodeURIComponent(req.get('X-File-Name') || name).trim() || name;
    } catch { /* keep default */ }
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    name = name.slice(0, 160);

    const clientId = req.query.clientId || null;
    if (clientId && !(await db.getClientById(clientId))) {
      return res.status(400).json({ success: false, message: 'That client does not exist.' });
    }

    try {
      const stored = await storage.save(buffer, { name, contentType: 'application/pdf' });
      const file = await db.createFile({
        id: `file_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        clientId,
        name,
        size: buffer.length,
        mimeType: 'application/pdf',
        storageKey: stored.key,
        storageUrl: stored.url,
        uploadedBy: req.user.id,
        uploadedByName: req.user.name
      });
      return res.status(201).json({ success: true, message: `${name} uploaded.`, file: publicFile(file) });
    } catch (err) {
      if (err.code === 'STORAGE_UNAVAILABLE') return res.status(503).json({ success: false, message: err.message });
      throw err;
    }
  }
);

// GET /api/files?clientId=<id> (owner/manager): a client's files
router.get('/', requireRole(['owner', 'manager']), async (req, res) => {
  if (!req.query.clientId) return res.status(400).json({ success: false, message: 'clientId is required.' });
  const files = await db.getClientFiles(req.query.clientId);
  return res.json({ success: true, files: files.map(publicFile) });
});

// GET /api/files/:id: the file itself. Owners and managers can open any file;
// employees only files attached to one of their tasks.
router.get('/:id', async (req, res) => {
  const file = await db.getFileById(req.params.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  if (req.user.role === 'employee' && !(await db.isFileAttachedToUserTask(file.id, req.user.id))) {
    return res.status(403).json({ success: false, message: 'You do not have access to this file.' });
  }
  const buffer = await storage.read({ key: file.storageKey, url: file.storageUrl });
  res.set({
    'Content-Type': file.mimeType,
    'Content-Length': buffer.length,
    'Content-Disposition': `inline; filename="${file.name.replace(/[^\w.\- ]+/g, '_')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  return res.send(buffer);
});

// DELETE /api/files/:id (owner)
router.delete('/:id', requireRole(['owner']), async (req, res) => {
  const file = await db.deleteFile(req.params.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  await storage.remove({ key: file.storageKey, url: file.storageUrl });
  return res.json({ success: true, message: `${file.name} deleted.` });
});

// Never send storage locations to the browser.
const publicFile = (f) => ({
  id: f.id,
  clientId: f.clientId,
  name: f.name,
  size: f.size,
  mimeType: f.mimeType,
  uploadedByName: f.uploadedByName,
  uploadedAt: f.uploadedAt,
  url: `/api/files/${f.id}`
});

module.exports = router;
