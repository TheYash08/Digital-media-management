const express = require('express');
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const db = require('../services/db');
const storage = require('../services/storage');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

// Vercel functions accept request bodies up to 4.5 MB, so uploads there stay
// under 4 MB. On your own computer the limit is higher. Bigger files (raw
// footage, final masters) are added as links to Drive, Frame.io, Dropbox...
const MAX_BYTES = process.env.VERCEL ? 4 * 1024 * 1024 : 50 * 1024 * 1024;

const CATEGORIES = ['script', 'brand', 'footage', 'deliverable', 'reference', 'other'];

// File types the library accepts. The type is decided here from the
// extension and checked against the file's first bytes, never taken from the
// browser. SVG and HTML are left out on purpose: they can carry scripts.
const startsWith = (sig) => (b) => b.subarray(0, sig.length).equals(Buffer.from(sig));
const at = (offset, text) => (b) => b.subarray(offset, offset + text.length).toString('latin1') === text;
const isPdf = at(0, '%PDF-');
const isZip = startsWith([0x50, 0x4b, 0x03, 0x04]);
const isText = (b) => !b.subarray(0, 8192).includes(0);
const isMp4 = at(4, 'ftyp');
const isMp3 = (b) => at(0, 'ID3')(b) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);

const TYPES = {
  pdf: { mime: 'application/pdf', check: isPdf, inline: true },
  ai: { mime: 'application/pdf', check: isPdf },
  png: { mime: 'image/png', check: startsWith([0x89, 0x50, 0x4e, 0x47]), inline: true },
  jpg: { mime: 'image/jpeg', check: startsWith([0xff, 0xd8, 0xff]), inline: true },
  jpeg: { mime: 'image/jpeg', check: startsWith([0xff, 0xd8, 0xff]), inline: true },
  gif: { mime: 'image/gif', check: at(0, 'GIF8'), inline: true },
  webp: { mime: 'image/webp', check: (b) => at(0, 'RIFF')(b) && at(8, 'WEBP')(b), inline: true },
  psd: { mime: 'image/vnd.adobe.photoshop', check: at(0, '8BPS') },
  mp4: { mime: 'video/mp4', check: isMp4, inline: true },
  mov: { mime: 'video/quicktime', check: isMp4 },
  mp3: { mime: 'audio/mpeg', check: isMp3, inline: true },
  wav: { mime: 'audio/wav', check: (b) => at(0, 'RIFF')(b) && at(8, 'WAVE')(b), inline: true },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', check: isZip },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', check: isZip },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', check: isZip },
  zip: { mime: 'application/zip', check: isZip },
  txt: { mime: 'text/plain; charset=utf-8', check: isText, inline: true },
  csv: { mime: 'text/csv; charset=utf-8', check: isText },
  srt: { mime: 'text/plain; charset=utf-8', check: isText, inline: true }
};
const ACCEPTED = Object.keys(TYPES).map((e) => `.${e}`).join(', ');

const extOf = (name) => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const typeOf = (file) => TYPES[extOf(file.name)];

const cleanName = (value, fallback = '') => {
  if (typeof value !== 'string') return fallback;
  // No path parts, no control characters.
  const name = value.replace(/[\\/]+/g, ' ').replace(/[\x00-\x1f\x7f]+/g, '').trim().slice(0, 160);
  return name || fallback;
};

const isHttpUrl = (value) => {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

// Who may work with a task's files: owners, the task's manager or creator,
// the manager of its assignee, and the assignee.
const canUseTask = async (user, task) => {
  if (user.role === 'owner') return true;
  if (user.role === 'employee') return task.assignedTo === user.id;
  if (task.managerId === user.id || task.createdBy === user.id) return true;
  const assignee = task.assignedTo ? await db.getUserById(task.assignedTo) : null;
  return !!assignee && assignee.managerId === user.id;
};

const canSeeFile = async (user, file) =>
  user.role !== 'employee' || (await db.canEmployeeSeeFile(file.id, user.id));

// Owners can change or remove any file; others only what they added.
const canEditFile = (user, file) => user.role === 'owner' || file.uploadedBy === user.id;

// Works out where a new file goes from ?clientId / ?taskId (or the JSON body).
// Employees may only add files to their own tasks.
const resolvePlacement = async (user, { clientId, taskId, category }) => {
  const placement = { clientId: clientId || null, taskId: taskId || null, category: category || 'other' };
  if (!CATEGORIES.includes(placement.category)) {
    return { error: [400, `Category must be one of: ${CATEGORIES.join(', ')}.`] };
  }
  if (placement.taskId) {
    const task = await db.getTaskById(placement.taskId);
    if (!task) return { error: [400, 'That task does not exist.'] };
    if (!(await canUseTask(user, task))) return { error: [403, 'You do not have access to this task.'] };
    placement.clientId = task.clientId || null; // a task's files belong to the task's client
  } else if (user.role === 'employee') {
    return { error: [403, 'Add files from one of your tasks.'] };
  } else if (placement.clientId && !(await db.getClientById(placement.clientId))) {
    return { error: [400, 'That client does not exist.'] };
  }
  return { placement };
};

const newFileId = () => `file_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

// GET /api/files/status: whether uploads work on this server
router.get('/status', (req, res) => {
  const mode = storage.mode();
  res.json({
    success: true, uploads: mode !== 'off', storage: mode, maxBytes: MAX_BYTES,
    accepted: ACCEPTED, categories: CATEGORIES
  });
});

// POST /api/files?clientId=&taskId=&category=
// Body: the raw file bytes. File name in X-File-Name (URI-encoded).
router.post('/', express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
  const buffer = req.body;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return res.status(400).json({ success: false, message: 'Choose a file to upload.' });
  }

  let rawName = '';
  try { rawName = decodeURIComponent(req.get('X-File-Name') || ''); } catch { /* keep empty */ }
  let name = cleanName(rawName, '');
  // Older callers sent PDFs without a name or extension.
  if (!extOf(name) && isPdf(buffer)) name = `${name || 'document'}.pdf`;
  const type = typeOf({ name });
  if (!type) {
    return res.status(400).json({ success: false, message: `That file type isn't supported. Upload ${ACCEPTED}, or add a link instead.` });
  }
  if (!type.check(buffer)) {
    return res.status(400).json({ success: false, message: `${name} doesn't look like a real .${extOf(name)} file.` });
  }

  const { placement, error } = await resolvePlacement(req.user, req.query);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });

  try {
    const stored = await storage.save(buffer, { name, contentType: type.mime });
    const file = await db.createFile({
      id: newFileId(), ...placement, name, size: buffer.length, mimeType: type.mime,
      storageKey: stored.key, storageUrl: stored.url, kind: 'upload',
      uploadedBy: req.user.id, uploadedByName: req.user.name
    }, req.user);
    return res.status(201).json({ success: true, message: `${name} uploaded.`, file: publicFile(file, req.user) });
  } catch (err) {
    if (err.code === 'STORAGE_UNAVAILABLE') return res.status(503).json({ success: false, message: err.message });
    throw err;
  }
});

// POST /api/files/link  { url, name?, clientId?, taskId?, category? }
// For files kept elsewhere: raw footage on Drive, a Frame.io review, a WeTransfer.
router.post('/link', async (req, res) => {
  const { url } = req.body || {};
  if (!isHttpUrl(url)) {
    return res.status(400).json({ success: false, message: 'Paste a full link that starts with https://' });
  }
  const link = url.trim();
  const name = cleanName(req.body.name, '') || new URL(link).hostname.replace(/^www\./, '');

  const { placement, error } = await resolvePlacement(req.user, req.body);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });

  const file = await db.createFile({
    id: newFileId(), ...placement, name, size: 0, mimeType: 'text/uri-list',
    kind: 'link', linkUrl: link, uploadedBy: req.user.id, uploadedByName: req.user.name
  }, req.user);
  return res.status(201).json({ success: true, message: `${name} added.`, file: publicFile(file, req.user) });
});

// GET /api/files?clientId=&taskId=: the library (filtered to what this person may see)
router.get('/', async (req, res) => {
  let files = await db.getFilesForUser(req.user);
  if (req.query.clientId) {
    files = files.filter((f) => (req.query.clientId === 'none' ? !f.clientId : f.clientId === req.query.clientId));
  }
  if (req.query.taskId) files = files.filter((f) => f.taskId === req.query.taskId);
  const totalBytes = files.reduce((sum, f) => sum + (f.kind === 'upload' ? f.size : 0), 0);
  return res.json({ success: true, files: files.map((f) => publicFile(f, req.user)), totalBytes });
});

// GET /api/files/:id: the file itself (uploads only; links open directly).
router.get('/:id', async (req, res) => {
  const file = await db.getFileById(req.params.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  if (!(await canSeeFile(req.user, file))) {
    return res.status(403).json({ success: false, message: 'You do not have access to this file.' });
  }
  if (file.kind === 'link') return res.json({ success: true, url: file.linkUrl });

  const buffer = await storage.read({ key: file.storageKey, url: file.storageUrl });
  const type = typeOf(file);
  const inline = req.query.download ? false : !!type?.inline;
  const asciiName = file.name.replace(/[^\w.\- ]+/g, '_');
  res.set({
    'Content-Type': type?.mime || 'application/octet-stream',
    'Content-Length': buffer.length,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  return res.send(buffer);
});

// PATCH /api/files/:id  { name?, clientId?, category? }
router.patch('/:id', async (req, res) => {
  const file = await db.getFileById(req.params.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  if (!(await canSeeFile(req.user, file)) || !canEditFile(req.user, file)) {
    return res.status(403).json({ success: false, message: 'Only the owner or the person who added this file can change it.' });
  }

  const changes = {};
  const body = req.body || {};
  if (body.name !== undefined) {
    let name = cleanName(body.name, '');
    if (!name) return res.status(400).json({ success: false, message: 'Give the file a name.' });
    // Keep an upload's extension so it still opens with the right app.
    const ext = extOf(file.name);
    if (file.kind === 'upload' && ext && extOf(name) !== ext) name = `${name}.${ext}`.slice(0, 165);
    changes.name = name;
  }
  if (body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) {
      return res.status(400).json({ success: false, message: `Category must be one of: ${CATEGORIES.join(', ')}.` });
    }
    changes.category = body.category;
  }
  if (body.clientId !== undefined) {
    const clientId = body.clientId || null;
    if (file.taskId && clientId !== file.clientId) {
      return res.status(400).json({ success: false, message: "This file belongs to a task, so it stays with that task's client." });
    }
    if (req.user.role === 'employee') {
      return res.status(403).json({ success: false, message: 'Only the owner or a manager can move files between clients.' });
    }
    if (clientId && !(await db.getClientById(clientId))) {
      return res.status(400).json({ success: false, message: 'That client does not exist.' });
    }
    changes.clientId = clientId;
  }

  const updated = await db.updateFile(file.id, changes);
  return res.json({ success: true, message: 'File updated.', file: publicFile(updated, req.user) });
});

// DELETE /api/files/:id (the owner, or whoever added it)
router.delete('/:id', async (req, res) => {
  const existing = await db.getFileById(req.params.id);
  if (!existing) return res.status(404).json({ success: false, message: 'File not found.' });
  if (!(await canSeeFile(req.user, existing)) || !canEditFile(req.user, existing)) {
    return res.status(403).json({ success: false, message: 'Only the owner or the person who added this file can delete it.' });
  }
  const file = await db.deleteFile(existing.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  if (file.kind === 'upload') await storage.remove({ key: file.storageKey, url: file.storageUrl });
  return res.json({ success: true, message: `${file.name} deleted.` });
});

// Never send storage locations to the browser.
const publicFile = (f, user = null) => ({
  id: f.id,
  kind: f.kind,
  clientId: f.clientId,
  clientName: f.clientName,
  taskId: f.taskId,
  taskTitle: f.taskTitle,
  category: f.category,
  name: f.name,
  size: f.size,
  mimeType: f.mimeType,
  uploadedBy: f.uploadedBy,
  uploadedByName: f.uploadedByName,
  uploadedAt: f.uploadedAt,
  url: f.kind === 'link' ? f.linkUrl : `/api/files/${f.id}`,
  canEdit: user ? canEditFile(user, f) : undefined
});

module.exports = router;
