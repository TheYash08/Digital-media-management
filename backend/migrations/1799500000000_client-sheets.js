// Sheets are kept client by client, like Files.
// - general: a sheet for work without a client (General). Without it, a sheet
//   with no client covers every client's work.
// - Names only have to differ inside one client, so each can have a "January".
const PLACE = "COALESCE(client_id, CASE WHEN general THEN 'none' ELSE 'all' END)";

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE task_sheets ADD COLUMN general BOOLEAN NOT NULL DEFAULT FALSE,
      ADD CONSTRAINT task_sheets_general_check CHECK (NOT general OR client_id IS NULL);
    DROP INDEX task_sheets_name_idx;
    CREATE UNIQUE INDEX task_sheets_place_name_idx ON task_sheets (workspace_id, (${PLACE}), LOWER(name));
  `);
};

exports.down = (pgm) => {
  // Names could repeat by now; the later ones get their id added.
  pgm.sql(`
    DELETE FROM task_sheets WHERE general;
    UPDATE task_sheets s SET name = LEFT(s.name, 20) || ' ' || s.id
     WHERE EXISTS (SELECT 1 FROM task_sheets o WHERE o.workspace_id = s.workspace_id AND LOWER(o.name) = LOWER(s.name) AND (o.created_at, o.id) < (s.created_at, s.id));
    DROP INDEX task_sheets_place_name_idx;
    CREATE UNIQUE INDEX task_sheets_name_idx ON task_sheets (workspace_id, LOWER(name));
    ALTER TABLE task_sheets DROP COLUMN general;
  `);
};
