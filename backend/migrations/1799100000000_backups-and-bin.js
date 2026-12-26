// backups: one row per nightly copy of the database (services/backup.js).
//   About the whole site, so the app's own role can't read it.
// deleted_things: videos, files and tasks someone deleted, kept for 7 days so
//   the owner can bring them back (services/bin.js). `rows` holds every
//   database row that went with it, by table.
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE backups (
      day         DATE PRIMARY KEY,
      status      TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed')),
      attempts    INTEGER NOT NULL DEFAULT 1,
      storage_key TEXT,
      bytes       BIGINT,
      row_count   BIGINT,
      error       TEXT,
      started_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at TIMESTAMPTZ
    );

    CREATE TABLE deleted_things (
      id              TEXT PRIMARY KEY,
      workspace_id    TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      kind            TEXT NOT NULL CHECK (kind IN ('project', 'folder', 'video', 'version', 'files', 'tasks')),
      name            TEXT NOT NULL,
      bytes           BIGINT NOT NULL DEFAULT 0,
      rows            JSONB NOT NULL,
      deleted_by_name TEXT,
      deleted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX deleted_things_workspace_idx ON deleted_things (workspace_id, deleted_at DESC);
    CREATE INDEX deleted_things_age_idx ON deleted_things (deleted_at);
    ALTER TABLE deleted_things ENABLE ROW LEVEL SECURITY;
    CREATE POLICY workspace_only ON deleted_things TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
    GRANT SELECT, INSERT, DELETE ON deleted_things TO velnox_app;
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP TABLE deleted_things; DROP TABLE backups;');
};
