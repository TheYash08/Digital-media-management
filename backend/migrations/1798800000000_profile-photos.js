// Profile photos: one small, already cropped picture per person, kept in the
// database so it works whether or not a file store is connected.
// `id` is a random value that goes in the picture's address. It changes with
// every upload, so browsers can keep a picture for good.
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE user_photos (
      user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      id           TEXT NOT NULL UNIQUE,
      type         TEXT NOT NULL CHECK (type IN ('image/jpeg', 'image/png', 'image/webp')),
      data         BYTEA NOT NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX user_photos_workspace_idx ON user_photos (workspace_id);
    ALTER TABLE user_photos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY workspace_only ON user_photos TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
    GRANT SELECT, INSERT, UPDATE, DELETE ON user_photos TO velnox_app;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    UPDATE users SET avatar_url = NULL WHERE avatar_url LIKE '/api/avatars/%';
    DROP TABLE user_photos;
  `);
};
