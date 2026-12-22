// Keeps Velnox and Zoho Books in step: stores the connection (tokens
// encrypted), and syncs customers, recurring invoices and invoice status.
// The Zoho adapter can be swapped (tests use a fake): setAdapter().
const crypto = require('crypto');
const { query, asSystem } = require('../db/pool');
const { createZohoBooks } = require('../integrations/zohoBooks');

const PROVIDER = 'zoho_books';
let adapter = createZohoBooks();
const setAdapter = (a) => { adapter = a; };
const getAdapter = () => adapter;

// ---------- Token encryption (AES-256-GCM) ----------
// ZOHO_TOKEN_KEY: any long random string; a 256-bit key is derived from it.
const key = () => {
  const raw = process.env.ZOHO_TOKEN_KEY;
  if (!raw || raw.length < 32) throw Object.assign(new Error('ZOHO_TOKEN_KEY is missing or shorter than 32 characters.'), { code: 'NO_KEY' });
  return crypto.createHash('sha256').update(raw).digest();
};
const encrypt = (text) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
};
const decrypt = (blob) => {
  const [iv, tag, enc] = String(blob).split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
};

// ---------- Connection ----------

const getAccount = async () => (await query('SELECT * FROM integration_accounts WHERE provider = $1', [PROVIDER])).rows[0] || null;

const status = async () => {
  const a = await getAccount();
  return {
    configured: adapter.isConfigured(),
    connected: !!a,
    organizationId: a?.organization_id || null,
    organizationName: a?.organization_name || null,
    organizations: a?.organizations || [],
    connectedAt: a?.connected_at || null,
    lastSyncAt: a?.last_sync_at || null,
    lastError: a?.last_error || null
  };
};

// A one-time state for the OAuth redirect, tied to the owner.
const newState = async (userId) => {
  const state = crypto.randomBytes(32).toString('base64url');
  await asSystem(async () => {
    await query("DELETE FROM oauth_states WHERE created_at < NOW() - INTERVAL '10 minutes'");
    await query('INSERT INTO oauth_states (state, provider, user_id) VALUES ($1, $2, $3)', [state, PROVIDER, userId]);
  });
  return state;
};

// Uses up a state. Returns the owner ({ id, workspaceId }), or null if unknown,
// used or expired. Zoho's redirect carries no sign-in, so this runs as the system.
const takeState = (state) => asSystem(async () => {
  if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{40,64}$/.test(state)) return null;
  const { rows } = await query(
    `DELETE FROM oauth_states WHERE state = $1 AND provider = $2 AND created_at > NOW() - INTERVAL '10 minutes' RETURNING user_id`,
    [state, PROVIDER]
  );
  if (!rows[0]) return null;
  const owner = (await query("SELECT id, workspace_id FROM users WHERE id = $1 AND role = 'owner' AND is_active", [rows[0].user_id])).rows[0];
  return owner ? { id: owner.id, workspaceId: owner.workspace_id } : null;
});

// Finishes connecting with the code Zoho sent back.
const connect = async (code, userId) => {
  const t = await adapter.exchangeCode(code);
  const orgs = await adapter.organizations(t.accessToken);
  const org = orgs.length === 1 ? orgs[0] : null; // more than one: the owner picks
  await query(
    `INSERT INTO integration_accounts (provider, organization_id, organization_name, organizations, refresh_token_enc,
                                       access_token_enc, access_expires_at, connected_by, connected_at, last_error)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, NOW() + make_interval(secs => $7), $8, NOW(), NULL)
     ON CONFLICT (workspace_id, provider) DO UPDATE SET organization_id = $2, organization_name = $3, organizations = $4::jsonb,
       refresh_token_enc = $5, access_token_enc = $6, access_expires_at = NOW() + make_interval(secs => $7),
       connected_by = $8, connected_at = NOW(), last_error = NULL`,
    [PROVIDER, org?.id || null, org?.name || null, JSON.stringify(orgs), encrypt(t.refreshToken), encrypt(t.accessToken),
      Math.max(60, t.expiresIn - 60), userId]
  );
  return { organizations: orgs, chosen: org };
};

const chooseOrganization = async (organizationId) => {
  const a = await getAccount();
  if (!a) return null;
  const org = (a.organizations || []).find((o) => o.id === String(organizationId));
  if (!org) return null;
  await query('UPDATE integration_accounts SET organization_id = $2, organization_name = $3 WHERE provider = $1', [PROVIDER, org.id, org.name]);
  return org;
};

const disconnect = async () => {
  const a = await getAccount();
  if (!a) return false;
  try { await adapter.revoke(decrypt(a.refresh_token_enc)); } catch { /* still remove it here */ }
  await query('DELETE FROM integration_accounts WHERE provider = $1', [PROVIDER]);
  return true;
};

// A usable access token (refreshed when it's about to expire) and the org.
const session = async () => {
  const a = await getAccount();
  if (!a) throw Object.assign(new Error('Connect Zoho Books first.'), { status: 409 });
  if (!a.organization_id) throw Object.assign(new Error('Pick which Zoho Books organisation to use first.'), { status: 409 });
  let token = a.access_token_enc ? decrypt(a.access_token_enc) : null;
  if (!token || !a.access_expires_at || new Date(a.access_expires_at) < new Date(Date.now() + 60000)) {
    const r = await adapter.refresh(decrypt(a.refresh_token_enc));
    token = r.accessToken;
    await query(
      `UPDATE integration_accounts SET access_token_enc = $2, access_expires_at = NOW() + make_interval(secs => $3) WHERE provider = $1`,
      [PROVIDER, encrypt(token), Math.max(60, r.expiresIn - 60)]
    );
  }
  return { token, org: a.organization_id };
};

const noteResult = async (error) => {
  await query('UPDATE integration_accounts SET last_sync_at = NOW(), last_error = $2 WHERE provider = $1', [PROVIDER, error ? String(error).slice(0, 300) : null]);
};

// ---------- Links ----------

const linkOf = async (kind, localId) =>
  (await query('SELECT external_id FROM external_links WHERE provider = $1 AND kind = $2 AND local_id = $3', [PROVIDER, kind, localId])).rows[0]?.external_id || null;
const setLink = (kind, localId, externalId) => query(
  `INSERT INTO external_links (provider, kind, local_id, external_id) VALUES ($1, $2, $3, $4)
   ON CONFLICT (workspace_id, provider, kind, local_id) DO UPDATE SET external_id = $4, synced_at = NOW()`, [PROVIDER, kind, localId, externalId]
);

const loadClient = async (id) => {
  const r = (await query('SELECT * FROM clients WHERE id = $1', [id])).rows[0];
  return r && { id: r.id, name: r.name, website: r.website, contactName: r.contact_name, contactEmail: r.contact_email, contactPhone: r.contact_phone, status: r.status };
};

// Makes sure a client has a Zoho customer (creating or updating it). -> customer id
const syncClient = async (s, client) => {
  const existing = await linkOf('client', client.id);
  const id = await adapter.upsertCustomer(s.token, s.org, client, existing);
  await setLink('client', client.id, id);
  return id;
};

const syncAllClients = async () => {
  const s = await session();
  const { rows } = await query("SELECT id FROM clients WHERE status <> 'archived' ORDER BY name");
  let done = 0;
  const failed = [];
  for (const r of rows) {
    const c = await loadClient(r.id);
    try { await syncClient(s, c); done += 1; } catch (err) { failed.push({ client: c.name, message: err.message }); }
  }
  await noteResult(failed.length ? `${failed.length} client(s) didn't sync: ${failed[0].message}` : null);
  return { done, failed };
};

const pushSubscription = async (subscriptionId) => {
  const r = (await query(
    `SELECT s.*, to_char(s.start_date, 'YYYY-MM-DD') AS start_text, to_char(s.next_billing_date, 'YYYY-MM-DD') AS next_text
       FROM client_subscriptions s WHERE s.id = $1`, [subscriptionId]
  )).rows[0];
  if (!r) throw Object.assign(new Error('Subscription not found.'), { status: 404 });
  if (r.status !== 'active') throw Object.assign(new Error('Only active subscriptions can be sent to Zoho Books.'), { status: 400 });
  if (await linkOf('subscription', r.id)) throw Object.assign(new Error('This subscription is already in Zoho Books.'), { status: 409 });
  const s = await session();
  const client = await loadClient(r.client_id);
  const customerId = (await linkOf('client', client.id)) || await syncClient(s, client);
  const subscription = {
    id: r.id, planName: r.plan_name, amount: Number(r.amount), billingCycle: r.billing_cycle,
    startDate: r.start_text, nextBillingDate: r.next_text
  };
  const id = await adapter.createRecurringInvoice(s.token, s.org, { customerId, subscription });
  await setLink('subscription', r.id, id);
  await noteResult(null);
  return { recurringInvoiceId: id, customerId };
};

// Reads every linked client's invoices from Zoho Books.
const pullInvoices = async () => {
  const s = await session();
  const { rows } = await query("SELECT local_id, external_id FROM external_links WHERE provider = $1 AND kind = 'client'", [PROVIDER]);
  let count = 0;
  const failed = [];
  for (const link of rows) {
    try {
      const list = await adapter.invoices(s.token, s.org, link.external_id);
      for (const i of list) {
        await query(
          `INSERT INTO external_invoices (provider, external_id, client_id, invoice_number, invoice_date, due_date, total, balance, status, currency, synced_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
           ON CONFLICT (workspace_id, provider, external_id) DO UPDATE SET client_id = $3, invoice_number = $4, invoice_date = $5,
             due_date = $6, total = $7, balance = $8, status = $9, currency = $10, synced_at = NOW()`,
          [PROVIDER, i.id, link.local_id, i.number, i.date, i.dueDate, i.total, i.balance, i.status, i.currency]
        );
        count += 1;
      }
    } catch (err) {
      failed.push(err.message);
    }
  }
  await noteResult(failed.length ? failed[0] : null);
  return { invoices: count, clients: rows.length, failed: failed.length };
};

const invoicesFor = async (clientId) => {
  const { rows } = await query(
    `SELECT external_id, invoice_number, to_char(invoice_date, 'YYYY-MM-DD') AS date, to_char(due_date, 'YYYY-MM-DD') AS due,
            total, balance, status, currency, synced_at
       FROM external_invoices WHERE provider = $1 AND client_id = $2 ORDER BY invoice_date DESC NULLS LAST LIMIT 50`,
    [PROVIDER, clientId]
  );
  return rows.map((r) => ({
    id: r.external_id, number: r.invoice_number, date: r.date, dueDate: r.due, total: Number(r.total),
    balance: Number(r.balance), status: r.status, currency: r.currency, syncedAt: r.synced_at
  }));
};

const linksFor = async (clientId) => {
  const customer = await linkOf('client', clientId);
  const { rows } = await query(
    `SELECT l.local_id FROM external_links l JOIN client_subscriptions s ON s.id = l.local_id
      WHERE l.provider = $1 AND l.kind = 'subscription' AND s.client_id = $2`, [PROVIDER, clientId]
  );
  return { customerId: customer, subscriptions: rows.map((r) => r.local_id) };
};

module.exports = {
  PROVIDER, setAdapter, getAdapter, encrypt, decrypt, status, newState, takeState, connect, chooseOrganization,
  disconnect, syncAllClients, pushSubscription, pullInvoices, invoicesFor, linksFor
};
