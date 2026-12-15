// Client video review (Frame.io-style).
//
//   /api/reviews        the team: drafts, timecoded comments, share links
//   /api/review-links   the client, through a share link (no account)
//   /api/review-media   signed video playback and local upload parts
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const asyncRouter = require('../utils/asyncRouter');
const db = require('../services/db');
const reviewDb = require('../services/reviewDb');
const storage = require('../services/videoStorage');
const { authenticateToken } = require('../middleware/auth');
const { canAccessTask } = require('../utils/taskAccess');
const { sign, verifyExpiring, safeEqual, reviewLinkToken, parseReviewLinkToken } = require('../utils/signing');

const VIDEO_TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// ---------- Input checks shared by team and client ----------

const cleanText = (value, max) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max) : '');

// Drawings are strokes in 0..1 coordinates of the video frame, so they line
// up at any player size: { strokes: [{ c: '#e5461c', w: 4, p: [[x, y], ...] }] }
const cleanDrawing = (drawing) => {
  if (drawing == null) return { value: null };
  if (typeof drawing !== 'object' || !Array.isArray(drawing.strokes)) return { error: 'Drawing is not valid.' };
  if (drawing.strokes.length > 60) return { error: 'Too many strokes in the drawing.' };
  const strokes = [];
  let points = 0;
  for (const s of drawing.strokes) {
    if (!s || !Array.isArray(s.p) || s.p.length < 1) return { error: 'Drawing is not valid.' };
    points += s.p.length;
    if (points > 6000) return { error: 'The drawing is too detailed.' };
    const p = [];
    for (const pt of s.p) {
      if (!Array.isArray(pt) || pt.length !== 2) return { error: 'Drawing is not valid.' };
      const [x, y] = pt.map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) {
        return { error: 'Drawing is not valid.' };
      }
      p.push([Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
    }
    const w = Number(s.w);
    strokes.push({
      c: COLOR_RE.test(s.c || '') ? s.c : '#e5461c',
      w: Number.isFinite(w) ? Math.min(Math.max(w, 1), 24) : 4,
      ...(s.t === 'arrow' ? { t: 'arrow' } : {}),
      p
    });
  }
  return { value: strokes.length ? { strokes } : null };
};

// Validates a new comment against its draft. Returns { data } or { error }.
const readComment = async (asset, body) => {
  const text = cleanText(body.body, 2000);
  if (!text) return { error: 'Write a comment first.' };
  let parentId = null;
  if (body.parentId) {
    const parent = await reviewDb.getComment(body.parentId);
    if (!parent || parent.assetId !== asset.id || parent.parentId) return { error: 'That comment no longer exists.' };
    parentId = parent.id;
  }
  let timeMs = null;
  if (!parentId && body.timeMs !== undefined && body.timeMs !== null) {
    timeMs = Number(body.timeMs);
    const max = (asset.durationMs || 4 * 3600 * 1000) + 1000;
    if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs > max) return { error: 'The comment time is outside the video.' };
  }
  const drawing = parentId ? { value: null } : cleanDrawing(body.drawing);
  if (drawing.error) return { error: drawing.error };
  return { data: { assetId: asset.id, parentId, timeMs, body: text, drawing: drawing.value } };
};

// ---------- What the browser gets ----------

const publicAsset = async (a, { allowDownload = true } = {}) => ({
  id: a.id,
  version: a.version,
  name: a.name,
  size: a.size,
  mimeType: a.mimeType,
  durationMs: a.durationMs,
  width: a.width,
  height: a.height,
  fps: a.fps,
  status: a.status,
  decision: a.decision,
  decisionBy: a.decisionBy,
  decisionNote: a.decisionNote,
  decidedAt: a.decidedAt,
  uploadedBy: a.uploadedBy,
  uploadedByName: a.uploadedByName,
  createdAt: a.createdAt,
  playbackUrl: a.status === 'ready' ? await storage.playbackUrl(a.storageKey, { assetId: a.id }) : null,
  downloadUrl: a.status === 'ready' && allowDownload
    ? await storage.playbackUrl(a.storageKey, { assetId: a.id, download: true, fileName: a.name })
    : null
});

const publicComment = (c, { forGuest = false } = {}) => ({
  id: c.id,
  assetId: c.assetId,
  parentId: c.parentId,
  timeMs: c.timeMs,
  body: c.body,
  drawing: c.drawing,
  internal: forGuest ? undefined : c.internal,
  authorType: c.authorType,
  authorName: c.authorName,
  userId: forGuest ? undefined : c.userId,
  resolved: !!c.resolvedAt,
  resolvedBy: c.resolvedBy,
  createdAt: c.createdAt
});

const publicLink = (l) => ({
  id: l.id,
  token: reviewLinkToken(l.id),
  hasPassword: l.hasPassword,
  allowDownload: l.allowDownload,
  expiresAt: l.expiresAt,
  lastOpenedAt: l.lastOpenedAt,
  createdAt: l.createdAt
});

// A client's Approve / Request changes moves the task like a manager's would.
const applyDecision = async ({ task, asset, decision, note, actor }) => {
  const latest = (await reviewDb.listAssets(task.id, { readyOnly: true })).pop();
  if (!latest || latest.id !== asset.id) return { error: [400, 'Only the latest version can be approved or sent back.'] };
  if (task.status === 'finished') return { error: [400, 'This task is already approved.'] };
  if (decision === 'changes_requested' && !note) {
    const open = (await reviewDb.listComments([asset.id], { includeInternal: false })).filter((c) => !c.resolvedAt);
    if (!open.length) return { error: [400, 'Add a note or a comment on the video saying what to change.'] };
  }

  const updated = await reviewDb.setDecision(asset.id, { decision, by: actor.name, note });
  const label = `v${asset.version}`;
  if (decision === 'approved') {
    const now = new Date().toISOString();
    await db.addComment(task.id, { content: `Approved ${label}${note ? `: ${note}` : '.'}` }, actor);
    await db.updateTask(task.id, { status: 'finished', approvedAt: now, finishedAt: now }, actor, {
      action: 'TASK_APPROVED', message: `${actor.name} approved ${label} on the review link. Task completed.`
    });
  } else {
    const open = (await reviewDb.listComments([asset.id], { includeInternal: false })).filter((c) => !c.resolvedAt && !c.parentId);
    const summary = `Changes requested on ${label}${open.length ? ` (${open.length} comment${open.length === 1 ? '' : 's'} on the video)` : ''}${note ? `: ${note}` : '.'}`;
    await db.addComment(task.id, { content: summary, isChangeRequest: true }, actor);
    await db.updateTask(task.id, { status: 'changes_requested' }, actor, {
      action: 'CHANGES_REQUESTED', message: `${actor.name} requested changes on ${label} via the review link.`
    });
  }

  const recipients = [...new Set([task.assignedTo, task.managerId || task.createdBy].filter(Boolean))]
    .filter((id) => id !== actor.id);
  for (const recipientId of recipients) {
    await db.createNotification({
      recipientId,
      type: decision === 'approved' ? 'TASK_APPROVED' : 'CHANGES_REQUESTED',
      title: decision === 'approved' ? `Client approved ${label}` : `Client asked for changes on ${label}`,
      message: `${actor.name} ${decision === 'approved' ? 'approved' : 'requested changes on'} "${task.title}".${note ? ` "${note.slice(0, 140)}"` : ''}`,
      taskId: task.id
    });
  }
  return { asset: updated };
};

// ---------- Simple in-memory rate limits (per server instance) ----------

const hits = new Map();
const limited = (key, max, windowMs) => {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
};

// =====================================================================
// Team routes: /api/reviews
// =====================================================================
const team = asyncRouter();
team.use(authenticateToken);

const loadTask = async (req, res) => {
  const task = await db.getTaskById(req.params.taskId);
  if (!task) { fail(res, 404, 'Task not found.'); return null; }
  if (!(await canAccessTask(req.user, task))) { fail(res, 403, 'You do not have access to this task.'); return null; }
  return task;
};

const loadAsset = async (req, res) => {
  const asset = await reviewDb.getAsset(req.params.id);
  if (!asset) { fail(res, 404, 'That draft no longer exists.'); return null; }
  const task = await db.getTaskById(asset.taskId);
  if (!task || !(await canAccessTask(req.user, task))) { fail(res, 403, 'You do not have access to this task.'); return null; }
  return { asset, task };
};

const canUpload = (user, task) => user.role !== 'employee' || task.assignedTo === user.id;
const canShare = (user) => user.role === 'owner' || user.role === 'manager';

team.get('/status', (req, res) => {
  res.json({ success: true, storage: storage.mode(), uploads: storage.mode() !== 'off', maxBytes: storage.maxBytes() });
});

// Everything the review page needs for one task. Polled every few seconds.
team.get('/tasks/:taskId', async (req, res) => {
  const task = await loadTask(req, res);
  if (!task) return;
  const assets = await reviewDb.listAssets(task.id);
  const visible = assets.filter((a) => a.status === 'ready' || a.uploadedBy === req.user.id);
  const comments = await reviewDb.listComments(visible.map((a) => a.id));
  const links = canShare(req.user) ? await reviewDb.listLinks(task.id) : [];
  return res.json({
    success: true,
    task: {
      id: task.id, title: task.title, status: task.status, clientId: task.clientId, clientName: task.clientName,
      assignedTo: task.assignedTo, deadline: task.deadline
    },
    assets: await Promise.all(visible.map((a) => publicAsset(a))),
    comments: comments.map((c) => publicComment(c)),
    links: links.map(publicLink),
    can: { upload: canUpload(req.user, task), share: canShare(req.user) },
    storage: { mode: storage.mode(), maxBytes: storage.maxBytes() }
  });
});

// Start uploading a new draft. The browser sends the parts straight to
// storage, then calls /complete.
team.post('/tasks/:taskId/uploads', async (req, res) => {
  const task = await loadTask(req, res);
  if (!task) return;
  if (!canUpload(req.user, task)) return fail(res, 403, 'Only the person assigned, a manager or the owner can upload drafts.');
  if (storage.mode() === 'off') return fail(res, 503, new storage.VideoStorageUnavailableError().message);

  const b = req.body || {};
  const name = cleanText(b.name, 160).replace(/[\\/]+/g, ' ');
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const mimeType = VIDEO_TYPES[ext];
  if (!name || !mimeType) return fail(res, 400, 'Upload the draft as an MP4, MOV or WebM video.');
  const size = Number(b.size);
  if (!Number.isInteger(size) || size <= 0) return fail(res, 400, 'The file size is missing.');
  if (size > storage.maxBytes()) {
    return fail(res, 400, `Drafts can be up to ${Math.round(storage.maxBytes() / 1024 ** 3)} GB. Export a smaller review copy (H.264, 1080p).`);
  }
  const int = (v, max) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= max ? Math.round(Number(v)) : null);
  const fpsNum = Number(b.fps);
  const fps = Number.isFinite(fpsNum) && fpsNum >= 1 && fpsNum <= 120 ? Math.round(fpsNum * 1000) / 1000 : 30;

  const id = `ra_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const storageKey = `review/${task.id}/${id}.${ext}`;
  let asset = await reviewDb.createAsset({
    id, taskId: task.id, name, size, mimeType,
    durationMs: int(b.durationMs, 6 * 3600 * 1000), width: int(b.width, 16384), height: int(b.height, 16384), fps,
    storageKey, uploadedBy: req.user.id, uploadedByName: req.user.name
  });
  let upload;
  try {
    upload = await storage.startUpload({ key: storageKey, size, contentType: mimeType });
  } catch (err) {
    await reviewDb.deleteAsset(asset.id);
    if (err.code === 'VIDEO_STORAGE_UNAVAILABLE') return fail(res, 503, err.message);
    throw err;
  }
  await reviewDb.setUploadId(asset.id, upload.uploadId);
  asset = { ...asset, uploadId: upload.uploadId };
  return res.status(201).json({
    success: true,
    asset: await publicAsset(asset),
    upload: { partSize: upload.partSize, parts: upload.parts, direct: storage.mode() === 'r2' }
  });
});

team.post('/assets/:id/complete', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const { asset, task } = found;
  if (asset.uploadedBy !== req.user.id) return fail(res, 403, 'Only the person uploading can finish this upload.');
  if (asset.status === 'ready') return res.json({ success: true, asset: await publicAsset(asset) });

  const parts = Array.isArray(req.body?.parts) ? req.body.parts : [];
  const expected = Math.max(1, Math.ceil(asset.size / storage.partSizeFor(asset.size)));
  const clean = parts
    .map((p) => ({ partNumber: Number(p.partNumber), etag: typeof p.etag === 'string' ? p.etag.slice(0, 200) : '' }))
    .filter((p) => Number.isInteger(p.partNumber) && p.partNumber >= 1 && p.etag);
  if (clean.length !== expected || new Set(clean.map((p) => p.partNumber)).size !== expected) {
    return fail(res, 400, 'Some parts of the upload are missing. Try the upload again.');
  }
  try {
    await storage.completeUpload({ key: asset.storageKey, uploadId: asset.uploadId, parts: clean });
    const stored = await storage.storedSize(asset.storageKey);
    if (stored !== asset.size) return fail(res, 400, 'The uploaded file is incomplete. Try the upload again.');
  } catch (err) {
    if (err.status === 400) return fail(res, 400, err.message);
    throw err;
  }
  const ready = await reviewDb.markReady(asset.id);
  await db.updateTask(task.id, {}, req.user, {
    action: 'FILE_UPLOADED', message: `${req.user.name} uploaded draft v${ready.version} (${ready.name}) for review.`
  });
  return res.json({ success: true, message: `Draft v${ready.version} is ready.`, asset: await publicAsset(ready) });
});

// Remove a draft (or a failed upload). Owner, or whoever uploaded it.
team.delete('/assets/:id', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const { asset } = found;
  if (req.user.role !== 'owner' && asset.uploadedBy !== req.user.id) {
    return fail(res, 403, 'Only the owner or the person who uploaded this draft can delete it.');
  }
  await reviewDb.deleteAsset(asset.id);
  await storage.remove({ key: asset.storageKey, uploadId: asset.uploadId, status: asset.status });
  return res.json({ success: true, message: `v${asset.version} deleted.` });
});

team.post('/assets/:id/comments', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const { asset } = found;
  if (asset.status !== 'ready') return fail(res, 400, 'This draft is still uploading.');
  const { data, error } = await readComment(asset, req.body || {});
  if (error) return fail(res, 400, error);
  const comment = await reviewDb.createComment({
    ...data, internal: !!req.body.internal && !data.parentId, authorType: 'team',
    userId: req.user.id, authorName: req.user.name
  });
  return res.status(201).json({ success: true, comment: publicComment(comment) });
});

const loadComment = async (req, res) => {
  const comment = await reviewDb.getComment(req.params.id);
  if (!comment) { fail(res, 404, 'That comment no longer exists.'); return null; }
  req.params.id = comment.assetId;
  const found = await loadAsset(req, res);
  return found ? { comment, ...found } : null;
};

team.patch('/comments/:id', async (req, res) => {
  const found = await loadComment(req, res);
  if (!found) return;
  if (typeof req.body?.resolved !== 'boolean') return fail(res, 400, 'Nothing to change.');
  const comment = await reviewDb.setResolved(found.comment.id, req.body.resolved, req.user.name);
  return res.json({ success: true, comment: publicComment(comment) });
});

team.delete('/comments/:id', async (req, res) => {
  const found = await loadComment(req, res);
  if (!found) return;
  if (req.user.role !== 'owner' && found.comment.userId !== req.user.id) {
    return fail(res, 403, 'You can only delete your own comments.');
  }
  await reviewDb.deleteComment(found.comment.id);
  return res.json({ success: true });
});

// Share links
team.post('/tasks/:taskId/links', async (req, res) => {
  const task = await loadTask(req, res);
  if (!task) return;
  if (!canShare(req.user)) return fail(res, 403, 'Only the owner or a manager can share drafts with the client.');
  const b = req.body || {};
  let expiresAt = null;
  if (b.expiresInDays !== undefined && b.expiresInDays !== null && b.expiresInDays !== '') {
    const days = Number(b.expiresInDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) return fail(res, 400, 'Expiry must be 1 to 365 days.');
    expiresAt = new Date(Date.now() + days * 864e5).toISOString();
  }
  let passwordHash = null;
  if (b.password) {
    if (typeof b.password !== 'string' || b.password.length < 4 || b.password.length > 64) {
      return fail(res, 400, 'Use a password of 4 to 64 characters.');
    }
    passwordHash = await bcrypt.hash(b.password, 10);
  }
  const link = await reviewDb.createLink({ taskId: task.id, passwordHash, allowDownload: !!b.allowDownload, expiresAt, createdBy: req.user.id });
  return res.status(201).json({ success: true, link: publicLink(link) });
});

team.delete('/links/:id', async (req, res) => {
  const link = await reviewDb.getLink(req.params.id);
  if (!link) return fail(res, 404, 'Link not found.');
  req.params.taskId = link.taskId;
  const task = await loadTask(req, res);
  if (!task) return;
  if (!canShare(req.user)) return fail(res, 403, 'Only the owner or a manager can turn off review links.');
  await reviewDb.revokeLink(link.id);
  return res.json({ success: true, message: 'Link turned off.' });
});

// =====================================================================
// Client routes: /api/review-links/:token
// =====================================================================
const client = asyncRouter({ mergeParams: true });

const SESSION_HOURS = 12;
const makeSession = (linkId, name) => {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  const payload = Buffer.from(JSON.stringify({ l: linkId, n: name, e: exp })).toString('base64url');
  return `${payload}.${sign(`guest:${payload}`)}`;
};
const readSession = (token, linkId) => {
  if (typeof token !== 'string') return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sign(`guest:${payload}`), sig)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (s.l !== linkId || s.e < Date.now() || typeof s.n !== 'string') return null;
    return { name: s.n };
  } catch {
    return null;
  }
};

// Resolves the link in the URL. Sends the error itself and returns null when
// the link is wrong, turned off or expired.
const loadLink = async (req, res) => {
  const id = parseReviewLinkToken(req.params.token);
  const link = id ? await reviewDb.getLink(id) : null;
  if (!link || link.revokedAt) { fail(res, 404, 'This review link is not valid any more. Ask the agency for a new one.'); return null; }
  if (link.expiresAt && new Date(link.expiresAt) < new Date()) { fail(res, 410, 'This review link has expired. Ask the agency for a new one.'); return null; }
  const task = await db.getTaskById(link.taskId);
  if (!task) { fail(res, 404, 'This review is no longer available.'); return null; }
  return { link, task };
};

const requireGuest = async (req, res) => {
  const found = await loadLink(req, res);
  if (!found) return null;
  const session = readSession(req.get('X-Review-Session'), found.link.id);
  if (!session) { fail(res, 401, 'Enter your name to review.'); return null; }
  return { ...found, guest: session, actor: { id: null, name: `${session.name} (client)`, role: 'client' } };
};

client.get('/', async (req, res) => {
  const found = await loadLink(req, res);
  if (!found) return;
  const { link, task } = found;
  return res.json({
    success: true,
    review: { title: task.title, clientName: task.clientName, needsPassword: link.hasPassword }
  });
});

client.post('/session', async (req, res) => {
  const found = await loadLink(req, res);
  if (!found) return;
  if (limited(`session:${req.ip}`, 20, 10 * 60 * 1000)) return fail(res, 429, 'Too many attempts. Wait a few minutes and try again.');
  const name = cleanText(req.body?.name, 60).replace(/\s+/g, ' ');
  if (name.length < 2) return fail(res, 400, 'Enter your name so the team knows who left the notes.');
  if (found.link.hasPassword) {
    const ok = typeof req.body?.password === 'string' && (await bcrypt.compare(req.body.password, found.link.passwordHash));
    if (!ok) return fail(res, 401, 'That password is not right.');
  }
  await reviewDb.touchLink(found.link.id);
  return res.json({ success: true, session: makeSession(found.link.id, name), name });
});

client.get('/review', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const { link, task } = found;
  const assets = await reviewDb.listAssets(task.id, { readyOnly: true });
  const comments = await reviewDb.listComments(assets.map((a) => a.id), { includeInternal: false });
  return res.json({
    success: true,
    task: { title: task.title, clientName: task.clientName, status: task.status },
    assets: await Promise.all(assets.map((a) => publicAsset(a, { allowDownload: link.allowDownload }))),
    comments: comments.map((c) => publicComment(c, { forGuest: true }))
  });
});

client.post('/comments', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  if (limited(`comment:${found.link.id}:${req.ip}`, 60, 10 * 60 * 1000)) {
    return fail(res, 429, 'That is a lot of comments at once. Wait a minute and try again.');
  }
  const asset = await reviewDb.getAsset(req.body?.assetId);
  if (!asset || asset.taskId !== found.task.id || asset.status !== 'ready') return fail(res, 404, 'That draft is not part of this review.');
  if (req.body.parentId) {
    const parent = await reviewDb.getComment(req.body.parentId);
    if (parent?.internal) return fail(res, 404, 'That comment no longer exists.');
  }
  const { data, error } = await readComment(asset, req.body);
  if (error) return fail(res, 400, error);
  const comment = await reviewDb.createComment({
    ...data, authorType: 'guest', authorName: found.guest.name, linkId: found.link.id
  });
  return res.status(201).json({ success: true, comment: publicComment(comment, { forGuest: true }) });
});

client.post('/decision', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const decision = req.body?.decision;
  if (!['approved', 'changes_requested'].includes(decision)) return fail(res, 400, 'Choose Approve or Request changes.');
  const asset = await reviewDb.getAsset(req.body?.assetId);
  if (!asset || asset.taskId !== found.task.id || asset.status !== 'ready') return fail(res, 404, 'That draft is not part of this review.');
  const note = cleanText(req.body.note, 1000);
  const result = await applyDecision({ task: found.task, asset, decision, note, actor: found.actor });
  if (result.error) return fail(res, result.error[0], result.error[1]);
  return res.json({
    success: true,
    message: decision === 'approved' ? 'Approved. The team has been told.' : 'Sent back to the team with your notes.',
    asset: await publicAsset(result.asset, { allowDownload: found.link.allowDownload })
  });
});

// =====================================================================
// Media: /api/review-media (signed URLs; used in local mode)
// =====================================================================
const media = asyncRouter();

// The browser PUTs each part of a draft here when running locally (R2 takes
// the parts directly in production).
media.put(
  '/parts/:key/:n',
  express.raw({ type: () => true, limit: storage.partSizeFor(storage.maxBytes()) + 1024 * 1024 }),
  async (req, res) => {
    const key = req.params.key;
    const n = Number(req.params.n);
    if (!/^[\w.-]+$/.test(key) || !Number.isInteger(n) || n < 1) return fail(res, 400, 'Bad upload part.');
    if (!verifyExpiring(`part:${key}:${n}:${req.query.exp}`, req.query.exp, req.query.sig)) {
      return fail(res, 403, 'This upload link has expired. Start the upload again.');
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return fail(res, 400, 'Empty upload part.');
    const etag = await storage.writeLocalPart(key, n, req.body);
    res.set('ETag', etag);
    res.set('Access-Control-Expose-Headers', 'ETag');
    return res.status(200).end();
  }
);

media.get('/:assetId', async (req, res) => {
  const { assetId } = req.params;
  const d = req.query.d === '1' ? 1 : 0;
  if (!verifyExpiring(`media:${assetId}:${d}:${req.query.exp}`, req.query.exp, req.query.sig)) {
    return fail(res, 403, 'This video link has expired. Reload the page.');
  }
  const asset = await reviewDb.getAsset(assetId);
  if (!asset || asset.status !== 'ready') return fail(res, 404, 'Video not found.');
  if (storage.mode() === 'r2') {
    return res.redirect(302, await storage.playbackUrl(asset.storageKey, { assetId, download: !!d, fileName: asset.name }));
  }
  res.set({
    'Content-Type': asset.mimeType,
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    ...(d ? { 'Content-Disposition': `attachment; filename="${asset.name.replace(/[^\w.\- ]+/g, '_')}"` } : {})
  });
  // sendFile answers Range requests, so the player can seek anywhere.
  return res.sendFile(storage.localPath(asset.storageKey), { acceptRanges: true, lastModified: false }, (err) => {
    if (err && !res.headersSent) fail(res, 404, 'Video not found.');
  });
});

module.exports = { team, client, media };
