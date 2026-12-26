// The content calendar.
// - content_posts: one planned post of a client. publish_on is empty while it
//   has no date yet. revision goes up when the words change, so a client can
//   only approve what they were looking at. A post goes with its client.
// - calendar_links: the link a client opens without signing in. One works at a
//   time per client. Only the id is stored; the link also carries a signature.
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE content_posts (
      id            TEXT PRIMARY KEY,
      workspace_id  TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      client_id     TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      title         TEXT NOT NULL,
      caption       TEXT NOT NULL DEFAULT '',
      platform      TEXT NOT NULL CHECK (platform IN ('instagram', 'youtube', 'linkedin', 'facebook', 'x', 'threads', 'tiktok', 'other')),
      status        TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'scripted', 'shot', 'editing', 'approved', 'posted')),
      publish_on    DATE,
      live_url      TEXT NOT NULL DEFAULT '',
      task_id       TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      decision      TEXT CHECK (decision IN ('approved', 'changes')),
      decision_by   TEXT,
      decision_note TEXT,
      decided_at    TIMESTAMPTZ,
      revision      INTEGER NOT NULL DEFAULT 1,
      created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX content_posts_month_idx ON content_posts (workspace_id, publish_on);
    CREATE INDEX content_posts_client_idx ON content_posts (client_id, publish_on);
    CREATE INDEX content_posts_task_idx ON content_posts (task_id);

    CREATE TABLE calendar_links (
      id             TEXT PRIMARY KEY,
      workspace_id   TEXT NOT NULL DEFAULT ${CURRENT} REFERENCES workspaces(id) ON DELETE CASCADE,
      client_id      TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      created_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at     TIMESTAMPTZ,
      last_opened_at TIMESTAMPTZ
    );
    CREATE INDEX calendar_links_workspace_idx ON calendar_links (workspace_id);
    CREATE UNIQUE INDEX calendar_links_open_idx ON calendar_links (client_id) WHERE revoked_at IS NULL;
  `);
  for (const t of ['content_posts', 'calendar_links']) {
    pgm.sql(`
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY workspace_only ON ${t} TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
      GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO velnox_app;
    `);
  }
};

exports.down = (pgm) => {
  pgm.sql('DROP TABLE calendar_links; DROP TABLE content_posts;');
};
