// Voice notes, attachments, emoji reactions, unread marks and captions for the
// review room, plus what's needed to send only the comments that changed.
//
// - review_comments.updated_at: moves on every change, so an open page can ask
//   "what changed since …" instead of loading everything again.
// - review_comments.deleted_at: a deleted comment is emptied and kept for a
//   week so open pages learn it went away; then the row is removed.
// - review_attachments: uploaded before the comment is sent. comment_id NULL =
//   not sent (yet); those are cleaned up after a day.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE review_comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
    UPDATE review_comments SET updated_at = GREATEST(created_at, resolved_at) WHERE updated_at IS NULL;
    ALTER TABLE review_comments ALTER COLUMN updated_at SET DEFAULT NOW();
    ALTER TABLE review_comments ALTER COLUMN updated_at SET NOT NULL;
    ALTER TABLE review_comments ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS review_comments_changed_idx ON review_comments (asset_id, updated_at);

    CREATE TABLE IF NOT EXISTS review_attachments (
      id           TEXT PRIMARY KEY,
      asset_id     TEXT NOT NULL REFERENCES review_assets(id) ON DELETE CASCADE,
      comment_id   TEXT REFERENCES review_comments(id) ON DELETE CASCADE,
      kind         TEXT NOT NULL CHECK (kind IN ('file', 'voice')),
      name         TEXT NOT NULL,
      size         INTEGER NOT NULL,
      mime_type    TEXT NOT NULL,
      duration_ms  INTEGER,
      peaks        JSONB,
      storage_key  TEXT NOT NULL,
      storage_mode TEXT NOT NULL,
      upload_id    TEXT,
      status       TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready')),
      user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
      link_id      TEXT REFERENCES review_links(id) ON DELETE SET NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS review_attachments_comment_idx ON review_attachments (comment_id);
    CREATE INDEX IF NOT EXISTS review_attachments_asset_idx ON review_attachments (asset_id);
    CREATE INDEX IF NOT EXISTS review_attachments_unsent_idx ON review_attachments (created_at) WHERE comment_id IS NULL;

    CREATE TABLE IF NOT EXISTS review_reactions (
      comment_id  TEXT NOT NULL REFERENCES review_comments(id) ON DELETE CASCADE,
      actor       TEXT NOT NULL,
      emoji       TEXT NOT NULL,
      author_name TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (comment_id, actor, emoji)
    );

    CREATE TABLE IF NOT EXISTS review_reads (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL REFERENCES review_items(id) ON DELETE CASCADE,
      seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, item_id)
    );
    CREATE INDEX IF NOT EXISTS review_reads_item_idx ON review_reads (item_id);

    CREATE TABLE IF NOT EXISTS review_captions (
      asset_id   TEXT PRIMARY KEY REFERENCES review_assets(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      body       TEXT NOT NULL,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS review_captions;
    DROP TABLE IF EXISTS review_reads;
    DROP TABLE IF EXISTS review_reactions;
    DROP TABLE IF EXISTS review_attachments;
    DELETE FROM review_comments WHERE deleted_at IS NOT NULL;
    DROP INDEX IF EXISTS review_comments_changed_idx;
    ALTER TABLE review_comments DROP COLUMN IF EXISTS deleted_at;
    ALTER TABLE review_comments DROP COLUMN IF EXISTS updated_at;
  `);
};
