// How much each workspace stores and may store: review videos with all their
// versions, files on comments, the file library, and the rows in the sheets. Without a limit, anyone
// who signs up could fill the storage bucket at Velnox's cost.
//
// workspaces.plan sets the limit; workspaces.storage_gb overrides it for one
// workspace. The smaller copies the transcode worker makes for playback don't
// count: people didn't upload them and can't delete them.
//
// Rows are text, about half a KB each, so a full account stops uploads but
// never stops anyone from adding a task.
const { query } = require('../db/pool');

const GB = 1024 ** 3;

// Price in rupees a month. Nothing is charged yet: a plan is set by hand in
// workspaces.plan until there are payments.
const PLANS = [
  { id: 'free', name: 'Free', gb: 3, price: 0 },
  { id: 'editor', name: 'Single editor', gb: 50, price: 1000 },
  { id: 'agency', name: 'Agency', gb: 100, price: 4000 }
];

// Every stored file, one row each.
//   videos      the newest version of a video
//   versions    versions with a newer one after them
//   unfinished  a video whose upload never finished (its space stays reserved)
//   files       the file library
//   comments    files and voice notes on review comments
//   sheets      the rows in the sheets: one per task, however many sheets show it
const STORED = `
  WITH versions AS (
    SELECT a.*, i.name AS item_name, p.client_id,
           MAX(a.version) FILTER (WHERE a.status = 'ready') OVER (PARTITION BY a.item_id) AS newest,
           COUNT(*) OVER (PARTITION BY a.item_id) AS of_versions
      FROM review_assets a
      LEFT JOIN review_items i ON i.id = a.item_id
      LEFT JOIN review_projects p ON p.id = i.project_id
  ), stored AS (
    SELECT CASE WHEN status <> 'ready' THEN 'unfinished' WHEN version = newest THEN 'videos' ELSE 'versions' END AS kind,
           id, COALESCE(item_name, name) AS name, size::bigint AS bytes, client_id, uploaded_by AS user_id, uploaded_by_name AS by_name,
           created_at AS at, item_id, version, of_versions
      FROM versions
    UNION ALL
    SELECT 'files', id, name, size, client_id, uploaded_by, uploaded_by_name, uploaded_at, NULL, NULL, NULL
      FROM files WHERE kind = 'upload'
    UNION ALL
    SELECT 'comments', t.id, t.name, t.size, v.client_id, t.user_id, CASE WHEN t.user_id IS NULL THEN 'Clients, on review links' END,
           t.created_at, v.item_id, NULL, NULL
      FROM review_attachments t JOIN versions v ON v.id = t.asset_id
    UNION ALL
    SELECT 'sheets', t.id, t.title, pg_column_size(t), t.client_id, t.created_by, NULL, t.created_at, NULL, NULL, NULL
      FROM tasks t
  )`;

const limitOf = (row) => (row.storage_gb ?? PLANS.find((p) => p.id === row.plan).gb) * GB;

// { used, limit, plan }: what the meter shows and uploads are checked against.
const usage = async () => {
  const { rows } = await query(
    `SELECT (SELECT COALESCE(SUM(size), 0) FROM review_assets)
          + (SELECT COALESCE(SUM(size), 0) FROM review_attachments)
          + (SELECT COALESCE(SUM(size), 0) FROM files WHERE kind = 'upload')
          + (SELECT COALESCE(SUM(pg_column_size(t)), 0) FROM tasks t) AS used,
            (SELECT COALESCE(SUM(bytes), 0) FROM deleted_things) AS deleted, w.plan, w.storage_gb
       FROM workspaces w`
  );
  const deleted = Number(rows[0].deleted); // recently deleted, still stored (services/bin.js)
  return { used: Number(rows[0].used) + deleted, deleted, limit: limitOf(rows[0]), plan: rows[0].plan };
};

const LIST = 25;
const COUNTS = "COUNT(*) FILTER (WHERE s.kind <> 'sheets') AS files, COUNT(*) FILTER (WHERE s.kind = 'sheets') AS rows";
const toFile = (r) => ({
  kind: r.kind, id: r.id, name: r.name, bytes: Number(r.bytes), clientId: r.client_id, clientName: r.client_name, by: r.by, at: r.at,
  itemId: r.item_id, version: r.version, onlyVersion: r.of_versions === null ? null : Number(r.of_versions) === 1
});

// What the space went on: by kind, by client, by person, and the biggest files.
const breakdown = async () => {
  const files = (where) => query(
    `${STORED} SELECT s.*, c.name AS client_name, COALESCE(u.name, s.by_name) AS by
       FROM stored s LEFT JOIN clients c ON c.id = s.client_id LEFT JOIN users u ON u.id = s.user_id
      WHERE ${where} ORDER BY s.bytes DESC, s.at LIMIT ${LIST}`
  );
  const [total, kinds, clients, people, biggest, old] = await Promise.all([
    usage(),
    query(`${STORED} SELECT kind, SUM(bytes) AS bytes, COUNT(*) AS files,
             COALESCE(SUM(bytes) FILTER (WHERE at > NOW() - INTERVAL '30 days'), 0) AS lately FROM stored GROUP BY kind`),
    query(`${STORED} SELECT s.client_id AS id, c.name, SUM(s.bytes) AS bytes, ${COUNTS}
             FROM stored s LEFT JOIN clients c ON c.id = s.client_id GROUP BY s.client_id, c.name ORDER BY bytes DESC, c.name`),
    query(`${STORED} SELECT s.user_id AS id, COALESCE(u.name, s.by_name) AS name, u.avatar_url, SUM(s.bytes) AS bytes, ${COUNTS}
             FROM stored s LEFT JOIN users u ON u.id = s.user_id
            GROUP BY s.user_id, COALESCE(u.name, s.by_name), u.avatar_url ORDER BY bytes DESC, name`),
    files("s.kind NOT IN ('comments', 'sheets')"),
    files("s.kind IN ('versions', 'unfinished')")
  ]);
  const share = (r) => ({ id: r.id, name: r.name, bytes: Number(r.bytes), files: Number(r.files), rows: Number(r.rows) });
  return {
    ...total,
    plans: PLANS,
    addedLately: kinds.rows.reduce((n, r) => n + Number(r.lately), 0),
    kinds: Object.fromEntries(kinds.rows.map((r) => [r.kind, { bytes: Number(r.bytes), files: Number(r.files) }])),
    clients: clients.rows.map(share),
    people: people.rows.map((r) => ({ ...share(r), avatarUrl: r.avatar_url || null })),
    biggest: biggest.rows.map(toFile),
    old: old.rows.map(toFile)
  };
};

const nice = (bytes) => (Math.round(bytes / 1024 ** 2) >= 1024 ? `${Math.round((bytes / GB) * 10) / 10} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`);

// Returns a message when `bytes` more won't fit, or null.
const noRoomFor = async (bytes) => {
  const { used, limit, deleted } = await usage();
  if (used + bytes <= limit) return null;
  const why = limit - used < 1024 ** 2
    ? `This account's ${nice(limit)} of storage is full.`
    : `This file is ${nice(bytes)}, but only ${nice(limit - used)} of this account's ${nice(limit)} of storage is left.`;
  return `${why} ${deleted ? `Emptying “Recently deleted” on the Storage page frees ${nice(deleted)}.` : 'Delete old versions or files to make room.'}`;
};

module.exports = { usage, breakdown, noRoomFor, PLANS };
