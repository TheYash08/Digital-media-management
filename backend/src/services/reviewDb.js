// Data access for the review workspace: projects, nested folders, review
// items (one video and its versions), timecoded comments and share links.
const crypto = require('crypto');
const { query } = require('../db/pool');

const newId = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

const toProject = (r) => r && ({
  id: r.id,
  name: r.name,
  clientId: r.client_id,
  clientName: r.client_name || null,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at
});

const toFolder = (r) => r && ({
  id: r.id,
  projectId: r.project_id,
  parentId: r.parent_id,
  name: r.name,
  createdAt: r.created_at
});

const toItem = (r) => r && ({
  id: r.id,
  projectId: r.project_id,
  folderId: r.folder_id,
  name: r.name,
  taskId: r.task_id,
  label: r.label,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at
});

const toAsset = (r) => r && ({
  id: r.id,
  itemId: r.item_id,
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
  storageMode: r.storage_mode || null,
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
  mentions: r.mentions || [],
  createdAt: r.created_at
});

const toLink = (r) => r && ({
  id: r.id,
  itemId: r.item_id,
  folderId: r.folder_id,
  projectId: r.project_id,
  hasPassword: !!r.password_hash,
  passwordHash: r.password_hash,
  allowDownload: r.allow_download,
  expiresAt: r.expires_at,
  revokedAt: r.revoked_at,
  lastOpenedAt: r.last_opened_at,
  createdBy: r.created_by,
  createdAt: r.created_at
});

const PROJECT_SELECT = `SELECT p.*, c.name AS client_name FROM review_projects p LEFT JOIN clients c ON c.id = p.client_id`;

// Per-item summary used by grids: newest ready version, version count, open
// comments, how many times the client asked for changes, last activity.
const ITEM_SUMMARY = `
  SELECT i.*,
         v.versions, v.latest_id, v.rounds,
         cm.open_comments, cm.last_comment
    FROM review_items i
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::int AS versions,
             (ARRAY_AGG(a.id ORDER BY a.version DESC))[1] AS latest_id,
             COUNT(*) FILTER (WHERE a.decision = 'changes_requested')::int AS rounds
        FROM review_assets a WHERE a.item_id = i.id AND a.status = 'ready') v ON true
    LEFT JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE c.resolved_at IS NULL AND c.parent_id IS NULL AND c.internal = FALSE)::int AS open_comments,
             MAX(c.created_at) AS last_comment
        FROM review_comments c JOIN review_assets a ON a.id = c.asset_id
       WHERE a.item_id = i.id) cm ON true`;

module.exports = {
  newId,

  // ---------- Projects ----------
  async listProjects() {
    const { rows } = await query(
      `SELECT p.*, c.name AS client_name,
              (SELECT COUNT(*) FROM review_items i WHERE i.project_id = p.id)::int AS item_count,
              (SELECT a.id FROM review_assets a JOIN review_items i ON i.id = a.item_id
                WHERE i.project_id = p.id AND a.status = 'ready' ORDER BY a.created_at DESC LIMIT 1) AS cover_id,
              GREATEST(p.updated_at,
                       (SELECT MAX(i.updated_at) FROM review_items i WHERE i.project_id = p.id)) AS last_activity
         FROM review_projects p LEFT JOIN clients c ON c.id = p.client_id
        ORDER BY last_activity DESC NULLS LAST`
    );
    return rows.map((r) => ({ ...toProject(r), itemCount: r.item_count, coverId: r.cover_id, lastActivity: r.last_activity }));
  },

  async getProject(id) {
    const { rows } = await query(`${PROJECT_SELECT} WHERE p.id = $1`, [id]);
    return toProject(rows[0]) || null;
  },

  async createProject({ name, clientId, createdBy }) {
    const { rows } = await query(
      'INSERT INTO review_projects (id, name, client_id, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [newId('rp'), name, clientId || null, createdBy]
    );
    return this.getProject(rows[0].id);
  },

  async updateProject(id, { name, clientId }) {
    await query(
      `UPDATE review_projects SET name = COALESCE($1, name),
              client_id = CASE WHEN $2::boolean THEN $3 ELSE client_id END, updated_at = NOW()
        WHERE id = $4`,
      [name ?? null, clientId !== undefined, clientId || null, id]
    );
    return this.getProject(id);
  },

  async deleteProject(id) {
    await query('DELETE FROM review_projects WHERE id = $1', [id]);
  },

  async touchProject(id) {
    await query('UPDATE review_projects SET updated_at = NOW() WHERE id = $1', [id]);
  },

  // ---------- Folders ----------
  async getFolder(id) {
    const { rows } = await query('SELECT * FROM review_folders WHERE id = $1', [id]);
    return toFolder(rows[0]) || null;
  },

  async listFolders(projectId, parentId) {
    const { rows } = await query(
      `SELECT f.*,
              (SELECT COUNT(*) FROM review_items i WHERE i.folder_id = f.id)::int AS item_count,
              (SELECT COUNT(*) FROM review_folders s WHERE s.parent_id = f.id)::int AS folder_count
         FROM review_folders f
        WHERE f.project_id = $1 AND f.parent_id IS NOT DISTINCT FROM $2
        ORDER BY LOWER(f.name)`,
      [projectId, parentId || null]
    );
    return rows.map((r) => ({ ...toFolder(r), itemCount: r.item_count, folderCount: r.folder_count }));
  },

  async allFolders(projectId) {
    const { rows } = await query('SELECT * FROM review_folders WHERE project_id = $1 ORDER BY LOWER(name)', [projectId]);
    return rows.map(toFolder);
  },

  // The folder and every folder inside it, at any depth.
  async folderTreeIds(folderId) {
    const { rows } = await query(
      `WITH RECURSIVE t AS (SELECT id FROM review_folders WHERE id = $1
                            UNION ALL SELECT f.id FROM review_folders f JOIN t ON f.parent_id = t.id)
       SELECT id FROM t`,
      [folderId]
    );
    return rows.map((r) => r.id);
  },

  // Root-first chain of folders down to (and including) folderId.
  async folderPath(folderId) {
    if (!folderId) return [];
    const { rows } = await query(
      `WITH RECURSIVE t AS (SELECT *, 0 AS depth FROM review_folders WHERE id = $1
                            UNION ALL SELECT f.*, t.depth + 1 FROM review_folders f JOIN t ON f.id = t.parent_id)
       SELECT * FROM t ORDER BY depth DESC`,
      [folderId]
    );
    return rows.map(toFolder);
  },

  async createFolder({ projectId, parentId, name, createdBy }) {
    const { rows } = await query(
      'INSERT INTO review_folders (id, project_id, parent_id, name, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [newId('rf'), projectId, parentId || null, name, createdBy]
    );
    await this.touchProject(projectId);
    return toFolder(rows[0]);
  },

  async updateFolder(id, { name, parentId }) {
    const { rows } = await query(
      `UPDATE review_folders SET name = COALESCE($1, name),
              parent_id = CASE WHEN $2::boolean THEN $3 ELSE parent_id END
        WHERE id = $4 RETURNING *`,
      [name ?? null, parentId !== undefined, parentId || null, id]
    );
    return toFolder(rows[0]);
  },

  async deleteFolder(id) {
    await query('DELETE FROM review_folders WHERE id = $1', [id]);
  },

  // ---------- Items ----------
  async getItem(id) {
    const { rows } = await query('SELECT * FROM review_items WHERE id = $1', [id]);
    return toItem(rows[0]) || null;
  },

  // Items with their summary. Filter by { projectId, folderId } (folderId null
  // = project root), { folderIds } (several folders), { ids } or { taskId }.
  async listItemSummaries(filter) {
    const where = [];
    const params = [];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (filter.projectId) where.push(`i.project_id = ${p(filter.projectId)}`);
    if ('folderId' in filter) where.push(`i.folder_id IS NOT DISTINCT FROM ${p(filter.folderId || null)}`);
    if (filter.folderIds) where.push(`(i.folder_id = ANY(${p(filter.folderIds)})${filter.includeRoot ? ' OR i.folder_id IS NULL' : ''})`);
    if (filter.ids) where.push(`i.id = ANY(${p(filter.ids)})`);
    if (filter.taskId) where.push(`i.task_id = ${p(filter.taskId)}`);
    const { rows } = await query(`${ITEM_SUMMARY} WHERE ${where.join(' AND ') || 'TRUE'} ORDER BY i.updated_at DESC`, params);
    const latestIds = rows.map((r) => r.latest_id).filter(Boolean);
    const latest = latestIds.length
      ? (await query('SELECT * FROM review_assets WHERE id = ANY($1)', [latestIds])).rows.map(toAsset)
      : [];
    const byId = new Map(latest.map((a) => [a.id, a]));
    return rows.map((r) => ({
      ...toItem(r),
      versions: r.versions || 0,
      rounds: r.rounds || 0,
      openComments: r.open_comments || 0,
      latest: byId.get(r.latest_id) || null,
      lastActivity: [r.updated_at, r.last_comment].filter(Boolean).map((d) => new Date(d)).sort((a, b) => b - a)[0]
    }));
  },

  async createItem({ projectId, folderId, name, taskId, createdBy }) {
    const { rows } = await query(
      `INSERT INTO review_items (id, project_id, folder_id, name, task_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [newId('ri'), projectId, folderId || null, name, taskId || null, createdBy]
    );
    return toItem(rows[0]);
  },

  async updateItem(id, fields) {
    const sets = [];
    const params = [];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (fields.name !== undefined) sets.push(`name = ${p(fields.name)}`);
    if (fields.label !== undefined) sets.push(`label = ${p(fields.label)}`);
    if (fields.taskId !== undefined) sets.push(`task_id = ${p(fields.taskId || null)}`);
    if (fields.folderId !== undefined) sets.push(`folder_id = ${p(fields.folderId || null)}`);
    sets.push('updated_at = NOW()');
    const { rows } = await query(`UPDATE review_items SET ${sets.join(', ')} WHERE id = ${p(id)} RETURNING *`, params);
    return toItem(rows[0]) || null;
  },

  async touchItem(id) {
    await query('UPDATE review_items SET updated_at = NOW() WHERE id = $1', [id]);
  },

  async deleteItem(id) {
    await query('DELETE FROM review_items WHERE id = $1', [id]);
  },

  // Every stored file under a project / folder tree / item, for cleanup
  // before the rows are deleted.
  async assetsUnder({ projectId, folderIds, itemId }) {
    let rows;
    if (itemId) ({ rows } = await query('SELECT * FROM review_assets WHERE item_id = $1', [itemId]));
    else if (folderIds) {
      ({ rows } = await query(
        'SELECT a.* FROM review_assets a JOIN review_items i ON i.id = a.item_id WHERE i.folder_id = ANY($1)', [folderIds]
      ));
    } else {
      ({ rows } = await query(
        'SELECT a.* FROM review_assets a JOIN review_items i ON i.id = a.item_id WHERE i.project_id = $1', [projectId]
      ));
    }
    return rows.map(toAsset);
  },

  // ---------- Versions ----------
  async listAssets(itemId, { readyOnly = false } = {}) {
    const { rows } = await query(
      `SELECT * FROM review_assets WHERE item_id = $1 ${readyOnly ? "AND status = 'ready'" : ''} ORDER BY version`,
      [itemId]
    );
    return rows.map(toAsset);
  },

  async getAsset(id) {
    const { rows } = await query('SELECT * FROM review_assets WHERE id = $1', [id]);
    return toAsset(rows[0]) || null;
  },

  // The next version number is taken inside the insert; the unique
  // (item_id, version) index settles two uploads racing for the same number.
  async createAsset(data) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const { rows } = await query(
          `INSERT INTO review_assets (id, item_id, version, name, size, mime_type, duration_ms, width, height, fps,
                                      storage_key, uploaded_by, uploaded_by_name, storage_mode)
           VALUES ($1, $2, (SELECT COALESCE(MAX(version), 0) + 1 FROM review_assets WHERE item_id = $2),
                   $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING *`,
          [data.id, data.itemId, data.name, data.size, data.mimeType, data.durationMs, data.width, data.height,
           data.fps, data.storageKey, data.uploadedBy, data.uploadedByName, data.storageMode || null]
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

  // How many times the client has sent this item back so far.
  async revisionRounds(itemId) {
    const { rows } = await query(
      "SELECT COUNT(*)::int AS n FROM review_assets WHERE item_id = $1 AND decision = 'changes_requested'", [itemId]
    );
    return rows[0].n;
  },

  // ---------- Smaller copies (renditions) ----------
  async queueRenditions(assetId, kinds, storageMode) {
    for (const kind of kinds) {
      await query(
        `INSERT INTO review_renditions (id, asset_id, kind, storage_mode) VALUES ($1, $2, $3, $4)
         ON CONFLICT (asset_id, kind) DO UPDATE SET status = 'queued', attempts = 0, error = NULL, updated_at = NOW()`,
        [newId('rr'), assetId, kind, storageMode]
      );
    }
  },

  // { assetId: [rendition, ...] } for these versions.
  async renditionsFor(assetIds) {
    const out = new Map();
    if (!assetIds.length) return out;
    const { rows } = await query(
      'SELECT * FROM review_renditions WHERE asset_id = ANY($1) ORDER BY created_at', [assetIds]
    );
    rows.forEach((r) => {
      if (!out.has(r.asset_id)) out.set(r.asset_id, []);
      out.get(r.asset_id).push({
        id: r.id, assetId: r.asset_id, kind: r.kind, status: r.status, size: r.size ? Number(r.size) : null,
        width: r.width, height: r.height, error: r.error
      });
    });
    return out;
  },

  // Claim the oldest version with work waiting for this storage, and lock all
  // its waiting copies. Copies stuck "processing" for 30 minutes (a crashed
  // worker) are picked up again.
  async claimRenditionJob(storageMode) {
    const { rows } = await query(
      `UPDATE review_renditions SET status = 'processing', locked_at = NOW(), attempts = attempts + 1, updated_at = NOW()
        WHERE asset_id = (
          SELECT asset_id FROM review_renditions
           WHERE storage_mode = $1
             AND (status = 'queued' OR (status = 'processing' AND locked_at < NOW() - INTERVAL '30 minutes'))
           ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
          AND storage_mode = $1
          AND (status = 'queued' OR (status = 'processing' AND locked_at < NOW() - INTERVAL '30 minutes'))
       RETURNING *`,
      [storageMode]
    );
    if (!rows.length) return null;
    const asset = await this.getAsset(rows[0].asset_id);
    return { asset, renditions: rows.map((r) => ({ id: r.id, kind: r.kind, attempts: r.attempts })) };
  },

  // Ready versions that never got copies (uploaded before the worker existed).
  async assetsWithoutRenditions(limit = 20) {
    const { rows } = await query(
      `SELECT a.* FROM review_assets a
        WHERE a.status = 'ready' AND a.item_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM review_renditions r WHERE r.asset_id = a.id)
        ORDER BY a.created_at DESC LIMIT $1`,
      [limit]
    );
    return rows.map(toAsset);
  },

  async finishRendition(id, { status, size, width, height, error }) {
    await query(
      `UPDATE review_renditions SET status = $1, size = $2, width = $3, height = $4, error = $5, locked_at = NULL, updated_at = NOW()
        WHERE id = $6`,
      [status, size ?? null, width ?? null, height ?? null, error ? String(error).slice(0, 500) : null, id]
    );
  },

  // ---------- Comments ----------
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
                                    user_id, author_name, link_id, mentions)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [newId('rc'), data.assetId, data.parentId || null, data.timeMs ?? null, data.body,
       data.drawing ? JSON.stringify(data.drawing) : null, !!data.internal, data.authorType,
       data.userId || null, data.authorName, data.linkId || null, JSON.stringify(data.mentions || [])]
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

  // ---------- Share links ----------
  async createLink(data) {
    const { rows } = await query(
      `INSERT INTO review_links (id, item_id, folder_id, project_id, password_hash, allow_download, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [`rl${crypto.randomBytes(12).toString('base64url')}`, data.itemId || null, data.folderId || null,
       data.projectId || null, data.passwordHash || null, !!data.allowDownload, data.expiresAt || null, data.createdBy]
    );
    return toLink(rows[0]);
  },

  // Live links that point exactly at this item, folder or project.
  async listLinks({ itemId, folderId, projectId }) {
    const col = itemId ? 'item_id' : folderId ? 'folder_id' : 'project_id';
    const { rows } = await query(
      `SELECT * FROM review_links WHERE ${col} = $1 AND revoked_at IS NULL ORDER BY created_at DESC`,
      [itemId || folderId || projectId]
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
  }
};
