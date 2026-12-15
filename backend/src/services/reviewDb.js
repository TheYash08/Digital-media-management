// Data access for client video review: drafts (versions), timecoded
// comments and client share links.
const crypto = require('crypto');
const { query, withTransaction } = require('../db/pool');

const newId = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

const toAsset = (r) => r && ({
  id: r.id,
  taskId: r.task_id,
  version: r.version,
  name: r.name,
  size: Number(r.size),
  mimeType: r.mime_type,
  durationMs: r.duration_ms,
  width: r.width,
  height: r.height,
  fps: Number(r.fps),
  storageKey: r.storage_key,
  uploadId: r.upload_id,
  status: r.status,
  decision: r.decision,
  decisionBy: r.decision_by,
  decisionNote: r.decision_note,
  decidedAt: r.decided_at,
  uploadedBy: r.uploaded_by,
  uploadedByName: r.uploaded_by_name,
  createdAt: r.created_at
});

const toComment = (r) => r && ({
  id: r.id,
  assetId: r.asset_id,
  parentId: r.parent_id,
  timeMs: r.time_ms,
  body: r.body,
  drawing: r.drawing,
  internal: r.internal,
  authorType: r.author_type,
  userId: r.user_id,
  authorName: r.author_name,
  resolvedAt: r.resolved_at,
  resolvedBy: r.resolved_by,
  createdAt: r.created_at
});

const toLink = (r) => r && ({
  id: r.id,
  taskId: r.task_id,
  hasPassword: !!r.password_hash,
  passwordHash: r.password_hash,
  allowDownload: r.allow_download,
  expiresAt: r.expires_at,
  revokedAt: r.revoked_at,
  lastOpenedAt: r.last_opened_at,
  createdBy: r.created_by,
  createdAt: r.created_at
});

module.exports = {
  // Drafts
  async listAssets(taskId, { readyOnly = false } = {}) {
    const { rows } = await query(
      `SELECT * FROM review_assets WHERE task_id = $1 ${readyOnly ? "AND status = 'ready'" : ''} ORDER BY version`,
      [taskId]
    );
    return rows.map(toAsset);
  },

  async getAsset(id) {
    const { rows } = await query('SELECT * FROM review_assets WHERE id = $1', [id]);
    return toAsset(rows[0]) || null;
  },

  // The next version number is taken inside the insert; the UNIQUE(task_id,
  // version) constraint settles two uploads racing for the same number.
  async createAsset(data) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const { rows } = await query(
          `INSERT INTO review_assets (id, task_id, version, name, size, mime_type, duration_ms, width, height, fps,
                                      storage_key, uploaded_by, uploaded_by_name)
           VALUES ($1, $2, (SELECT COALESCE(MAX(version), 0) + 1 FROM review_assets WHERE task_id = $2),
                   $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           RETURNING *`,
          [data.id, data.taskId, data.name, data.size, data.mimeType, data.durationMs, data.width, data.height,
           data.fps, data.storageKey, data.uploadedBy, data.uploadedByName]
        );
        return toAsset(rows[0]);
      } catch (err) {
        if (err.code !== '23505' || attempt === 2) throw err;
      }
    }
    return null;
  },

  async setUploadId(id, uploadId) {
    await query('UPDATE review_assets SET upload_id = $1 WHERE id = $2', [uploadId, id]);
  },

  async markReady(id) {
    const { rows } = await query(
      "UPDATE review_assets SET status = 'ready', upload_id = NULL WHERE id = $1 RETURNING *", [id]
    );
    return toAsset(rows[0]);
  },

  async deleteAsset(id) {
    const { rows } = await query('DELETE FROM review_assets WHERE id = $1 RETURNING *', [id]);
    return toAsset(rows[0]) || null;
  },

  async setDecision(id, { decision, by, note }) {
    const { rows } = await query(
      `UPDATE review_assets SET decision = $1, decision_by = $2, decision_note = $3, decided_at = NOW()
        WHERE id = $4 RETURNING *`,
      [decision, by, note || null, id]
    );
    return toAsset(rows[0]);
  },

  // Comments
  async listComments(assetIds, { includeInternal = true } = {}) {
    if (!assetIds.length) return [];
    const { rows } = await query(
      `SELECT * FROM review_comments
        WHERE asset_id = ANY($1) ${includeInternal ? '' : 'AND internal = FALSE'}
        ORDER BY time_ms NULLS LAST, created_at`,
      [assetIds]
    );
    return rows.map(toComment);
  },

  async getComment(id) {
    const { rows } = await query('SELECT * FROM review_comments WHERE id = $1', [id]);
    return toComment(rows[0]) || null;
  },

  async createComment(data) {
    const { rows } = await query(
      `INSERT INTO review_comments (id, asset_id, parent_id, time_ms, body, drawing, internal, author_type,
                                    user_id, author_name, link_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
      [newId('rc'), data.assetId, data.parentId || null, data.timeMs ?? null, data.body,
       data.drawing ? JSON.stringify(data.drawing) : null, !!data.internal, data.authorType,
       data.userId || null, data.authorName, data.linkId || null]
    );
    return toComment(rows[0]);
  },

  async setResolved(id, resolved, by) {
    const { rows } = await query(
      `UPDATE review_comments SET resolved_at = ${resolved ? 'NOW()' : 'NULL'}, resolved_by = $1 WHERE id = $2 RETURNING *`,
      [resolved ? by : null, id]
    );
    return toComment(rows[0]);
  },

  async deleteComment(id) {
    const { rowCount } = await query('DELETE FROM review_comments WHERE id = $1', [id]);
    return rowCount > 0;
  },

  // Share links
  async createLink(data) {
    const { rows } = await query(
      `INSERT INTO review_links (id, task_id, password_hash, allow_download, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [`rl${crypto.randomBytes(12).toString('base64url')}`, data.taskId, data.passwordHash || null,
       !!data.allowDownload, data.expiresAt || null, data.createdBy]
    );
    return toLink(rows[0]);
  },

  async listLinks(taskId) {
    const { rows } = await query(
      'SELECT * FROM review_links WHERE task_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC', [taskId]
    );
    return rows.map(toLink);
  },

  async getLink(id) {
    const { rows } = await query('SELECT * FROM review_links WHERE id = $1', [id]);
    return toLink(rows[0]) || null;
  },

  async revokeLink(id) {
    const { rows } = await query('UPDATE review_links SET revoked_at = NOW() WHERE id = $1 RETURNING *', [id]);
    return toLink(rows[0]) || null;
  },

  async touchLink(id) {
    await query('UPDATE review_links SET last_opened_at = NOW() WHERE id = $1', [id]);
  },

  // Counts for task lists: drafts and open client comments per task.
  async summaryForTask(taskId) {
    const { rows } = await query(
      `SELECT (SELECT COUNT(*) FROM review_assets WHERE task_id = $1 AND status = 'ready')::int AS versions,
              (SELECT COUNT(*) FROM review_comments c JOIN review_assets a ON a.id = c.asset_id
                WHERE a.task_id = $1 AND c.resolved_at IS NULL AND c.parent_id IS NULL)::int AS open_comments`,
      [taskId]
    );
    return { versions: rows[0].versions, openComments: rows[0].open_comments };
  }
};
