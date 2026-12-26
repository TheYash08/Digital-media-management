const express = require('express');
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const db = require('../services/db');
const storage = require('../services/storage');
const direct = require('../services/videoStorage');
const { sign, safeEqual } = require('../utils/signing');
const { noRoomFor } = require('../services/quota');
const { canAccessTask } = require('../utils/taskAccess');
const bin = require('../services/bin');
const { authenticateToken, requireConfirmedEmail } = require('../middleware/auth');

router.use(authenticateToken);

// The biggest file the library takes. They go straight from the browser to
// storage. Bigger ones (raw footage, final masters) are added as links to
// Drive, Frame.io, Dropbox...
const MAX_FILE = 100 * 1024 * 1024;

// The limit for a file sent through the API in one request: Vercel functions
// accept bodies up to 4.5 MB. On your own computer it is higher.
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

// Everyone in the agency shares one library, so every member may open every
// file. Other workspaces' files are never found in the first place (row-level security).
const canSeeFile = async () => true;

// Owners and Project Leaders change or remove any file; others what they added.
const isLead = (user) => user.role === 'owner' || user.role === 'manager';
const canEditFile = (user, file) => isLead(user) || file.uploadedBy === user.id;
const canEditFolder = (user, folder) => isLead(user) || folder.createdBy === user.id;

// Works out where a new file goes from ?clientId / ?folderId / ?taskId (or the
// JSON body). A folder decides the client; a task's files go to the top of
// the task's client. Only people on a task may add files to it.
const resolvePlacement = async (user, { clientId, folderId, taskId, category }) => {
  const placement = { clientId: clientId || null, folderId: null, taskId: taskId || null, category: category || 'other' };
  if (!CATEGORIES.includes(placement.category)) {
    return { error: [400, `Category must be one of: ${CATEGORIES.join(', ')}.`] };
  }
  if (placement.taskId) {
    const task = await db.getTaskById(placement.taskId);
    if (!task) return { error: [400, 'That task does not exist.'] };
    if (!(await canAccessTask(user, task))) return { error: [403, 'You do not have access to this task.'] };
    placement.clientId = task.clientId || null; // a task's files belong to the task's client
  } else if (folderId) {
    const folder = await db.getFolder(folderId);
    if (!folder) return { error: [400, 'That folder does not exist.'] };
    placement.folderId = folder.id;
    placement.clientId = folder.clientId;
  } else if (placement.clientId && !(await db.getClientById(placement.clientId))) {
    return { error: [400, 'That client does not exist.'] };
  }
  return { placement };
};

const cleanFolderName = (value) => cleanName(value, '').slice(0, 120);

const newFileId = () => `file_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

// GET /api/files/status: whether uploads work on this server
router.get('/status', (req, res) => {
  const mode = storage.mode();
  res.json({
    success: true, uploads: mode !== 'off', storage: mode, direct: direct.mode() !== 'off',
    maxBytes: direct.mode() !== 'off' ? MAX_FILE : MAX_BYTES,
    accepted: ACCEPTED, categories: CATEGORIES
  });
});

// ---------- Client cards and folders ----------

// GET /api/files/spaces: one card per client, plus General (no client).
router.get('/spaces', async (req, res) => {
  const spaces = await db.fileSpaces();
  return res.json({ success: true, spaces });
});

// GET /api/files/browse?clientId=<id|none>&folderId=
// What's in one place: its folders (with counts) and files, plus the path
// from the client down to it for breadcrumbs.
router.get('/browse', async (req, res) => {
  const rawClient = req.query.clientId;
  let clientId = !rawClient || rawClient === 'none' ? null : String(rawClient);
  let folder = null;
  if (req.query.folderId) {
    folder = await db.getFolder(String(req.query.folderId));
    if (!folder) return res.status(404).json({ success: false, message: 'That folder no longer exists.' });
    clientId = folder.clientId;
  }
  let client = null;
  if (clientId) {
    client = await db.getClientById(clientId);
    if (!client) return res.status(404).json({ success: false, message: 'That client no longer exists.' });
  }
  const [contents, path] = await Promise.all([
    db.folderContents(clientId, folder ? folder.id : null),
    folder ? db.folderPath(folder.id) : []
  ]);
  return res.json({
    success: true,
    space: { clientId, name: client ? client.name : 'General' },
    folder: folder ? publicFolder(folder, req.user) : null,
    path: path.map((d) => ({ id: d.id, name: d.name })),
    folders: contents.folders.map((d) => publicFolder(d, req.user)),
    files: contents.files.map((f) => publicFile(f, req.user))
  });
});

// GET /api/files/tree?clientId=<id|none>: all of a client's folders (flat; use parentId).
router.get('/tree', async (req, res) => {
  const raw = req.query.clientId;
  const clientId = !raw || raw === 'none' ? null : String(raw);
  const folders = await db.foldersOfSpace(clientId);
  return res.json({ success: true, folders: folders.map((d) => publicFolder(d, req.user)) });
});

// POST /api/files/folders  { name, clientId?, parentId? }
// Anyone in the agency can make folders.
router.post('/folders', async (req, res) => {
  const body = req.body || {};
  const name = cleanFolderName(body.name);
  if (!name) return res.status(400).json({ success: false, message: 'Give the folder a name.' });

  let clientId = body.clientId && body.clientId !== 'none' ? String(body.clientId) : null;
  let parentId = null;
  if (body.parentId) {
    const parent = await db.getFolder(String(body.parentId));
    if (!parent) return res.status(400).json({ success: false, message: 'The folder to put it in no longer exists.' });
    parentId = parent.id;
    clientId = parent.clientId;
    const depth = (await db.folderPath(parent.id)).length;
    if (depth >= 10) return res.status(400).json({ success: false, message: 'Folders can go 10 levels deep.' });
  } else if (clientId && !(await db.getClientById(clientId))) {
    return res.status(400).json({ success: false, message: 'That client does not exist.' });
  }
  if (await db.folderNameTaken(clientId, parentId, name)) {
    return res.status(409).json({ success: false, message: `There is already a folder called "${name}" here.` });
  }
  const folder = await db.createFolder({ clientId, parentId, name, createdBy: req.user.id });
  return res.status(201).json({ success: true, message: `${name} created.`, folder: publicFolder({ ...folder, fileCount: 0, folderCount: 0 }, req.user) });
});

// PATCH /api/files/folders/:id  { name?, parentId? }  (rename, or move inside the same client)
router.patch('/folders/:id', async (req, res) => {
  const folder = await db.getFolder(req.params.id);
  if (!folder) return res.status(404).json({ success: false, message: 'Folder not found.' });
  if (!canEditFolder(req.user, folder)) {
    return res.status(403).json({ success: false, message: 'Only the owner, a Project Leader or whoever made this folder can change it.' });
  }
  const body = req.body || {};
  const changes = {};
  if (body.name !== undefined) {
    const name = cleanFolderName(body.name);
    if (!name) return res.status(400).json({ success: false, message: 'Give the folder a name.' });
    changes.name = name;
  }
  if (body.parentId !== undefined) {
    const parentId = body.parentId || null;
    if (parentId) {
      const parent = await db.getFolder(parentId);
      if (!parent) return res.status(400).json({ success: false, message: 'The folder to move it into no longer exists.' });
      if (parent.clientId !== folder.clientId) {
        return res.status(400).json({ success: false, message: 'Folders move within the same client.' });
      }
      if (await db.isInsideFolder(parent.id, folder.id)) {
        return res.status(400).json({ success: false, message: "A folder can't go inside itself." });
      }
    }
    changes.parentId = parentId;
  }
  const name = changes.name ?? folder.name;
  const parentId = changes.parentId !== undefined ? changes.parentId : folder.parentId;
  if (await db.folderNameTaken(folder.clientId, parentId, name, folder.id)) {
    return res.status(409).json({ success: false, message: `There is already a folder called "${name}" there.` });
  }
  const updated = await db.updateFolder(folder.id, changes);
  return res.json({ success: true, message: 'Folder updated.', folder: publicFolder(updated, req.user) });
});

// DELETE /api/files/folders/:id: the folder goes; what was in it moves up a level.
router.delete('/folders/:id', async (req, res) => {
  const folder = await db.getFolder(req.params.id);
  if (!folder) return res.status(404).json({ success: false, message: 'Folder not found.' });
  if (!canEditFolder(req.user, folder)) {
    return res.status(403).json({ success: false, message: 'Only the owner, a Project Leader or whoever made this folder can delete it.' });
  }
  const result = await db.removeFolder(folder.id);
  if (!result) return res.status(404).json({ success: false, message: 'Folder not found.' });
  const kept = result.moved + result.subfolders;
  return res.json({
    success: true,
    message: kept ? `${folder.name} removed. What was in it moved up one level.` : `${folder.name} removed.`,
    moved: result.moved,
    subfolders: result.subfolders
  });
});

// ---------- Uploading straight to storage ----------
// 1. POST /uploads says where to PUT each part and gives back a signed ticket.
// 2. The browser sends the parts to storage.
// 3. POST /uploads/complete with the ticket checks the file and adds it.
// Nothing is saved in the database until step 3, so an upload that stops
// halfway never shows up; R2 throws its parts away by itself.

const TICKET_MS = 6 * 3600 * 1000; // as long as the part links work
const makeTicket = (data) => {
  const body = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${body}.${sign(`file-upload:${body}`)}`;
};
// The ticket's contents, if we made it, for this person, and it's still valid.
const readTicket = (ticket, user) => {
  if (typeof ticket !== 'string' || ticket.length > 4000) return null;
  const [body, sig] = ticket.split('.');
  if (!body || !sig || !safeEqual(sign(`file-upload:${body}`), sig)) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  return data.exp > Date.now() && data.userId === user.id && data.workspaceId === user.workspaceId ? data : null;
};
const BAD_TICKET = 'This upload has expired. Start it again.';
const wrongType = (name) => (typeOf({ name })
  ? `${name} doesn't look like a real .${extOf(name)} file.`
  : `That file type isn't supported. Upload ${ACCEPTED}, or add a link instead.`);

// POST /api/files/uploads  { name, size, clientId?, folderId?, taskId?, category? }
router.post('/uploads', requireConfirmedEmail, async (req, res) => {
  const body = req.body || {};
  if (direct.mode() === 'off') return res.status(503).json({ success: false, message: new storage.StorageUnavailableError().message });
  const name = cleanName(body.name, '');
  const type = typeOf({ name });
  if (!type) return res.status(400).json({ success: false, message: wrongType(name) });
  const size = Number(body.size);
  if (!Number.isInteger(size) || size <= 0) return res.status(400).json({ success: false, message: `${name} is empty.` });
  if (size > MAX_FILE) {
    return res.status(413).json({ success: false, message: `Files can be up to ${MAX_FILE / 1024 ** 2} MB. Add bigger ones as a link.` });
  }
  const { placement, error } = await resolvePlacement(req.user, body);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });
  const full = await noRoomFor(size);
  if (full) return res.status(413).json({ success: false, message: full });

  const id = newFileId();
  const key = `files/${req.user.workspaceId}/${id}.${extOf(name)}`;
  const { uploadId, partSize, parts } = await direct.startUpload({ key, size, contentType: type.mime });
  const ticket = makeTicket({
    id, key, uploadId, name, size, placement, userId: req.user.id, workspaceId: req.user.workspaceId, exp: Date.now() + TICKET_MS
  });
  return res.status(201).json({ success: true, upload: { partSize, parts }, ticket });
});

// POST /api/files/uploads/complete  { ticket, parts: [{ partNumber, etag }] }
router.post('/uploads/complete', async (req, res) => {
  const t = readTicket(req.body?.ticket, req.user);
  if (!t) return res.status(400).json({ success: false, message: BAD_TICKET });
  const added = (file) => res.status(201).json({ success: true, message: `${file.name} uploaded.`, file: publicFile(file, req.user) });
  const already = await db.getFileById(t.id); // asked twice, e.g. the first answer got lost
  if (already) return added(already);

  const parts = Array.isArray(req.body.parts) ? req.body.parts : [];
  const ok = parts.length > 0 && parts.length <= 100
    && parts.every((p) => Number.isInteger(p?.partNumber) && p.partNumber > 0 && typeof p.etag === 'string' && p.etag.length < 200);
  if (!ok) return res.status(400).json({ success: false, message: 'The upload is not complete. Try it again.' });
  try {
    await direct.completeUpload({ key: t.key, uploadId: t.uploadId, parts });
  } catch (err) {
    console.warn('Could not complete a file upload:', err.name, err.message);
    return res.status(400).json({ success: false, message: `${t.name} did not arrive in one piece. Try it again.` });
  }

  // Now it's in storage: keep it only if it's what was promised.
  const refuse = async (status, message) => {
    await direct.remove({ key: t.key, status: 'ready' });
    return res.status(status).json({ success: false, message });
  };
  try {
    if (await direct.storedSize(t.key) !== t.size) return await refuse(400, `${t.name} did not arrive in one piece. Try it again.`);
    const type = typeOf(t);
    if (!type.check(await direct.readStart(t.key))) return await refuse(400, wrongType(t.name));
    const { placement, error } = await resolvePlacement(req.user, t.placement); // it may be gone by now
    if (error) return await refuse(...error);
    const full = await noRoomFor(t.size);
    if (full) return await refuse(413, full);
    return added(await db.createFile({
      id: t.id, ...placement, name: t.name, size: t.size, mimeType: type.mime, storageKey: t.key, kind: 'upload',
      uploadedBy: req.user.id, uploadedByName: req.user.name
    }, req.user));
  } catch (err) {
    const saved = await db.getFileById(t.id).catch(() => null); // the same request, twice at once
    if (saved) return added(saved);
    await direct.remove({ key: t.key, status: 'ready' });
    throw err;
  }
});

// POST /api/files/uploads/cancel  { ticket }: throws away an unfinished upload.
router.post('/uploads/cancel', async (req, res) => {
  const t = readTicket(req.body?.ticket, req.user);
  if (!t) return res.status(400).json({ success: false, message: BAD_TICKET });
  if (!(await db.getFileById(t.id))) await direct.remove({ key: t.key, uploadId: t.uploadId, status: 'uploading' });
  return res.json({ success: true });
});

// POST /api/files?clientId=&folderId=&taskId=&category=
// Body: the raw file bytes. File name in X-File-Name (URI-encoded).
router.post('/', requireConfirmedEmail, express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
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
  if (!type || !type.check(buffer)) return res.status(400).json({ success: false, message: wrongType(name) });

  const { placement, error } = await resolvePlacement(req.user, req.query);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });

  const full = await noRoomFor(buffer.length);
  if (full) return res.status(413).json({ success: false, message: full });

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

const notStored = (res, file) =>
  res.status(404).json({ success: false, message: `${file.name} isn’t in this server’s storage. Upload it again.` });

// A short-lived address the browser can read the file from without signing in.
// Files that could run scripts never open in the page; they download.
const directUrl = (file, download) => {
  const type = typeOf(file);
  return direct.fileUrl(file.storageKey, {
    id: file.id, name: file.name, mimeType: type?.mime || 'application/octet-stream',
    download: download || !type?.inline, ttlSeconds: 3600, route: 'library'
  });
};

// GET /api/files/:id/link?download=1: { url } straight to storage, or url: null
// for files that only come through the API (GET /api/files/:id).
router.get('/:id/link', async (req, res) => {
  const file = await db.getFileById(req.params.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  res.set('Cache-Control', 'private, no-store');
  if (file.kind === 'link') return res.json({ success: true, url: file.linkUrl });
  if (!storage.isDirect(file.storageKey)) return res.json({ success: true, url: null });
  try {
    await direct.storedSize(file.storageKey);
  } catch (err) {
    if (direct.isMissing(err)) return notStored(res, file);
    throw err;
  }
  return res.json({ success: true, url: await directUrl(file, !!req.query.download) });
});

// GET /api/files/:id: the file itself (uploads only; links open directly).
router.get('/:id', async (req, res) => {
  const file = await db.getFileById(req.params.id);
  if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
  if (!(await canSeeFile(req.user, file))) {
    return res.status(403).json({ success: false, message: 'You do not have access to this file.' });
  }
  if (file.kind === 'link') return res.json({ success: true, url: file.linkUrl });

  if (storage.isDirect(file.storageKey)) return res.redirect(302, await directUrl(file, !!req.query.download));

  let buffer;
  try {
    buffer = await storage.read({ key: file.storageKey, url: file.storageUrl });
  } catch (err) {
    // Added on a computer that keeps files on its own disk, or gone from storage.
    if (err.code !== 'ENOENT') throw err;
    return notStored(res, file);
  }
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
  // Moving: into a folder (which decides the client), or to the top of a client.
  if (body.folderId !== undefined || body.clientId !== undefined) {
    let clientId = body.clientId !== undefined ? body.clientId || null : file.clientId;
    let folderId = null;
    if (body.folderId) {
      const folder = await db.getFolder(body.folderId);
      if (!folder) return res.status(400).json({ success: false, message: 'That folder does not exist.' });
      folderId = folder.id;
      clientId = folder.clientId;
    } else if (body.folderId === undefined && clientId === file.clientId) {
      folderId = file.folderId; // only the name or category changed
    }
    if (clientId !== file.clientId) {
      if (file.taskId) {
        return res.status(400).json({ success: false, message: "This file belongs to a task, so it stays with that task's client." });
      }
      if (!isLead(req.user)) {
        return res.status(403).json({ success: false, message: 'Only the owner or a Project Leader can move files between clients.' });
      }
      if (clientId && !(await db.getClientById(clientId))) {
        return res.status(400).json({ success: false, message: 'That client does not exist.' });
      }
    }
    changes.clientId = clientId;
    changes.folderId = folderId;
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
  const done = await bin.put({ kind: 'files', ids: [existing.id], name: existing.name, user: req.user });
  if (!done) return res.status(404).json({ success: false, message: 'File not found.' });
  return res.json({ success: true, message: `${existing.name} deleted. The owner can bring it back for 7 days.` });
});

// Never send storage locations to the browser.
const publicFile = (f, user = null) => ({
  id: f.id,
  kind: f.kind,
  clientId: f.clientId,
  clientName: f.clientName,
  taskId: f.taskId,
  taskTitle: f.taskTitle,
  folderId: f.folderId,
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

const publicFolder = (d, user) => ({ ...d, canEdit: canEditFolder(user, d) });

module.exports = router;
