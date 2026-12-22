// Zoho Books connection: Velnox doesn't make GST invoices itself. The owner
// connects their Zoho Books; Velnox creates a Zoho customer for each client,
// pushes subscriptions as recurring invoices, and reads invoice and payment
// status back.
//
// - integration_accounts: the connected account. Tokens are encrypted
//   (AES-256-GCM with ZOHO_TOKEN_KEY) and never leave the server.
// - oauth_states: one-time values that tie Zoho's redirect back to the owner
//   who started connecting. They expire after 10 minutes.
// - external_links: which Zoho record a Velnox client or subscription is.
// - external_invoices: invoices read from Zoho Books, shown on client pages.
exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS integration_accounts (
      provider          TEXT PRIMARY KEY CHECK (provider IN ('zoho_books')),
      organization_id   TEXT,
      organization_name TEXT,
      organizations     JSONB NOT NULL DEFAULT '[]'::jsonb,
      refresh_token_enc TEXT NOT NULL,
      access_token_enc  TEXT,
      access_expires_at TIMESTAMPTZ,
      connected_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
      connected_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_sync_at      TIMESTAMPTZ,
      last_error        TEXT
    );

    CREATE TABLE IF NOT EXISTS oauth_states (
      state      TEXT PRIMARY KEY,
      provider   TEXT NOT NULL,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS external_links (
      provider    TEXT NOT NULL,
      kind        TEXT NOT NULL CHECK (kind IN ('client', 'subscription')),
      local_id    TEXT NOT NULL,
      external_id TEXT NOT NULL,
      synced_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (provider, kind, local_id)
    );

    CREATE TABLE IF NOT EXISTS external_invoices (
      provider       TEXT NOT NULL,
      external_id    TEXT NOT NULL,
      client_id      TEXT REFERENCES clients(id) ON DELETE CASCADE,
      invoice_number TEXT NOT NULL DEFAULT '',
      invoice_date   DATE,
      due_date       DATE,
      total          NUMERIC(14,2) NOT NULL DEFAULT 0,
      balance        NUMERIC(14,2) NOT NULL DEFAULT 0,
      status         TEXT NOT NULL DEFAULT '',
      currency       TEXT NOT NULL DEFAULT '',
      synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (provider, external_id)
    );
    CREATE INDEX IF NOT EXISTS external_invoices_client_idx ON external_invoices (client_id, invoice_date DESC);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS external_invoices;
    DROP TABLE IF EXISTS external_links;
    DROP TABLE IF EXISTS oauth_states;
    DROP TABLE IF EXISTS integration_accounts;
  `);
};
