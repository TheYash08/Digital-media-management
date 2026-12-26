// Sheets: tabs above the Tasks table. A sheet is a saved view of the one task
// list (a client, a month or both), so it holds no tasks of its own.
// - month is "2027-01", counted in the agency's time zone.
// - columns lists what the sheet shows: built-in names and task_fields ids.
// Deleting a client deletes its sheets: without the client they would show
// everybody's work. Its tasks stay.
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE task_sheets (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      client_id    TEXT REFERENCES clients(id) ON DELETE CASCADE,
      month        TEXT CHECK (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
      columns      JSONB NOT NULL DEFAULT '[]'::jsonb,
      position     INTEGER NOT NULL DEFAULT 0,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (client_id IS NOT NULL OR month IS NOT NULL)
    );
    CREATE UNIQUE INDEX task_sheets_name_idx ON task_sheets (workspace_id, LOWER(name));
    CREATE INDEX task_sheets_client_idx ON task_sheets (client_id);
    ALTER TABLE task_sheets ENABLE ROW LEVEL SECURITY;
    CREATE POLICY workspace_only ON task_sheets TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
    GRANT SELECT, INSERT, UPDATE, DELETE ON task_sheets TO velnox_app;
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP TABLE task_sheets;');
};
