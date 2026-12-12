-- Obsidian Media database schema (PostgreSQL / Neon).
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
