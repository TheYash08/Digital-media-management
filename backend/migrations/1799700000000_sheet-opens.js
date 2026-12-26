// When each person last opened a sheet, for "Opened 25 Dec" on its card and to
// put the ones they use first.
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE sheet_opens (
      sheet_id     TEXT NOT NULL REFERENCES task_sheets(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      opened_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (sheet_id, user_id)
    );
    CREATE INDEX sheet_opens_user_idx ON sheet_opens (user_id);
    ALTER TABLE sheet_opens ENABLE ROW LEVEL SECURITY;
    CREATE POLICY workspace_only ON sheet_opens TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
    GRANT SELECT, INSERT, UPDATE, DELETE ON sheet_opens TO velnox_app;
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP TABLE sheet_opens;');
};
