// Workspaces: each agency, freelancer or solo editor who signs up gets their
// own, and nobody can see or change anything in another one.
//
// - workspaces: one row per account. Everything that existed before this
//   migration stays together in 'ws_main' (the shared demo studio).
//   storage_gb: its storage limit (NULL: the usual one, see services/quota.js).
// - workspace_id on every table that holds an account's data. New rows get it
//   from the setting app.workspace_id, which the API sets for each request
//   (src/db/pool.js), so an INSERT can't forget it.
// - Row-level security does the separating, inside Postgres. The API runs its
//   queries as the role velnox_app, which sees only rows whose workspace_id
//   matches app.workspace_id. With no workspace set it sees nothing.
//   Migrations, the transcode worker and sign-in use the connection's own role.
//
// A new table for account data needs a workspace_id, a policy and a grant too;
// tests/workspaces.test.js fails if one is missing.
const TABLES = [
  'users', 'invites', 'clients', 'tasks', 'task_comments', 'task_attachments', 'task_activity', 'task_time_entries',
  'notifications', 'files', 'file_folders',
  'review_projects', 'review_folders', 'review_items', 'review_assets', 'review_renditions', 'review_links',
  'review_comments', 'review_attachments', 'review_reactions', 'review_reads', 'review_captions',
  'attendance', 'leave_requests', 'leave_allowances', 'holidays', 'month_locks', 'agency_settings',
  'salaries', 'payroll', 'payroll_adjustments',
  'client_subscriptions', 'client_payments', 'client_costs', 'recurring_expenses', 'agency_expenses',
  'integration_accounts', 'external_links', 'external_invoices'
];
const CURRENT = "NULLIF(current_setting('app.workspace_id', true), '')";

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE workspaces (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      account_type TEXT CHECK (account_type IN ('freelancer', 'agency')),
      storage_gb   INTEGER CHECK (storage_gb > 0),
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO workspaces (id, name, account_type) VALUES ('ws_main', 'Demo studio', 'agency');

    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velnox_app') THEN
        CREATE ROLE velnox_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
      END IF;
      EXECUTE format('GRANT velnox_app TO %I', current_user);
    END $$;
    GRANT USAGE ON SCHEMA public TO velnox_app;

    ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
    CREATE POLICY workspace_only ON workspaces TO velnox_app USING (id = ${CURRENT}) WITH CHECK (id = ${CURRENT});
    GRANT SELECT ON workspaces TO velnox_app;
  `);

  for (const t of TABLES) {
    pgm.sql(`
      ALTER TABLE ${t} ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'ws_main' REFERENCES workspaces(id) ON DELETE CASCADE;
      ALTER TABLE ${t} ALTER COLUMN workspace_id SET DEFAULT ${CURRENT};
      CREATE INDEX ${t}_workspace_idx ON ${t} (workspace_id);
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY workspace_only ON ${t} TO velnox_app USING (workspace_id = ${CURRENT}) WITH CHECK (workspace_id = ${CURRENT});
      GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO velnox_app;
    `);
  }

  // What used to be unique for the one agency is now unique per workspace.
  pgm.sql(`
    DROP INDEX clients_name_unique;
    CREATE UNIQUE INDEX clients_name_unique ON clients (workspace_id, LOWER(name));
    DROP INDEX invites_open_email_idx;
    CREATE UNIQUE INDEX invites_open_email_idx ON invites (workspace_id, LOWER(email))
      WHERE accepted_at IS NULL AND revoked_at IS NULL;
    ALTER TABLE holidays DROP CONSTRAINT holidays_day_key, ADD UNIQUE (workspace_id, day);
    ALTER TABLE month_locks DROP CONSTRAINT month_locks_pkey, ADD PRIMARY KEY (workspace_id, month);
    ALTER TABLE agency_settings DROP CONSTRAINT agency_settings_pkey, ADD PRIMARY KEY (workspace_id, key);
    ALTER TABLE leave_allowances DROP CONSTRAINT leave_allowances_pkey, ADD PRIMARY KEY (workspace_id, leave_type);
    ALTER TABLE integration_accounts DROP CONSTRAINT integration_accounts_pkey, ADD PRIMARY KEY (workspace_id, provider);
    ALTER TABLE external_links DROP CONSTRAINT external_links_pkey, ADD PRIMARY KEY (workspace_id, provider, kind, local_id);
    ALTER TABLE external_invoices DROP CONSTRAINT external_invoices_pkey, ADD PRIMARY KEY (workspace_id, provider, external_id);

    -- One active account per email everywhere (sign-in is by email). Removed
    -- accounts don't count: that person can sign up or join elsewhere, as a
    -- new account that has nothing to do with the old one.
    DROP INDEX users_email_lower_idx;
    CREATE UNIQUE INDEX users_email_active_idx ON users (LOWER(email)) WHERE is_active;
    CREATE INDEX users_email_lower_idx ON users (LOWER(email));
  `);
};

exports.down = () => {
  throw new Error('Workspaces cannot be undone: separate accounts would be mixed together again.');
};
exports.TABLES = TABLES;
