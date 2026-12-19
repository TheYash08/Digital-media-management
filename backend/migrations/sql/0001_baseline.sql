-- Velnox database schema (PostgreSQL / Neon).
-- Safe to run more than once: every statement is IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'employee')),
  department    TEXT,
  manager_id    TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
  avatar_url    TEXT,
  title         TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS users_manager_idx ON users (manager_id);

CREATE TABLE IF NOT EXISTS tasks (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  type         TEXT NOT NULL CHECK (type IN ('video_editing', 'graphic_design', 'motion_graphics')),
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  manager_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_to  TEXT REFERENCES users(id) ON DELETE SET NULL,
  status       TEXT NOT NULL DEFAULT 'not_started'
               CHECK (status IN ('not_started', 'in_progress', 'shared_for_approval', 'changes_requested', 'finished')),
  urgency      TEXT NOT NULL DEFAULT 'medium' CHECK (urgency IN ('low', 'medium', 'high')),
  deadline     TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at   TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  approved_at  TIMESTAMPTZ,
  finished_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tasks_assigned_idx ON tasks (assigned_to);
CREATE INDEX IF NOT EXISTS tasks_manager_idx ON tasks (manager_id);
CREATE INDEX IF NOT EXISTS tasks_created_idx ON tasks (created_at DESC);

-- Agency clients (brands the work is for). Tasks can be linked to one client.
CREATE TABLE IF NOT EXISTS clients (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  industry      TEXT NOT NULL DEFAULT '',
  contact_name  TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  website       TEXT NOT NULL DEFAULT '',
  socials       JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes         TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS clients_name_unique ON clients (LOWER(name));

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS client_id TEXT REFERENCES clients(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS tasks_client_idx ON tasks (client_id);

-- Retainer: how many deliverables the agency owes this client each month (0 = no fixed number).
ALTER TABLE clients ADD COLUMN IF NOT EXISTS monthly_target INTEGER NOT NULL DEFAULT 0;

-- Uploaded files (e.g. a client's script PDFs). The bytes live in file storage
-- (Vercel Blob in production, a local folder in development); this is the record.
CREATE TABLE IF NOT EXISTS files (
  id               TEXT PRIMARY KEY,
  client_id        TEXT REFERENCES clients(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  size             BIGINT NOT NULL DEFAULT 0,
  mime_type        TEXT NOT NULL DEFAULT 'application/pdf',
  storage_key      TEXT NOT NULL,
  storage_url      TEXT,
  uploaded_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_name TEXT,
  uploaded_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS files_client_idx ON files (client_id);

-- File library: any common file type, or a link to a file kept elsewhere
-- (Google Drive, Frame.io, Dropbox...) for footage too big to upload.
ALTER TABLE files ADD COLUMN IF NOT EXISTS kind     TEXT NOT NULL DEFAULT 'upload';
ALTER TABLE files ADD COLUMN IF NOT EXISTS link_url TEXT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'other';
ALTER TABLE files ADD COLUMN IF NOT EXISTS task_id  TEXT REFERENCES tasks(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS files_task_idx ON files (task_id);

CREATE TABLE IF NOT EXISTS task_comments (
  id                TEXT PRIMARY KEY,
  task_id           TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id           TEXT,
  user_name         TEXT,
  user_role         TEXT,
  content           TEXT NOT NULL,
  is_change_request BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS task_comments_task_idx ON task_comments (task_id, created_at);

CREATE TABLE IF NOT EXISTS task_attachments (
  id          TEXT PRIMARY KEY,
  task_id     TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  size        TEXT,
  type        TEXT,
  url         TEXT NOT NULL DEFAULT '#',
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS task_attachments_task_idx ON task_attachments (task_id, uploaded_at);

-- A task attachment that is a library file points at it, so deleting the file
-- removes the attachment too.
ALTER TABLE task_attachments ADD COLUMN IF NOT EXISTS file_id TEXT REFERENCES files(id) ON DELETE CASCADE;
UPDATE task_attachments a SET file_id = f.id
  FROM files f
 WHERE a.file_id IS NULL AND a.url = '/api/files/' || f.id;

CREATE TABLE IF NOT EXISTS task_activity (
  id          TEXT PRIMARY KEY,
  task_id     TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id     TEXT,
  user_name   TEXT,
  action      TEXT NOT NULL,
  message     TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS task_activity_task_idx ON task_activity (task_id, occurred_at);

CREATE TABLE IF NOT EXISTS notifications (
  id           TEXT PRIMARY KEY,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT NOT NULL DEFAULT 'TASK_UPDATE',
  title        TEXT,
  message      TEXT,
  task_id      TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  read         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_recipient_idx ON notifications (recipient_id, created_at DESC);

-- Client video review (Frame.io-style). A task can have several drafts
-- (versions); each version has timecoded comments; share links let a client
-- review without an account.
CREATE TABLE IF NOT EXISTS review_assets (
  id               TEXT PRIMARY KEY,
  task_id          TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  version          INTEGER NOT NULL,
  name             TEXT NOT NULL,
  size             BIGINT NOT NULL DEFAULT 0,
  mime_type        TEXT NOT NULL DEFAULT 'video/mp4',
  duration_ms      INTEGER,
  width            INTEGER,
  height           INTEGER,
  fps              NUMERIC(6,3) NOT NULL DEFAULT 30,
  storage_key      TEXT NOT NULL,
  upload_id        TEXT,
  status           TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready')),
  decision         TEXT CHECK (decision IN ('approved', 'changes_requested')),
  decision_by      TEXT,
  decision_note    TEXT,
  decided_at       TIMESTAMPTZ,
  uploaded_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_name TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (task_id, version)
);
CREATE INDEX IF NOT EXISTS review_assets_task_idx ON review_assets (task_id, version);

CREATE TABLE IF NOT EXISTS review_links (
  id             TEXT PRIMARY KEY,
  task_id        TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  password_hash  TEXT,
  allow_download BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at     TIMESTAMPTZ,
  revoked_at     TIMESTAMPTZ,
  last_opened_at TIMESTAMPTZ,
  created_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS review_links_task_idx ON review_links (task_id);

CREATE TABLE IF NOT EXISTS review_comments (
  id          TEXT PRIMARY KEY,
  asset_id    TEXT NOT NULL REFERENCES review_assets(id) ON DELETE CASCADE,
  parent_id   TEXT REFERENCES review_comments(id) ON DELETE CASCADE,
  time_ms     INTEGER,
  body        TEXT NOT NULL,
  drawing     JSONB,
  internal    BOOLEAN NOT NULL DEFAULT FALSE,
  author_type TEXT NOT NULL CHECK (author_type IN ('team', 'guest')),
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  link_id     TEXT REFERENCES review_links(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS review_comments_asset_idx ON review_comments (asset_id, time_ms, created_at);

-- ---------------------------------------------------------------------
-- Review workspace (Frame.io-style). Projects hold nested folders, folders
-- hold review items, and an item is one video with its stack of versions
-- (review_assets). Linking an item to a task is optional.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS review_projects (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  client_id  TEXT REFERENCES clients(id) ON DELETE SET NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS review_projects_client_idx ON review_projects (client_id);

CREATE TABLE IF NOT EXISTS review_folders (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  parent_id  TEXT REFERENCES review_folders(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS review_folders_parent_idx ON review_folders (project_id, parent_id);

CREATE TABLE IF NOT EXISTS review_items (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  folder_id  TEXT REFERENCES review_folders(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  task_id    TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  label      TEXT NOT NULL DEFAULT 'none' CHECK (label IN ('none', 'needs_review', 'in_progress', 'approved')),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS review_items_folder_idx ON review_items (project_id, folder_id);
CREATE INDEX IF NOT EXISTS review_items_task_idx ON review_items (task_id);

-- Versions now belong to an item. task_id is kept (nullable) only so older
-- deployments keep working; new code leaves it empty.
ALTER TABLE review_assets ADD COLUMN IF NOT EXISTS item_id TEXT REFERENCES review_items(id) ON DELETE CASCADE;
ALTER TABLE review_assets ALTER COLUMN task_id DROP NOT NULL;
ALTER TABLE review_assets DROP CONSTRAINT IF EXISTS review_assets_task_id_fkey;
ALTER TABLE review_assets DROP CONSTRAINT IF EXISTS review_assets_task_id_version_key;
CREATE UNIQUE INDEX IF NOT EXISTS review_assets_item_version ON review_assets (item_id, version);

-- A share link points at one item, a folder (and everything inside it) or a
-- whole project.
ALTER TABLE review_links ADD COLUMN IF NOT EXISTS item_id TEXT REFERENCES review_items(id) ON DELETE CASCADE;
ALTER TABLE review_links ADD COLUMN IF NOT EXISTS folder_id TEXT REFERENCES review_folders(id) ON DELETE CASCADE;
ALTER TABLE review_links ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES review_projects(id) ON DELETE CASCADE;
ALTER TABLE review_links ALTER COLUMN task_id DROP NOT NULL;
ALTER TABLE review_links DROP CONSTRAINT IF EXISTS review_links_task_id_fkey;

-- Revisions included per video for this client (NULL = not tracked) and what
-- an extra round costs, shown to the client before they ask for one.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS free_revisions INTEGER;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS revision_fee TEXT NOT NULL DEFAULT '';

-- Where a notification opens when it isn't about a task (e.g. a review item).
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT;

-- People @mentioned in a review comment, as [{ "id": ..., "name": ... }].
ALTER TABLE review_comments ADD COLUMN IF NOT EXISTS mentions JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Smaller copies of each version (1080p / 720p / 540p) and a poster frame,
-- made by the transcode worker (worker.js). Each row is also the job: the
-- worker claims 'queued' rows. storage_mode keeps a worker on someone's
-- computer from picking up jobs whose files live in R2, and the other way round.
CREATE TABLE IF NOT EXISTS review_renditions (
  id           TEXT PRIMARY KEY,
  asset_id     TEXT NOT NULL REFERENCES review_assets(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('1080p', '720p', '540p', 'poster')),
  storage_mode TEXT NOT NULL DEFAULT 'r2',
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
  size         BIGINT,
  width        INTEGER,
  height       INTEGER,
  attempts     INTEGER NOT NULL DEFAULT 0,
  error        TEXT,
  locked_at    TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (asset_id, kind)
);
CREATE INDEX IF NOT EXISTS review_renditions_queue_idx ON review_renditions (status, storage_mode, created_at);

-- Rate limits shared by every server copy (Vercel runs many). Keys are
-- SHA-256 hashes, so no email or IP address is stored here.
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON rate_limits (window_start);

-- Lookups that grow with traffic.
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON notifications (recipient_id) WHERE read = FALSE;
CREATE INDEX IF NOT EXISTS tasks_status_idx ON tasks (status);
CREATE INDEX IF NOT EXISTS tasks_deadline_idx ON tasks (deadline);
CREATE INDEX IF NOT EXISTS task_activity_recent_idx ON task_activity (occurred_at DESC);
CREATE INDEX IF NOT EXISTS review_links_item_idx ON review_links (item_id);
CREATE INDEX IF NOT EXISTS review_links_folder_idx ON review_links (folder_id);
CREATE INDEX IF NOT EXISTS review_links_project_idx ON review_links (project_id);
CREATE INDEX IF NOT EXISTS review_items_updated_idx ON review_items (project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS review_comments_parent_idx ON review_comments (parent_id);

-- Where each version's file lives ('r2' or 'local'). A server only plays the
-- versions in its own storage; a version uploaded on someone's computer
-- (local disk) is shown on the live site with a clear note instead.
ALTER TABLE review_assets ADD COLUMN IF NOT EXISTS storage_mode TEXT;
UPDATE review_assets a SET storage_mode = 'local'
 WHERE storage_mode IS NULL
   AND EXISTS (SELECT 1 FROM review_renditions r WHERE r.asset_id = a.id AND r.storage_mode = 'local');
