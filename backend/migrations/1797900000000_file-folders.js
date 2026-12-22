// Folders and subfolders inside each client's files (and the agency's own
// "General" files with no client), like a project's folders in Frame.io.
//
// - file_folders: one row per folder. parent_id is the folder it sits in
//   (NULL: the top of the client). client_id NULL is the General space.
// - files.folder_id: the folder a file sits in (NULL: the top of its client).
//   Deleting a folder moves what was in it up one level, so nothing is lost.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS file_folders (
      id         TEXT PRIMARY KEY,
      client_id  TEXT REFERENCES clients(id) ON DELETE CASCADE,
      parent_id  TEXT REFERENCES file_folders(id) ON DELETE CASCADE,
      name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS file_folders_client_idx ON file_folders (client_id, parent_id);
    CREATE INDEX IF NOT EXISTS file_folders_parent_idx ON file_folders (parent_id);

    ALTER TABLE files ADD COLUMN IF NOT EXISTS folder_id TEXT REFERENCES file_folders(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS files_folder_idx ON files (folder_id);
    CREATE INDEX IF NOT EXISTS files_client_idx ON files (client_id);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE files DROP COLUMN IF EXISTS folder_id;
    DROP TABLE IF EXISTS file_folders;
  `);
};
