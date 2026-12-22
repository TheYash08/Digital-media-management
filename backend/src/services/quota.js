// How much each workspace may store: review videos and their versions, files on
// comments and the file library. Without a limit, anyone who signs up could
// fill the storage bucket at the agency's cost.
//
// workspaces.storage_gb sets it for one workspace; WORKSPACE_STORAGE_GB for all
// the others (10 GB, the free plan, when it isn't set).
const { query } = require('../db/pool');

const GB = 1024 ** 3;
const defaultGb = () => {
  const n = Number(process.env.WORKSPACE_STORAGE_GB);
  return Number.isFinite(n) && n > 0 ? n : 10;
};

const usage = async () => {
  const { rows } = await query(
    `SELECT (SELECT COALESCE(SUM(size), 0) FROM review_assets)
          + (SELECT COALESCE(SUM(size), 0) FROM review_attachments)
          + (SELECT COALESCE(SUM(size), 0) FROM files WHERE kind = 'upload') AS used,
            (SELECT storage_gb FROM workspaces) AS gb`
  );
  return { used: Number(rows[0].used), limit: (rows[0].gb ?? defaultGb()) * GB };
};

// Returns a message when `bytes` more won't fit, or null.
const noRoomFor = async (bytes) => {
  const { used, limit } = await usage();
  if (used + bytes <= limit) return null;
  return `This account's ${Math.round(limit / GB)} GB of storage is full. Delete old versions or files to make room.`;
};

module.exports = { usage, noRoomFor };
