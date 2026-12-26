// The Tasks table: columns each agency adds itself.
// - task_fields: the columns (text, number, date, select or link).
// - tasks.custom: what a task has in them, as { "<field id>": value }. Kept on
//   the task, so a page of tasks loads its extra columns without another query.
// - Two indexes for the orders the list and the table are read in.
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE task_fields (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      type         TEXT NOT NULL CHECK (type IN ('text', 'number', 'date', 'select', 'link')),
      options      JSONB NOT NULL DEFAULT '[]'::jsonb,
      position     INTEGER NOT NULL DEFAULT 0,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX task_fields_name_idx ON task_fields (workspace_id, LOWER(name));
    ALTER TABLE task_fields ENABLE ROW LEVEL SECURITY;
    CREATE POLICY workspace_only ON task_fields TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
    GRANT SELECT, INSERT, UPDATE, DELETE ON task_fields TO velnox_app;

    ALTER TABLE tasks ADD COLUMN custom JSONB NOT NULL DEFAULT '{}'::jsonb;
    CREATE INDEX tasks_workspace_created_idx ON tasks (workspace_id, created_at DESC, id);
    CREATE INDEX tasks_workspace_deadline_idx ON tasks (workspace_id, deadline, id);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX tasks_workspace_deadline_idx;
    DROP INDEX tasks_workspace_created_idx;
    ALTER TABLE tasks DROP COLUMN custom;
    DROP TABLE task_fields;
  `);
};
