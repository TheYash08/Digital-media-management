// Client video review (Frame.io-style).
//
//   /api/reviews        the team: projects, folders, videos, comments, links
//   /api/review-links   the client, through a share link (no account)
//   /api/review-media   signed video playback and local upload parts
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const asyncRouter = require('../utils/asyncRouter');
const { inWorkspace } = require('../db/pool');
const db = require('../services/db');
const reviewDb = require('../services/reviewDb');
const storage = require('../services/videoStorage');
const realtime = require('../services/realtime');
const rateLimit = require('../services/rateLimit');
const { noRoomFor } = require('../services/quota');
const bin = require('../services/bin');
const { authenticateToken, requireConfirmedEmail } = require('../middleware/auth');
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

// ---------- Files and voice notes on comments ----------

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 10;
const MAX_VOICE_MS = 5 * 60 * 1000;
// Only these can be attached. The type comes from here, never from the
// browser, so nothing is ever served as a web page.
const FILE_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', srt: 'text/plain', vtt: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  psd: 'application/octet-stream', ai: 'application/octet-stream', zip: 'application/zip',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm'
};
const VOICE_TYPES = { m4a: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg' };
const OPENS_HERE = /^(image\/(?!heic)|audio\/|video\/|application\/pdf)/;

const removeAttachments = async (files) => {
  for (let i = 0; i < files.length; i += 5) {
    await Promise.all(files.slice(i, i + 5).map((f) =>
      storage.remove({ key: f.storageKey, uploadId: f.uploadId, status: f.status }).catch(() => {})));
  }
};

// Reserve a file and say where the browser should send it. owner: { userId } or { linkId }.
const startAttachment = async (res, asset, body, owner) => {
  if (storage.mode() === 'off') return fail(res, 503, new storage.VideoStorageUnavailableError().message);
  const kind = body.kind === 'voice' ? 'voice' : 'file';
  const name = cleanText(body.name, 160).replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ');
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const mimeType = Object.hasOwn(kind === 'voice' ? VOICE_TYPES : FILE_TYPES, ext) ? (kind === 'voice' ? VOICE_TYPES : FILE_TYPES)[ext] : null;
  if (!mimeType) return fail(res, 400, 'That kind of file can’t be attached. Use a picture, PDF, document, audio, video or ZIP.');
  const size = Number(body.size);
  if (!Number.isInteger(size) || size <= 0) return fail(res, 400, 'That file is empty.');
  if (size > MAX_FILE_BYTES) return fail(res, 400, 'Files on a comment can be up to 25 MB.');
  const full = await noRoomFor(size);
  if (full) return fail(res, 413, full);
  let durationMs = null;
  let peaks = null;
  if (kind === 'voice') {
    durationMs = Math.round(Number(body.durationMs));
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > MAX_VOICE_MS + 2000) return fail(res, 400, 'A voice note can be up to 5 minutes.');
    if (Array.isArray(body.peaks)) peaks = body.peaks.slice(0, 64).map((n) => Math.min(100, Math.max(0, Math.round(Number(n)) || 0)));
  }
  const id = `rx_${crypto.randomBytes(16).toString('hex')}`;
  const storageKey = `review/files/${id}.${ext}`;
  const upload = await storage.startUpload({ key: storageKey, size, contentType: mimeType });
  await reviewDb.createAttachment({
    id, assetId: asset.id, kind, name, size, mimeType, durationMs, peaks, storageKey, storageMode: storage.mode(), uploadId: upload.uploadId, ...owner
  });
  // Now and then, clear out files that were uploaded but never sent.
  if (Math.random() < 0.05) reviewDb.takeUnsentAttachments().then(removeAttachments).catch(() => {});
  return res.status(201).json({ success: true, id, upload: { partSize: upload.partSize, parts: upload.parts } });
};

const finishAttachment = async (res, id, body, owner) => {
  const file = await reviewDb.getAttachment(id);
  if (!file || (owner.userId ? file.userId !== owner.userId : file.linkId !== owner.linkId)) return fail(res, 404, 'That upload no longer exists.');
  if (file.status === 'ready') return res.json({ success: true, id });
  const parts = (Array.isArray(body.parts) ? body.parts : []).slice(0, 10)
    .map((p) => ({ partNumber: Number(p?.partNumber), etag: typeof p?.etag === 'string' ? p.etag.slice(0, 200) : '' }))
    .filter((p) => Number.isInteger(p.partNumber) && p.partNumber >= 1 && p.etag);
  if (!parts.length) return fail(res, 400, 'The upload is incomplete. Try again.');
  try {
    await storage.completeUpload({ key: file.storageKey, uploadId: file.uploadId, parts });
  } catch (err) {
    if (err.status === 400) return fail(res, 400, err.message);
    throw err;
  }
  if ((await storage.storedSize(file.storageKey)) !== file.size) return fail(res, 400, 'The upload is incomplete. Try again.');
  await reviewDb.markAttachmentReady(id);
  return res.json({ success: true, id });
};

// ---------- Reactions ----------
const EMOJI = ['👍', '❤️', '🎉', '😂', '👀', '🔥', '👏', '✅'];
const guestActor = (linkId, name) => `g:${linkId}:${name.toLowerCase()}`;
const readReaction = (body) => (EMOJI.includes(body?.emoji) && typeof body.on === 'boolean' ? { emoji: body.emoji, on: body.on } : null);

// Validates a new comment against its draft. Returns { data } or { error }.
// owner says whose uploads may be attached: { userId } or { linkId }.
const readComment = async (asset, body, owner) => {
  const text = cleanText(body.body, 2000);
  const wanted = [...new Set((Array.isArray(body.attachments) ? body.attachments : []).filter((x) => typeof x === 'string'))];
  if (wanted.length > MAX_FILES) return { error: `A comment can have up to ${MAX_FILES} files.` };
  const files = await reviewDb.unsentAttachments(wanted, { assetId: asset.id, ...owner });
  if (files.length !== wanted.length) return { error: 'One of the files didn’t finish uploading. Add it again.' };
  if (!text && !files.length) return { error: 'Write a comment or record one first.' };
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
  return {
    data: { assetId: asset.id, parentId, timeMs, body: text, drawing: drawing.value, attachmentIds: wanted },
    // What a notification says when there are no words to quote.
    says: text ? `“${text.slice(0, 140)}”` : files.some((f) => f.kind === 'voice') ? 'Left a voice note' : 'Attached a file'
  };
};


// ---------- What the browser gets ----------

const RENDITION_ORDER = ['1080p', '720p', '540p'];
const copyName = (name, kind) => `${name.replace(/\.[a-z0-9]+$/i, '')}_${kind}.mp4`;

// A version whose file sits in other storage than this server's (e.g.
// uploaded on a computer without R2 keys, so it's only on that disk).
const elsewhere = (a) => !!a.storageMode && a.storageMode !== storage.mode();

// renditions: this version's smaller copies (from reviewDb.renditionsFor).
const publicAsset = async (a, opts = {}) => (elsewhere(a)
  ? {
    ...(await publicAssetHere({ ...a, status: 'elsewhere' }, { ...opts, renditions: [] })),
    status: a.status,
    unavailable: a.storageMode === 'local'
      ? 'This version was uploaded from a computer that keeps videos on its own disk, so it can’t be played here. Upload it again here, or move it to cloud storage.'
      : 'This version is stored somewhere this server can’t reach.'
  }
  : publicAssetHere(a, opts));

const publicAssetHere = async (a, { allowDownload = true, renditions = [], captions = false } = {}) => ({
  id: a.id,
  captions,
  itemId: a.itemId,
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
    : null,
  posterUrl: renditions.some((r) => r.kind === 'poster' && r.status === 'ready')
    ? await storage.playbackUrl(a.storageKey, { assetId: a.id, variant: 'poster' })
    : null,
  processing: renditions.some((r) => r.status === 'queued' || r.status === 'processing'),
  renditions: await Promise.all(renditions
    .filter((r) => r.kind !== 'poster' && r.status !== 'failed')
    .sort((x, y) => RENDITION_ORDER.indexOf(x.kind) - RENDITION_ORDER.indexOf(y.kind))
    .map(async (r) => ({
      kind: r.kind,
      status: r.status,
      size: r.size,
      width: r.width,
      height: r.height,
      playbackUrl: r.status === 'ready' ? await storage.playbackUrl(a.storageKey, { assetId: a.id, variant: r.kind }) : null,
      downloadUrl: r.status === 'ready' && allowDownload
        ? await storage.playbackUrl(a.storageKey, { assetId: a.id, variant: r.kind, download: true, fileName: copyName(a.name, r.kind) })
        : null
    })))
});

// Load the smaller copies for many versions at once.
const renditionsOf = (assets) => reviewDb.renditionsFor(assets.filter(Boolean).map((a) => a.id));

const publicAttachment = async (f) => {
  const here = f.storageMode === storage.mode();
  const opts = { id: f.id, name: f.name, mimeType: f.mimeType };
  return {
    id: f.id, kind: f.kind, name: f.name, size: f.size, mimeType: f.mimeType, durationMs: f.durationMs, peaks: f.peaks || undefined,
    url: here && OPENS_HERE.test(f.mimeType) ? await storage.fileUrl(f.storageKey, opts) : null,
    downloadUrl: here ? await storage.fileUrl(f.storageKey, { ...opts, download: true }) : null
  };
};

// Reactions grouped by emoji: who left each one, and whether you did.
const publicReactions = (list = [], me) => {
  const out = new Map();
  list.forEach((r) => {
    if (!out.has(r.emoji)) out.set(r.emoji, { emoji: r.emoji, count: 0, names: [], mine: false });
    const g = out.get(r.emoji);
    g.count += 1;
    if (g.names.length < 10) g.names.push(r.name);
    if (r.actor === me) g.mine = true;
  });
  return [...out.values()];
};

// Comments ready for the browser. me = the reader's key for reactions.
const publicComments = async (comments, opts = {}) => Promise.all((await reviewDb.withExtras(comments)).map(async (c) => ({
  ...publicComment(c, opts),
  attachments: await Promise.all(c.attachments.map(publicAttachment)),
  reactions: publicReactions(c.reactions, opts.me)
})));

// Everything that changed on a video since the page last asked.
const changesSince = async (req, item, { includeInternal, ...opts }) => {
  const since = new Date(String(req.query.since || ''));
  if (Number.isNaN(since.getTime())) return null;
  const at = await reviewDb.itemStamp(item.id);
  const changed = await reviewDb.commentsSince(item.id, since.toISOString(), { includeInternal });
  return {
    success: true, ...at,
    comments: await publicComments(changed.filter((c) => !c.deletedAt), opts),
    removed: changed.filter((c) => c.deletedAt).map((c) => c.id)
  };
};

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
  mentions: (c.mentions || []).map((m) => ({ id: forGuest ? undefined : m.id, name: m.name })),
  createdAt: c.createdAt,
  updatedAt: c.updatedAt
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

// An item as a card in a grid: its newest version (for the thumbnail) and counts.
const publicCard = async (s, { forGuest = false, folderPath, renditions = new Map() } = {}) => ({
  id: s.id,
  name: s.name,
  label: s.label,
  folderId: forGuest ? undefined : s.folderId,
  taskId: forGuest ? undefined : s.taskId,
  folderPath,
  versions: s.versions,
  rounds: s.rounds,
  openComments: s.openComments,
  lastActivity: s.lastActivity,
  latest: s.latest && s.latest.status === 'ready'
    ? await publicAsset(s.latest, { allowDownload: false, renditions: renditions.get(s.latest.id) || [] })
    : null
});

const LABELS = ['none', 'needs_review', 'in_progress', 'approved'];

// ---------- Revisions ----------
// "Round" = each time the client sent the video back. A client can include a
// number of free rounds per video; after that each round is billable.
const revisionTerms = async (project) => {
  const client = project?.clientId ? await db.getClientById(project.clientId) : null;
  return {
    free: client && Number.isInteger(client.freeRevisions) ? client.freeRevisions : null,
    fee: client?.revisionFee || ''
  };
};

const revisionInfo = async (project, rounds) => {
  const terms = await revisionTerms(project);
  const next = rounds + 1;
  return {
    rounds,
    free: terms.free,
    fee: terms.fee,
    // What the next "Request changes" would be.
    next: {
      round: next,
      billable: terms.free !== null && next > terms.free,
      lastFree: terms.free !== null && next === terms.free
    }
  };
};

// ---------- Notifications ----------
const itemLink = (item) => `/reviews/item/${item.id}`;

const notifyTeam = async ({ item, task, exclude, type, title, message }) => {
  const latest = (await reviewDb.listAssets(item.id, { readyOnly: true })).pop();
  const project = await reviewDb.getProject(item.projectId);
  const ids = new Set([item.createdBy, latest?.uploadedBy, project?.createdBy, task?.assignedTo, task?.managerId || task?.createdBy]
    .filter(Boolean));
  if (exclude) ids.delete(exclude);
  for (const recipientId of ids) {
    await db.createNotification({ recipientId, type, title, message, taskId: task?.id || null, link: itemLink(item) });
  }
};

// A client's Approve / Request changes. Updates the item's label, the linked
// task (if any) and tells the team.
const applyDecision = async ({ item, asset, decision, note, actor }) => {
  const latest = (await reviewDb.listAssets(item.id, { readyOnly: true })).pop();
  if (!latest || latest.id !== asset.id) return { error: [400, 'Only the latest version can be approved or sent back.'] };
  if (latest.decision) return { error: [400, `v${latest.version} has already been ${latest.decision === 'approved' ? 'approved' : 'sent back'}.`] };
  if (decision === 'changes_requested' && !note) {
    const open = (await reviewDb.listComments([asset.id], { includeInternal: false })).filter((c) => !c.resolvedAt);
    if (!open.length) return { error: [400, 'Add a note or a comment on the video saying what to change.'] };
  }

  const project = await reviewDb.getProject(item.projectId);
  const rev = await revisionInfo(project, await reviewDb.revisionRounds(item.id));
  const updated = await reviewDb.setDecision(asset.id, { decision, by: actor.name, note });
  await reviewDb.updateItem(item.id, { label: decision === 'approved' ? 'approved' : 'in_progress' });

  const label = `v${asset.version}`;
  const roundText = decision === 'changes_requested'
    ? `revision ${rev.next.round}${rev.free !== null ? (rev.next.billable ? ' · billable' : ` of ${rev.free} included`) : ''}`
    : '';

  const task = item.taskId ? await db.getTaskById(item.taskId) : null;
  if (task && task.status !== 'finished') {
    if (decision === 'approved') {
      const now = new Date().toISOString();
      await db.addComment(task.id, { content: `Approved ${label} of "${item.name}"${note ? `: ${note}` : '.'}` }, actor);
      await db.updateTask(task.id, { status: 'finished', approvedAt: now, finishedAt: now }, actor, {
        action: 'TASK_APPROVED', message: `${actor.name} approved ${label} on the review link. Task completed.`
      });
    } else {
      const open = (await reviewDb.listComments([asset.id], { includeInternal: false })).filter((c) => !c.resolvedAt && !c.parentId);
      const summary = `Changes requested on ${label} (${roundText})${open.length ? `, ${open.length} comment${open.length === 1 ? '' : 's'} on the video` : ''}${note ? `: ${note}` : '.'}`;
      await db.addComment(task.id, { content: summary, isChangeRequest: true }, actor);
      await db.updateTask(task.id, { status: 'changes_requested' }, actor, {
        action: 'CHANGES_REQUESTED', message: `${actor.name} requested changes on ${label} via the review link.`
      });
    }
    await realtime.publish([realtime.channels.task(task.id)], { type: 'task', taskId: task.id });
  }

  await notifyTeam({
    item, task, exclude: actor.id,
    type: decision === 'approved' ? 'TASK_APPROVED' : 'CHANGES_REQUESTED',
    title: decision === 'approved' ? `Client approved ${item.name} ${label}` : `Changes requested on ${item.name} (${roundText})`,
    message: `${actor.name} ${decision === 'approved' ? 'approved' : 'asked for changes on'} ${label}.${note ? ` "${note.slice(0, 140)}"` : ''}`
  });
  return { asset: updated };
};

// ---------- Rate limits (shared by every server copy, kept in the database) ----------

const limited = (key, max, windowMs) => rateLimit.tooMany(`review:${key}`, max, windowMs);

// Files on the comments of these versions. Read before the rows are deleted.
const filesOn = (assets) => reviewDb.attachmentsOn(assets.map((a) => a.id));

// Remove stored files after their rows are gone (best effort).
const removeFiles = async (assets, files = []) => {
  await removeAttachments(files);
  for (let i = 0; i < assets.length; i += 5) {
    await Promise.all(assets.slice(i, i + 5).map((a) =>
      storage.removeWithRenditions({ key: a.storageKey, uploadId: a.uploadId, status: a.status }).catch(() => {})));
  }
};

const KEPT = 'The owner can bring it back for 7 days.';

// Live updates: tell open pages to reload (see services/realtime.js).
const live = (item, type) => realtime.publish(
  [realtime.channels.item(item.id), realtime.channels.project(item.projectId)],
  { type, itemId: item.id, projectId: item.projectId }
);
const liveProject = (projectId, type) => realtime.publish([realtime.channels.project(projectId)], { type, projectId });

const cleanName = (v, max = 120) => cleanText(v, max).replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ');

// =====================================================================
// Team routes: /api/reviews
// Everyone on the team sees the whole review workspace (like a shared
// drive). Owners and managers run projects and share links; anyone can
// upload, comment and organise their own uploads.
// =====================================================================
const team = asyncRouter();
team.use(authenticateToken);

const isLead = (user) => user.role === 'owner' || user.role === 'manager';
const isOwner = (user) => user.role === 'owner';

const loadProject = async (req, res, id = req.params.id) => {
  const project = await reviewDb.getProject(id);
  if (!project) { fail(res, 404, 'That project no longer exists.'); return null; }
  return project;
};
const loadFolder = async (req, res, id = req.params.id) => {
  const folder = await reviewDb.getFolder(id);
  if (!folder) { fail(res, 404, 'That folder no longer exists.'); return null; }
  return folder;
};
const loadItem = async (req, res, id = req.params.id) => {
  const item = await reviewDb.getItem(id);
  if (!item) { fail(res, 404, 'That video no longer exists.'); return null; }
  return item;
};
const loadAsset = async (req, res) => {
  const asset = await reviewDb.getAsset(req.params.id);
  if (!asset || !asset.itemId) { fail(res, 404, 'That version no longer exists.'); return null; }
  const item = await reviewDb.getItem(asset.itemId);
  if (!item) { fail(res, 404, 'That video no longer exists.'); return null; }
  return { asset, item };
};

const readClientId = async (value) => {
  if (value === undefined) return { value: undefined };
  if (!value) return { value: null };
  const client = await db.getClientById(String(value));
  return client ? { value: client.id } : { error: 'That client no longer exists.' };
};

team.get('/status', (req, res) => {
  res.json({ success: true, storage: storage.mode(), uploads: storage.mode() !== 'off', maxBytes: storage.maxBytes() });
});

// Team members who can be @mentioned in comments.
team.get('/people', async (req, res) => {
  const users = await db.getUsers({ isActive: true });
  res.json({
    success: true,
    people: users.map((u) => ({ id: u.id, name: u.name, role: u.role, title: u.title || '', avatarUrl: u.avatarUrl || null }))
  });
});

// Owner only: send a test live update to a project and report what Ably said.
team.post('/live/check', async (req, res) => {
  if (!isOwner(req.user)) return fail(res, 403, 'Only the owner can run this check.');
  const project = await loadProject(req, res, String(req.body?.project || ''));
  if (!project) return;
  res.json({ success: true, ...(await realtime.check(realtime.channels.project(project.id))) });
});

// Where to listen for live updates on a project page or a video page.
team.get('/live', async (req, res) => {
  let channels = [];
  if (req.query.item) {
    const item = await loadItem(req, res, String(req.query.item));
    if (!item) return;
    channels = [realtime.channels.item(item.id)];
  } else if (req.query.project) {
    const project = await loadProject(req, res, String(req.query.project));
    if (!project) return;
    channels = [realtime.channels.project(project.id)];
  }
  try {
    res.json({ success: true, ...(await realtime.connectInfo(channels)) });
  } catch (err) {
    console.warn('Live updates unavailable:', err.message);
    res.json({ success: true, mode: 'off' });
  }
});

// The people a comment mentions: ids the browser sent whose "@Name" is
// still in the text. Unknown or removed people are dropped.
const readMentions = async (ids, body) => {
  if (!Array.isArray(ids) || !ids.length) return [];
  const wanted = [...new Set(ids.filter((id) => typeof id === 'string'))].slice(0, 20);
  const users = await db.getUsers({ isActive: true });
  return users
    .filter((u) => wanted.includes(u.id) && body.includes(`@${u.name}`))
    .map((u) => ({ id: u.id, name: u.name }));
};

// ---------- Projects ----------
team.get('/projects', async (req, res) => {
  const projects = await reviewDb.listProjects();
  const coverAssets = await Promise.all(projects.map((p) => (p.coverId ? reviewDb.getAsset(p.coverId) : null)));
  const coverCopies = await renditionsOf(coverAssets);
  const covers = await Promise.all(coverAssets.map((a) => (a
    ? publicAsset(a, { allowDownload: false, renditions: coverCopies.get(a.id) || [] })
    : null)));
  res.json({
    success: true,
    projects: projects.map((p, i) => ({
      id: p.id, name: p.name, clientId: p.clientId, clientName: p.clientName, itemCount: p.itemCount,
      lastActivity: p.lastActivity, cover: covers[i]
    })),
    can: { create: isLead(req.user) },
    uploads: storage.mode() !== 'off'
  });
});

team.post('/projects', async (req, res) => {
  if (!isLead(req.user)) return fail(res, 403, 'Only the owner or a Project Leader can create projects.');
  const name = cleanName(req.body?.name);
  if (!name) return fail(res, 400, 'Give the project a name.');
  const client = await readClientId(req.body?.clientId);
  if (client.error) return fail(res, 400, client.error);
  const project = await reviewDb.createProject({ name, clientId: client.value, createdBy: req.user.id });
  res.status(201).json({ success: true, project });
});

team.patch('/projects/:id', async (req, res) => {
  const project = await loadProject(req, res);
  if (!project) return;
  if (!isLead(req.user)) return fail(res, 403, 'Only the owner or a Project Leader can change a project.');
  const name = req.body?.name !== undefined ? cleanName(req.body.name) : undefined;
  if (name === '') return fail(res, 400, 'The project needs a name.');
  const client = await readClientId(req.body?.clientId);
  if (client.error) return fail(res, 400, client.error);
  const updated = await reviewDb.updateProject(project.id, { name, clientId: client.value });
  await liveProject(project.id, 'project');
  res.json({ success: true, project: updated });
});

team.delete('/projects/:id', async (req, res) => {
  const project = await loadProject(req, res);
  if (!project) return;
  if (!isOwner(req.user)) return fail(res, 403, 'Only the owner can delete a whole project.');
  await bin.put({ kind: 'project', ids: [project.id], name: project.name, user: req.user });
  res.json({ success: true, message: `${project.name} deleted. ${KEPT}` });
});

// Folder view: sub-folders, videos, breadcrumbs and the links shared from here.
const browse = async (req, res) => {
  const project = await loadProject(req, res, req.params.id);
  if (!project) return;
  let folder = null;
  if (req.params.folderId) {
    folder = await loadFolder(req, res, req.params.folderId);
    if (!folder) return;
    if (folder.projectId !== project.id) return fail(res, 404, 'That folder is not in this project.');
  }
  const [path, folders, items, allFolders, links] = await Promise.all([
    reviewDb.folderPath(folder?.id),
    reviewDb.listFolders(project.id, folder?.id || null),
    reviewDb.listItemSummaries({ projectId: project.id, folderId: folder?.id || null }),
    reviewDb.allFolders(project.id),
    isLead(req.user) ? reviewDb.listLinks(folder ? { folderId: folder.id } : { projectId: project.id }) : []
  ]);
  res.json({
    success: true,
    project,
    folder,
    path: path.map((f) => ({ id: f.id, name: f.name })),
    folders,
    items: await (async () => {
      const copies = await renditionsOf(items.map((s) => s.latest));
      return Promise.all(items.map((s) => publicCard(s, { renditions: copies })));
    })(),
    allFolders: allFolders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId })),
    links: links.map(publicLink),
    revisionTerms: await revisionTerms(project),
    can: { manage: isLead(req.user), share: isLead(req.user), deleteProject: isOwner(req.user), upload: storage.mode() !== 'off' },
    storage: { mode: storage.mode(), maxBytes: storage.maxBytes() }
  });
};
team.get('/projects/:id', browse);
team.get('/projects/:id/folders/:folderId', browse);

// ---------- Folders ----------
team.post('/projects/:id/folders', async (req, res) => {
  const project = await loadProject(req, res);
  if (!project) return;
  const name = cleanName(req.body?.name, 80);
  if (!name) return fail(res, 400, 'Give the folder a name.');
  let parentId = null;
  if (req.body?.parentId) {
    const parent = await loadFolder(req, res, req.body.parentId);
    if (!parent) return;
    if (parent.projectId !== project.id) return fail(res, 400, 'That folder is not in this project.');
    parentId = parent.id;
  }
  const folder = await reviewDb.createFolder({ projectId: project.id, parentId, name, createdBy: req.user.id });
  await liveProject(project.id, 'folder');
  res.status(201).json({ success: true, folder });
});

team.patch('/folders/:id', async (req, res) => {
  const folder = await loadFolder(req, res);
  if (!folder) return;
  if (!isLead(req.user)) return fail(res, 403, 'Only the owner or a Project Leader can rename or move folders.');
  const name = req.body?.name !== undefined ? cleanName(req.body.name, 80) : undefined;
  if (name === '') return fail(res, 400, 'The folder needs a name.');
  let parentId;
  if (req.body?.parentId !== undefined) {
    parentId = req.body.parentId || null;
    if (parentId) {
      const target = await reviewDb.getFolder(parentId);
      if (!target || target.projectId !== folder.projectId) return fail(res, 400, 'That folder is not in this project.');
      if ((await reviewDb.folderTreeIds(folder.id)).includes(parentId)) {
        return fail(res, 400, 'A folder can’t go inside itself.');
      }
    }
  }
  const updated = await reviewDb.updateFolder(folder.id, { name, parentId });
  await liveProject(folder.projectId, 'folder');
  res.json({ success: true, folder: updated });
});

team.delete('/folders/:id', async (req, res) => {
  const folder = await loadFolder(req, res);
  if (!folder) return;
  if (!isLead(req.user)) return fail(res, 403, 'Only the owner or a Project Leader can delete folders.');
  await bin.put({ kind: 'folder', ids: await reviewDb.folderTreeIds(folder.id), name: folder.name, user: req.user });
  await liveProject(folder.projectId, 'folder');
  res.json({ success: true, message: `${folder.name} deleted. ${KEPT}` });
});

// ---------- Items (one video and its versions) ----------
team.get('/items/:id', async (req, res) => {
  const item = await loadItem(req, res);
  if (!item) return;
  const at = await reviewDb.itemStamp(item.id); // before the rest, so nothing falls in between
  const [project, assets] = await Promise.all([reviewDb.getProject(item.projectId), reviewDb.listAssets(item.id)]);
  const visible = assets.filter((a) => a.status === 'ready' || a.uploadedBy === req.user.id);
  const ids = visible.map((a) => a.id);
  const [comments, copies, captions, seenAt, neighbours, links, path, task, rounds, allFolders] = await Promise.all([
    reviewDb.listComments(ids),
    reviewDb.renditionsFor(ids),
    reviewDb.captionsFor(ids),
    reviewDb.seenAt(req.user.id, item.id),
    reviewDb.neighbours(item),
    isLead(req.user) ? reviewDb.listLinks({ itemId: item.id }) : [],
    reviewDb.folderPath(item.folderId),
    item.taskId ? db.getTaskById(item.taskId) : null,
    reviewDb.revisionRounds(item.id),
    reviewDb.allFolders(item.projectId)
  ]);
  res.json({
    success: true,
    ...at,
    seenAt,
    neighbours,
    item,
    project: { id: project.id, name: project.name, clientId: project.clientId, clientName: project.clientName },
    path: path.map((f) => ({ id: f.id, name: f.name })),
    allFolders: allFolders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId })),
    task: task ? { id: task.id, title: task.title, status: task.status } : null,
    assets: await Promise.all(visible.map((a) => publicAsset(a, { renditions: copies.get(a.id) || [], captions: captions.has(a.id) }))),
    comments: await publicComments(comments, { me: req.user.id }),
    links: links.map(publicLink),
    revision: await revisionInfo(project, rounds),
    can: {
      upload: storage.mode() !== 'off',
      share: isLead(req.user),
      manage: isLead(req.user) || item.createdBy === req.user.id,
      delete: isOwner(req.user) || item.createdBy === req.user.id
    },
    storage: { mode: storage.mode(), maxBytes: storage.maxBytes() }
  });
});

// Only what changed since the page last asked (see changesSince).
team.get('/items/:id/changes', async (req, res) => {
  const item = await loadItem(req, res);
  if (!item) return;
  const changes = await changesSince(req, item, { includeInternal: true, me: req.user.id });
  if (!changes) return fail(res, 400, 'Say since when.');
  res.json(changes);
});

// "I have seen the comments up to now": what comes later is unread.
team.post('/items/:id/seen', async (req, res) => {
  const item = await loadItem(req, res);
  if (!item) return;
  await reviewDb.markSeen(req.user.id, item.id);
  res.json({ success: true });
});

team.get('/search', async (req, res) => {
  const text = cleanText(String(req.query.q || ''), 80);
  res.json({ success: true, items: text.length < 2 ? [] : await reviewDb.searchItems(text) });
});

team.patch('/items/:id', async (req, res) => {
  const item = await loadItem(req, res);
  if (!item) return;
  const b = req.body || {};
  const fields = {};
  if (b.label !== undefined) {
    if (!LABELS.includes(b.label)) return fail(res, 400, 'Unknown status.');
    fields.label = b.label;
  }
  const manage = isLead(req.user) || item.createdBy === req.user.id;
  if (b.name !== undefined || b.folderId !== undefined || b.taskId !== undefined) {
    if (!manage) return fail(res, 403, 'Only the owner, a Project Leader or whoever added this video can change it.');
  }
  if (b.name !== undefined) {
    fields.name = cleanName(b.name);
    if (!fields.name) return fail(res, 400, 'The video needs a name.');
  }
  if (b.folderId !== undefined) {
    if (b.folderId) {
      const folder = await reviewDb.getFolder(b.folderId);
      if (!folder || folder.projectId !== item.projectId) return fail(res, 400, 'That folder is not in this project.');
    }
    fields.folderId = b.folderId || null;
  }
  if (b.taskId !== undefined) {
    if (b.taskId) {
      const task = await db.getTaskById(b.taskId);
      if (!task || !(await canAccessTask(req.user, task))) return fail(res, 400, 'That task no longer exists.');
    }
    fields.taskId = b.taskId || null;
  }
  const updated = await reviewDb.updateItem(item.id, fields);
  await live(item, 'item');
  res.json({ success: true, item: updated });
});

team.delete('/items/:id', async (req, res) => {
  const item = await loadItem(req, res);
  if (!item) return;
  if (!isOwner(req.user) && item.createdBy !== req.user.id) {
    return fail(res, 403, 'Only the owner or whoever added this video can delete it.');
  }
  await bin.put({ kind: 'video', ids: [item.id], name: item.name, user: req.user });
  await live(item, 'item-deleted');
  res.json({ success: true, message: `${item.name} deleted. ${KEPT}` });
});

// Videos linked to a task (shown in the task's details).
team.get('/tasks/:taskId/items', async (req, res) => {
  const task = await db.getTaskById(req.params.taskId);
  if (!task || !(await canAccessTask(req.user, task))) return fail(res, 404, 'Task not found.');
  const items = await reviewDb.listItemSummaries({ taskId: task.id });
  const copies = await renditionsOf(items.map((s) => s.latest));
  res.json({ success: true, items: await Promise.all(items.map((s) => publicCard(s, { renditions: copies }))) });
});

// ---------- Uploading ----------
// Start uploading a video: a new item in a project/folder, or a new version
// of an existing item. The browser sends the parts straight to storage, then
// calls /assets/:id/complete.
team.post('/uploads', requireConfirmedEmail, async (req, res) => {
  if (storage.mode() === 'off') return fail(res, 503, new storage.VideoStorageUnavailableError().message);
  const b = req.body || {};
  const name = cleanName(b.name, 160);
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const mimeType = VIDEO_TYPES[ext];
  if (!name || !mimeType) return fail(res, 400, 'Upload the video as an MP4, MOV or WebM file.');
  const size = Number(b.size);
  if (!Number.isInteger(size) || size <= 0) return fail(res, 400, 'The file size is missing.');
  if (size > storage.maxBytes()) {
    return fail(res, 400, `Videos can be up to ${Math.round(storage.maxBytes() / 1024 ** 3)} GB. Export a smaller review copy (H.264, 1080p).`);
  }
  const full = await noRoomFor(size);
  if (full) return fail(res, 413, full);
  const int = (v, max) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= max ? Math.round(Number(v)) : null);
  const fpsNum = Number(b.fps);
  const fps = Number.isFinite(fpsNum) && fpsNum >= 1 && fpsNum <= 120 ? Math.round(fpsNum * 1000) / 1000 : 30;

  let item;
  let createdItem = false;
  if (b.itemId) {
    item = await loadItem(req, res, b.itemId);
    if (!item) return;
  } else {
    const project = await loadProject(req, res, b.projectId);
    if (!project) return;
    let folderId = null;
    if (b.folderId) {
      const folder = await loadFolder(req, res, b.folderId);
      if (!folder) return;
      if (folder.projectId !== project.id) return fail(res, 400, 'That folder is not in this project.');
      folderId = folder.id;
    }
    const title = name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim() || name;
    item = await reviewDb.createItem({ projectId: project.id, folderId, name: title, createdBy: req.user.id });
    createdItem = true;
  }

  const id = reviewDb.newId('ra');
  const storageKey = `review/${item.projectId}/${id}.${ext}`;
  let asset;
  let upload;
  try {
    asset = await reviewDb.createAsset({
      id, itemId: item.id, name, size, mimeType,
      durationMs: int(b.durationMs, 6 * 3600 * 1000), width: int(b.width, 16384), height: int(b.height, 16384), fps,
      storageKey, uploadedBy: req.user.id, uploadedByName: req.user.name, storageMode: storage.mode()
    });
    upload = await storage.startUpload({ key: storageKey, size, contentType: mimeType });
  } catch (err) {
    if (asset) await reviewDb.deleteAsset(asset.id);
    if (createdItem) await reviewDb.deleteItem(item.id);
    if (err.code === 'VIDEO_STORAGE_UNAVAILABLE') return fail(res, 503, err.message);
    throw err;
  }
  await reviewDb.setUploadId(asset.id, upload.uploadId);
  asset = { ...asset, uploadId: upload.uploadId };
  return res.status(201).json({
    success: true,
    item,
    asset: await publicAsset(asset),
    upload: { partSize: upload.partSize, parts: upload.parts, direct: storage.mode() === 'r2' }
  });
});

team.post('/assets/:id/complete', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const { asset, item } = found;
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
  // Ask the transcode worker for smaller copies (only sizes below the
  // original's short side) and a poster frame.
  const short = Math.min(ready.width || 99999, ready.height || 99999);
  const kinds = ['1080p', '720p', '540p'].filter((k) => parseInt(k, 10) < short);
  await reviewDb.queueRenditions(ready.id, [...kinds, 'poster'], storage.mode());
  // A new version goes back to "Needs review".
  await reviewDb.updateItem(item.id, { label: 'needs_review' });
  await reviewDb.touchProject(item.projectId);
  if (item.taskId) {
    await db.updateTask(item.taskId, {}, req.user, {
      action: 'FILE_UPLOADED', message: `${req.user.name} uploaded v${ready.version} of "${item.name}" for review.`
    }).catch(() => {});
  }
  await live(item, 'version');
  return res.json({ success: true, message: `v${ready.version} is ready.`, asset: await publicAsset(ready) });
});

// Remove a version (or a failed upload). Owner, or whoever uploaded it. When
// the last version goes, the empty video goes too.
team.delete('/assets/:id', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const { asset, item } = found;
  if (!isOwner(req.user) && asset.uploadedBy !== req.user.id) {
    return fail(res, 403, 'Only the owner or the person who uploaded this version can delete it.');
  }
  const others = (await reviewDb.listAssets(item.id)).filter((a) => a.id !== asset.id);
  const finished = asset.status === 'ready';
  if (!finished) {
    // An upload that never finished has nothing to bring back.
    const files = await filesOn([asset]);
    await reviewDb.deleteAsset(asset.id);
    await removeFiles([asset], files);
    if (!others.length) await reviewDb.deleteItem(item.id);
  } else if (others.length) {
    await bin.put({ kind: 'version', ids: [asset.id], name: `${item.name} v${asset.version}`, user: req.user });
  } else {
    await bin.put({ kind: 'video', ids: [item.id], name: item.name, user: req.user });
  }
  await live(item, others.length ? 'version' : 'item-deleted');
  return res.json({ success: true, message: `v${asset.version} deleted.${finished ? ` ${KEPT}` : ''}`, itemDeleted: !others.length });
});

// ---------- Comments ----------
team.post('/assets/:id/comments', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const { asset, item } = found;
  if (asset.status !== 'ready') return fail(res, 400, 'This version is still uploading.');
  const { data, says, error } = await readComment(asset, req.body || {}, { userId: req.user.id });
  if (error) return fail(res, 400, error);
  const mentions = await readMentions(req.body.mentions, data.body);
  const comment = await reviewDb.createComment({
    ...data, internal: !!req.body.internal && !data.parentId, authorType: 'team',
    userId: req.user.id, authorName: req.user.name, mentions
  });
  await reviewDb.touchItem(item.id);
  for (const m of mentions) {
    if (m.id === req.user.id) continue;
    await db.createNotification({
      recipientId: m.id,
      type: 'MENTION',
      title: `${req.user.name} mentioned you on ${item.name}`,
      message: `${says} on v${asset.version}${data.timeMs != null ? ` at ${Math.floor(data.timeMs / 60000)}:${String(Math.floor((data.timeMs % 60000) / 1000)).padStart(2, '0')}` : ''}.`,
      taskId: item.taskId || null,
      link: `/reviews/item/${item.id}`
    });
  }
  await live(item, 'comment');
  return res.status(201).json({ success: true, comment: (await publicComments([comment], { me: req.user.id }))[0] });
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
  await live(found.item, 'comment');
  return res.json({ success: true, comment: (await publicComments([comment], { me: req.user.id }))[0] });
});

team.put('/comments/:id/reactions', async (req, res) => {
  const found = await loadComment(req, res);
  if (!found) return;
  const reaction = readReaction(req.body);
  if (!reaction) return fail(res, 400, 'Pick one of the reactions.');
  const comment = await reviewDb.setReaction(found.comment.id, { ...reaction, actor: req.user.id, name: req.user.name });
  await live(found.item, 'comment');
  return res.json({ success: true, comment: (await publicComments([comment], { me: req.user.id }))[0] });
});

// ---------- Files and voice notes ----------
team.post('/assets/:id/attachments', requireConfirmedEmail, async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  await startAttachment(res, found.asset, req.body || {}, { userId: req.user.id });
});
team.post('/attachments/:id/complete', (req, res) => finishAttachment(res, req.params.id, req.body || {}, { userId: req.user.id }));

// ---------- Captions (an SRT or VTT file for a version) ----------
team.get('/assets/:id/captions', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  res.json({ success: true, captions: await reviewDb.getCaptions(found.asset.id) });
});

team.put('/assets/:id/captions', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  const body = typeof req.body?.body === 'string' ? req.body.body : '';
  if (body.length > 1024 * 1024) return fail(res, 400, 'That captions file is too big.');
  if (!/\d+:\d{2}[.,]\d{3}\s*-->/.test(body)) return fail(res, 400, 'That isn’t a captions file. Use an SRT or VTT file.');
  await reviewDb.setCaptions(found.asset.id, { name: cleanName(req.body.name) || 'Captions', body, userId: req.user.id });
  await live(found.item, 'version');
  return res.json({ success: true });
});

team.delete('/assets/:id/captions', async (req, res) => {
  const found = await loadAsset(req, res);
  if (!found) return;
  await reviewDb.deleteCaptions(found.asset.id);
  await live(found.item, 'version');
  res.json({ success: true });
});

team.delete('/comments/:id', async (req, res) => {
  const found = await loadComment(req, res);
  if (!found) return;
  if (!isOwner(req.user) && found.comment.userId !== req.user.id) {
    return fail(res, 403, 'You can only delete your own comments.');
  }
  const files = await reviewDb.deleteComment(found.comment.id);
  await live(found.item, 'comment');
  await removeAttachments(files);
  return res.json({ success: true });
});

// ---------- Share links (one video, a folder or a whole project) ----------
team.post('/links', requireConfirmedEmail, async (req, res) => {
  if (!isLead(req.user)) return fail(res, 403, 'Only the owner or a Project Leader can share with the client.');
  const b = req.body || {};
  const target = {};
  if (b.itemId) {
    const item = await loadItem(req, res, b.itemId);
    if (!item) return;
    if (!(await reviewDb.listAssets(item.id, { readyOnly: true })).length) return fail(res, 400, 'Upload a version before sharing.');
    target.itemId = item.id;
  } else if (b.folderId) {
    const folder = await loadFolder(req, res, b.folderId);
    if (!folder) return;
    target.folderId = folder.id;
  } else if (b.projectId) {
    const project = await loadProject(req, res, b.projectId);
    if (!project) return;
    target.projectId = project.id;
  } else {
    return fail(res, 400, 'Choose what to share.');
  }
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
  const link = await reviewDb.createLink({ ...target, passwordHash, allowDownload: !!b.allowDownload, expiresAt, createdBy: req.user.id });
  return res.status(201).json({ success: true, link: publicLink(link) });
});

team.delete('/links/:id', async (req, res) => {
  if (!isLead(req.user)) return fail(res, 403, 'Only the owner or a Project Leader can turn off links.');
  const link = await reviewDb.getLink(req.params.id);
  if (!link) return fail(res, 404, 'Link not found.');
  await reviewDb.revokeLink(link.id);
  return res.json({ success: true, message: 'Link turned off.' });
});

// =====================================================================
// Client routes: /api/review-links/:token
// =====================================================================
const client = asyncRouter({ mergeParams: true });
const LINK_GONE = 'This review link is not valid any more. Ask the agency for a new one.';

// The link decides the workspace: everything below only sees that agency's data.
client.use(async (req, res, next) => {
  const id = parseReviewLinkToken(req.params.token);
  const workspaceId = id ? await reviewDb.workspaceOf('link', id) : null;
  if (!workspaceId) return fail(res, 404, LINK_GONE);
  return inWorkspace(workspaceId, next);
});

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

// What a link opens: { kind: 'item' | 'folder' | 'project', title, project }.
const linkScope = async (link) => {
  if (link.itemId) {
    const item = await reviewDb.getItem(link.itemId);
    if (!item) return null;
    return { kind: 'item', title: item.name, item, project: await reviewDb.getProject(item.projectId) };
  }
  if (link.folderId) {
    const folder = await reviewDb.getFolder(link.folderId);
    if (!folder) return null;
    return { kind: 'folder', title: folder.name, folder, project: await reviewDb.getProject(folder.projectId) };
  }
  if (link.projectId) {
    const project = await reviewDb.getProject(link.projectId);
    return project ? { kind: 'project', title: project.name, project } : null;
  }
  return null;
};

// Is this item reachable through the link?
const inScope = async (scope, item) => {
  if (!item) return false;
  if (scope.kind === 'item') return scope.item.id === item.id;
  if (scope.kind === 'project') return item.projectId === scope.project.id;
  if (!item.folderId) return false;
  return (await reviewDb.folderTreeIds(scope.folder.id)).includes(item.folderId);
};

// Resolves the link in the URL. Sends the error itself and returns null when
// the link is wrong, turned off or expired.
const loadLink = async (req, res) => {
  const id = parseReviewLinkToken(req.params.token);
  const link = id ? await reviewDb.getLink(id) : null;
  if (!link || link.revokedAt) { fail(res, 404, LINK_GONE); return null; }
  if (link.expiresAt && new Date(link.expiresAt) < new Date()) { fail(res, 410, 'This review link has expired. Ask the agency for a new one.'); return null; }
  const scope = await linkScope(link);
  if (!scope) { fail(res, 404, 'This review is no longer available.'); return null; }
  return { link, scope };
};

const requireGuest = async (req, res) => {
  const found = await loadLink(req, res);
  if (!found) return null;
  const session = readSession(req.get('X-Review-Session'), found.link.id);
  if (!session) { fail(res, 401, 'Enter your name to review.'); return null; }
  return { ...found, guest: session, actor: { id: null, name: `${session.name} (client)`, role: 'client' } };
};

// The item a guest is acting on: from the body/query, or the link's own item.
const guestItem = async (req, res, found, id) => {
  const item = found.scope.kind === 'item' ? found.scope.item : await reviewDb.getItem(id);
  if (!item || !(await inScope(found.scope, item))) { fail(res, 404, 'That video is not part of this review.'); return null; }
  return item;
};

client.get('/', async (req, res) => {
  const found = await loadLink(req, res);
  if (!found) return;
  const { link, scope } = found;
  return res.json({
    success: true,
    review: { kind: scope.kind, title: scope.title, clientName: scope.project?.clientName || null, needsPassword: link.hasPassword }
  });
});

client.post('/session', async (req, res) => {
  const found = await loadLink(req, res);
  if (!found) return;
  if (await limited(`session:${req.ip}`, 20, 10 * 60 * 1000)) return fail(res, 429, 'Too many attempts. Wait a few minutes and try again.');
  const name = cleanText(req.body?.name, 60).replace(/\s+/g, ' ');
  if (name.length < 2) return fail(res, 400, 'Enter your name so the team knows who left the notes.');
  if (found.link.hasPassword) {
    const ok = typeof req.body?.password === 'string' && (await bcrypt.compare(req.body.password, found.link.passwordHash));
    if (!ok) return fail(res, 401, 'That password is not right.');
  }
  await reviewDb.touchLink(found.link.id);
  return res.json({ success: true, session: makeSession(found.link.id, name), name });
});

// Where the client's page listens for live updates.
client.get('/live', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const { scope } = found;
  const channels = scope.kind === 'item'
    ? [realtime.channels.item(scope.item.id)]
    : [realtime.channels.project(scope.project.id)];
  try {
    res.json({ success: true, ...(await realtime.connectInfo(channels)) });
  } catch (err) {
    console.warn('Live updates unavailable:', err.message);
    res.json({ success: true, mode: 'off' });
  }
});

// Shared folder or project: every video inside, with the folder it sits in.
client.get('/contents', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const { scope } = found;
  if (scope.kind === 'item') return res.json({ success: true, kind: 'item', items: [] });
  const folders = await reviewDb.allFolders(scope.project.id);
  const byId = new Map(folders.map((f) => [f.id, f]));
  const pathOf = (folderId) => {
    const names = [];
    for (let f = byId.get(folderId); f; f = byId.get(f.parentId)) {
      if (scope.kind === 'folder' && f.id === scope.folder.id) break;
      names.unshift(f.name);
    }
    return names.join(' / ');
  };
  const summaries = scope.kind === 'folder'
    ? await reviewDb.listItemSummaries({ folderIds: await reviewDb.folderTreeIds(scope.folder.id) })
    : await reviewDb.listItemSummaries({ projectId: scope.project.id });
  const guestCopies = await renditionsOf(summaries.map((s) => s.latest));
  const items = await Promise.all(summaries.filter((s) => s.versions > 0)
    .map(async (s) => publicCard(s, { forGuest: true, folderPath: pathOf(s.folderId), renditions: guestCopies })));
  items.sort((a, b) => a.folderPath.localeCompare(b.folderPath) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return res.json({ success: true, kind: scope.kind, title: scope.title, items });
});

// One video in the review: its versions, the client-visible comments and
// what the next round of changes would mean.
client.get('/review', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const item = await guestItem(req, res, found, req.query.item);
  if (!item) return;
  const at = await reviewDb.itemStamp(item.id);
  const assets = await reviewDb.listAssets(item.id, { readyOnly: true });
  const ids = assets.map((a) => a.id);
  const [comments, copies, captions, project] = await Promise.all([
    reviewDb.listComments(ids, { includeInternal: false }),
    reviewDb.renditionsFor(ids),
    reviewDb.captionsFor(ids),
    reviewDb.getProject(item.projectId)
  ]);
  return res.json({
    success: true,
    ...at,
    item: { id: item.id, name: item.name, label: item.label },
    clientName: project?.clientName || null,
    canAttach: storage.mode() !== 'off',
    assets: await Promise.all(assets.map((a) => publicAsset(a, { allowDownload: found.link.allowDownload, renditions: copies.get(a.id) || [], captions: captions.has(a.id) }))),
    comments: await publicComments(comments, { forGuest: true, me: guestActor(found.link.id, found.guest.name) }),
    revision: await revisionInfo(project, await reviewDb.revisionRounds(item.id))
  });
});

client.get('/changes', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const item = await guestItem(req, res, found, req.query.item);
  if (!item) return;
  const changes = await changesSince(req, item, { includeInternal: false, forGuest: true, me: guestActor(found.link.id, found.guest.name) });
  if (!changes) return fail(res, 400, 'Say since when.');
  return res.json(changes);
});

// A version the guest may see, by id. Sends the error itself.
const guestAsset = async (req, res, found, id) => {
  const asset = await reviewDb.getAsset(id);
  if (!asset || asset.status !== 'ready') { fail(res, 404, 'That version is not part of this review.'); return null; }
  const item = await guestItem(req, res, found, asset.itemId);
  if (!item) return null;
  if (item.id !== asset.itemId) { fail(res, 404, 'That version is not part of this review.'); return null; }
  return { asset, item };
};

client.get('/captions', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const at = await guestAsset(req, res, found, String(req.query.asset || ''));
  if (!at) return;
  res.json({ success: true, captions: await reviewDb.getCaptions(at.asset.id) });
});

client.post('/attachments', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  if (await limited(`files:${found.link.id}:${req.ip}`, 40, 10 * 60 * 1000)) return fail(res, 429, 'That is a lot of files at once. Wait a few minutes and try again.');
  const at = await guestAsset(req, res, found, req.body?.assetId);
  if (!at) return;
  await startAttachment(res, at.asset, req.body, { linkId: found.link.id });
});

client.post('/attachments/:id/complete', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  await finishAttachment(res, req.params.id, req.body || {}, { linkId: found.link.id });
});

client.put('/comments/:id/reactions', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  if (await limited(`react:${found.link.id}:${req.ip}`, 120, 10 * 60 * 1000)) return fail(res, 429, 'Slow down a little and try again.');
  const reaction = readReaction(req.body);
  if (!reaction) return fail(res, 400, 'Pick one of the reactions.');
  const comment = await reviewDb.getComment(req.params.id);
  if (!comment || comment.internal) return fail(res, 404, 'That comment no longer exists.');
  const at = await guestAsset(req, res, found, comment.assetId);
  if (!at) return;
  const me = guestActor(found.link.id, found.guest.name);
  const updated = await reviewDb.setReaction(comment.id, { ...reaction, actor: me, name: found.guest.name });
  await live(at.item, 'comment');
  return res.json({ success: true, comment: (await publicComments([updated], { forGuest: true, me }))[0] });
});

// Tell the team a client is leaving notes, at most once per video every 30
// minutes (counted in the database, so it holds across server copies).
client.post('/comments', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  if (await limited(`comment:${found.link.id}:${req.ip}`, 60, 10 * 60 * 1000)) {
    return fail(res, 429, 'That is a lot of comments at once. Wait a minute and try again.');
  }
  const at = await guestAsset(req, res, found, req.body?.assetId);
  if (!at) return;
  const { asset, item } = at;
  if (req.body.parentId) {
    const parent = await reviewDb.getComment(req.body.parentId);
    if (parent?.internal) return fail(res, 404, 'That comment no longer exists.');
  }
  const { data, says, error } = await readComment(asset, req.body, { linkId: found.link.id });
  if (error) return fail(res, 400, error);
  const comment = await reviewDb.createComment({
    ...data, authorType: 'guest', authorName: found.guest.name, linkId: found.link.id
  });
  await reviewDb.touchItem(item.id);
  // First comment from this client on this video in 30 minutes? Then ping.
  const ping = await rateLimit.hit(`review:ping:${item.id}:${found.guest.name}`, 30 * 60 * 1000).catch(() => ({ count: 1 }));
  if (ping.count === 1) {
    await notifyTeam({
      item, type: 'TASK_UPDATE',
      title: `${found.guest.name} is commenting on ${item.name}`,
      message: `${says} on v${asset.version}.`
    });
  }
  await live(item, 'comment');
  return res.status(201).json({ success: true, comment: (await publicComments([comment], { forGuest: true, me: guestActor(found.link.id, found.guest.name) }))[0] });
});

client.post('/decision', async (req, res) => {
  const found = await requireGuest(req, res);
  if (!found) return;
  const decision = req.body?.decision;
  if (!['approved', 'changes_requested'].includes(decision)) return fail(res, 400, 'Choose Approve or Request changes.');
  const asset = await reviewDb.getAsset(req.body?.assetId);
  if (!asset || asset.status !== 'ready') return fail(res, 404, 'That version is not part of this review.');
  const item = await guestItem(req, res, found, asset.itemId);
  if (!item) return;
  if (item.id !== asset.itemId) return fail(res, 404, 'That version is not part of this review.');
  const note = cleanText(req.body.note, 1000);
  const result = await applyDecision({ item, asset, decision, note, actor: found.actor });
  if (result.error) return fail(res, result.error[0], result.error[1]);
  await live(item, 'decision');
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

// A file or voice note on a comment.
media.get('/files/:id', async (req, res) => {
  const d = req.query.d === '1' ? 1 : 0;
  if (!verifyExpiring(`file:${req.params.id}:${d}:${req.query.exp}`, req.query.exp, req.query.sig)) {
    return fail(res, 403, 'This link has expired. Reload the page.');
  }
  const workspaceId = await reviewDb.workspaceOf('attachment', req.params.id);
  const file = workspaceId && await inWorkspace(workspaceId, () => reviewDb.getAttachment(req.params.id));
  if (!file || file.status !== 'ready' || storage.mode() !== 'local') return fail(res, 404, 'File not found.');
  res.set({
    'Content-Type': file.mimeType, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff',
    ...(d || !OPENS_HERE.test(file.mimeType) ? { 'Content-Disposition': `attachment; filename="${file.name.replace(/[^\w.\- ]+/g, '_')}"` } : {})
  });
  return res.sendFile(storage.localPath(file.storageKey), { acceptRanges: true, lastModified: false }, (err) => {
    if (err && !res.headersSent) fail(res, 404, 'File not found.');
  });
});

// A file in the Files library (local mode; R2 hands these out itself).
media.get('/library/:id', async (req, res) => {
  const d = req.query.d === '1' ? 1 : 0;
  if (!verifyExpiring(`library:${req.params.id}:${d}:${req.query.exp}`, req.query.exp, req.query.sig)) {
    return fail(res, 403, 'This link has expired. Reload the page.');
  }
  const workspaceId = await reviewDb.workspaceOf('library', req.params.id);
  const file = workspaceId && await inWorkspace(workspaceId, () => db.getFileById(req.params.id));
  if (!file || storage.mode() !== 'local') return fail(res, 404, 'File not found.');
  res.set({
    'Content-Type': file.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    ...(d ? { 'Content-Disposition': storage.attachmentHeader(file.name) } : {})
  });
  return res.sendFile(storage.localPath(file.storageKey), { acceptRanges: true, lastModified: false }, (err) => {
    if (err && !res.headersSent) fail(res, 404, 'File not found.');
  });
});

media.get('/:assetId', async (req, res) => {
  const { assetId } = req.params;
  const d = req.query.d === '1' ? 1 : 0;
  // v = a smaller copy ("720p") or the poster; empty = the original.
  const v = storage.RENDITION_KINDS.includes(req.query.v) ? req.query.v : '';
  const payload = v ? `media:${assetId}:${d}:${v}:${req.query.exp}` : `media:${assetId}:${d}:${req.query.exp}`;
  if (!verifyExpiring(payload, req.query.exp, req.query.sig)) {
    return fail(res, 403, 'This video link has expired. Reload the page.');
  }
  const workspaceId = await reviewDb.workspaceOf('asset', assetId);
  const asset = workspaceId && await inWorkspace(workspaceId, () => reviewDb.getAsset(assetId));
  if (!asset || asset.status !== 'ready') return fail(res, 404, 'Video not found.');
  const fileName = v && v !== 'poster' ? copyName(asset.name, v) : asset.name;
  if (storage.mode() === 'r2') {
    return res.redirect(302, await storage.playbackUrl(asset.storageKey, { assetId, download: !!d, fileName, variant: v }));
  }
  res.set({
    'Content-Type': v === 'poster' ? 'image/jpeg' : v ? 'video/mp4' : asset.mimeType,
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    ...(d ? { 'Content-Disposition': `attachment; filename="${fileName.replace(/[^\w.\- ]+/g, '_')}"` } : {})
  });
  const file = storage.localPath(v ? storage.renditionKey(asset.storageKey, v) : asset.storageKey);
  // sendFile answers Range requests, so the player can seek anywhere.
  return res.sendFile(file, { acceptRanges: true, lastModified: false }, (err) => {
    if (err && !res.headersSent) fail(res, 404, 'Video not found.');
  });
});

module.exports = { team, client, media };
