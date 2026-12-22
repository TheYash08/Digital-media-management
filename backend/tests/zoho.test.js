const { app, request, as } = require('./helpers');
const { pool } = require('../src/db/pool');
const zoho = require('../src/services/zohoSync');
const { createZohoBooks } = require('../src/integrations/zohoBooks');

// Test-only values. Never real keys.
const ENV = {
  ZOHO_CLIENT_ID: 'test-client-id', ZOHO_CLIENT_SECRET: 'test-client-secret',
  ZOHO_REDIRECT_URI: 'http://localhost/api/integrations/zoho/callback', ZOHO_DC: 'in',
  ZOHO_TOKEN_KEY: 'test-token-key-only-for-jest-0123456789abcdef'
};
const saved = {};

// A fake Zoho Books: remembers what Velnox sent.
const fake = () => {
  const calls = [];
  let n = 0;
  return {
    calls,
    isConfigured: () => true,
    authorizeUrl: (state) => `https://accounts.zoho.in/oauth/v2/auth?state=${state}`,
    exchangeCode: async (code) => {
      calls.push(['exchange', code]);
      if (code === 'bad') throw Object.assign(new Error('Zoho Books said: invalid code'), { fromZoho: true, status: 400 });
      return { accessToken: 'ACCESS-SECRET-1', refreshToken: 'REFRESH-SECRET-1', expiresIn: 3600 };
    },
    refresh: async () => { calls.push(['refresh']); return { accessToken: 'ACCESS-SECRET-2', expiresIn: 3600 }; },
    revoke: async () => { calls.push(['revoke']); },
    organizations: async () => [{ id: '6001', name: 'Express-ion Studio' }],
    upsertCustomer: async (token, org, client, externalId) => {
      calls.push(['customer', client.name, externalId, token, org]);
      return externalId || `cust-${++n}`;
    },
    createRecurringInvoice: async (token, org, { customerId, subscription }) => {
      calls.push(['recurring', customerId, subscription.planName, subscription.amount, subscription.billingCycle]);
      return `rec-${++n}`;
    },
    invoices: async (token, org, customerId) => [
      { id: `inv-${customerId}-1`, number: 'INV-0001', date: '2026-12-01', dueDate: '2026-12-15', total: 45000, balance: 0, status: 'paid', currency: 'INR' },
      { id: `inv-${customerId}-2`, number: 'INV-0002', date: '2026-12-20', dueDate: '2027-01-04', total: 45000, balance: 45000, status: 'sent', currency: 'INR' }
    ]
  };
};

let adapter;
let client;
const realAdapter = zoho.getAdapter();
beforeAll(async () => {
  Object.keys(ENV).forEach((k) => { saved[k] = process.env[k]; process.env[k] = ENV[k]; });
  adapter = fake();
  zoho.setAdapter(adapter);
  await pool.query('DELETE FROM integration_accounts');
  await pool.query('DELETE FROM oauth_states');
});
afterAll(() => {
  zoho.setAdapter(realAdapter);
  Object.keys(ENV).forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
});

const stateFrom = (url) => new URL(url).searchParams.get('state');

describe('connecting Zoho Books', () => {
  test('owner only', async () => {
    expect((await request(app).get('/api/integrations/zoho')).status).toBe(401);
    expect((await (await as('manager')).get('/api/integrations/zoho')).status).toBe(403);
    expect((await (await as('employee')).post('/api/integrations/zoho/connect')).status).toBe(403);
  });

  test('the callback needs a fresh one-time state from the owner', async () => {
    const r1 = await request(app).get('/api/integrations/zoho/callback').query({ code: 'x', state: 'made-up' });
    expect(r1.status).toBe(302);
    expect(r1.headers.location).toBe('/settings/integrations?zoho=expired');

    const owner = await as('owner');
    const state = stateFrom((await owner.post('/api/integrations/zoho/connect')).body.url);
    // An old state no longer works.
    await pool.query("UPDATE oauth_states SET created_at = NOW() - INTERVAL '11 minutes' WHERE state = $1", [state]);
    expect((await request(app).get('/api/integrations/zoho/callback').query({ code: 'x', state })).headers.location).toMatch(/expired/);

    // Zoho refusing the code: back to settings with an error, nothing saved.
    const s2 = stateFrom((await owner.post('/api/integrations/zoho/connect')).body.url);
    expect((await request(app).get('/api/integrations/zoho/callback').query({ code: 'bad', state: s2 })).headers.location).toMatch(/failed/);
    expect((await owner.get('/api/integrations/zoho')).body.zoho.connected).toBe(false);

    // The owner cancelling at Zoho.
    const s3 = stateFrom((await owner.post('/api/integrations/zoho/connect')).body.url);
    expect((await request(app).get('/api/integrations/zoho/callback').query({ error: 'access_denied', state: s3 })).headers.location).toMatch(/cancelled/);
  });

  test('connects, keeps tokens encrypted, and a state works only once', async () => {
    const owner = await as('owner');
    const state = stateFrom((await owner.post('/api/integrations/zoho/connect')).body.url);
    const cb = await request(app).get('/api/integrations/zoho/callback').query({ code: 'good-code', state });
    expect(cb.headers.location).toBe('/settings/integrations?zoho=connected');
    expect((await request(app).get('/api/integrations/zoho/callback').query({ code: 'good-code', state })).headers.location).toMatch(/expired/);

    const st = (await owner.get('/api/integrations/zoho')).body.zoho;
    expect(st).toMatchObject({ connected: true, organizationId: '6001', organizationName: 'Express-ion Studio' });
    expect(JSON.stringify(st)).not.toMatch(/SECRET/);

    const row = (await pool.query('SELECT refresh_token_enc, access_token_enc FROM integration_accounts')).rows[0];
    expect(row.refresh_token_enc).not.toMatch(/SECRET/);
    expect(zoho.decrypt(row.refresh_token_enc)).toBe('REFRESH-SECRET-1');
  });
});

describe('syncing', () => {
  beforeAll(async () => {
    const owner = await as('owner');
    client = (await owner.post('/api/clients').send({ name: `QA Zoho ${Date.now()}`, contactEmail: 'billing@example.test' })).body.client;
  });
  afterAll(async () => {
    await pool.query('DELETE FROM clients WHERE id = $1', [client.id]);
    await pool.query("DELETE FROM external_links WHERE provider = 'zoho_books'");
  });

  test('clients become Zoho customers once; syncing again updates them', async () => {
    const owner = await as('owner');
    const first = await owner.post('/api/integrations/zoho/sync-clients');
    expect(first.status).toBe(200);
    const mine = adapter.calls.filter((c) => c[0] === 'customer' && c[1] === client.name);
    expect(mine).toHaveLength(1);
    expect(mine[0][2]).toBeNull();          // created
    expect(mine[0][4]).toBe('6001');        // in the chosen organisation
    await owner.post('/api/integrations/zoho/sync-clients');
    const again = adapter.calls.filter((c) => c[0] === 'customer' && c[1] === client.name);
    // The second sync updates the customer made the first time.
    const link = (await pool.query("SELECT external_id FROM external_links WHERE kind = 'client' AND local_id = $1", [client.id])).rows[0];
    expect(again[1][2]).toBe(link.external_id);
    expect(link.external_id).toMatch(/^cust-/);
  });

  test('a subscription goes over as a recurring invoice, once', async () => {
    const owner = await as('owner');
    const sub = (await owner.post(`/api/billing/clients/${client.id}/subscriptions`)
      .send({ planName: '12 reels a month', amount: 45000, billingCycle: 'monthly', startDate: '2026-12-01' })).body.subscription;
    expect((await (await as('manager')).post(`/api/integrations/zoho/subscriptions/${sub.id}/push`)).status).toBe(403);
    const push = await owner.post(`/api/integrations/zoho/subscriptions/${sub.id}/push`);
    expect(push.status).toBe(200);
    expect(adapter.calls.find((c) => c[0] === 'recurring')).toEqual(['recurring', expect.stringMatching(/^cust-/), '12 reels a month', 45000, 'monthly']);
    expect((await owner.post(`/api/integrations/zoho/subscriptions/${sub.id}/push`)).status).toBe(409);
    expect((await owner.post('/api/integrations/zoho/subscriptions/nope/push')).status).toBe(404);

    const billing = (await owner.get(`/api/billing/clients/${client.id}`)).body.zoho;
    expect(billing.connected).toBe(true);
    expect(billing.pushedSubscriptions).toContain(sub.id);
  });

  test('invoice status comes back into client billing', async () => {
    const owner = await as('owner');
    const pull = await owner.post('/api/integrations/zoho/pull');
    expect(pull.status).toBe(200);
    expect(pull.body.invoices).toBeGreaterThanOrEqual(2);
    const inv = (await owner.get(`/api/billing/clients/${client.id}`)).body.zoho.invoices;
    expect(inv.map((i) => [i.number, i.status, i.balance])).toEqual([['INV-0002', 'sent', 45000], ['INV-0001', 'paid', 0]]);
    // Pulling again updates rather than duplicating.
    await owner.post('/api/integrations/zoho/pull');
    expect((await owner.get(`/api/billing/clients/${client.id}`)).body.zoho.invoices).toHaveLength(2);
  });

  test('an expired access token is refreshed before use', async () => {
    await pool.query("UPDATE integration_accounts SET access_expires_at = NOW() - INTERVAL '1 minute'");
    const before = adapter.calls.filter((c) => c[0] === 'refresh').length;
    await (await as('owner')).post('/api/integrations/zoho/pull');
    expect(adapter.calls.filter((c) => c[0] === 'refresh').length).toBe(before + 1);
    expect(adapter.calls.filter((c) => c[0] === 'customer').at(-1)).toBeDefined();
  });

  test('disconnecting removes the tokens', async () => {
    const owner = await as('owner');
    expect((await owner.delete('/api/integrations/zoho')).status).toBe(200);
    expect(adapter.calls.some((c) => c[0] === 'revoke')).toBe(true);
    expect((await pool.query('SELECT COUNT(*)::int AS n FROM integration_accounts')).rows[0].n).toBe(0);
    expect((await owner.post('/api/integrations/zoho/pull')).status).toBe(409);
    expect((await owner.delete('/api/integrations/zoho')).status).toBe(404);
  });
});

describe('the Zoho Books adapter (mocked HTTP)', () => {
  const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });

  test('builds the consent URL with offline access and the scopes', () => {
    const z = createZohoBooks({ fetchImpl: () => { throw new Error('no network'); } });
    const url = new URL(z.authorizeUrl('st8'));
    expect(url.origin).toBe('https://accounts.zoho.in');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('state')).toBe('st8');
    expect(url.searchParams.get('scope')).toMatch(/ZohoBooks\.recurringinvoices\.CREATE/);
  });

  test('sends tokens in the header and the organisation in the query; turns Zoho errors into messages', async () => {
    const seen = [];
    const z = createZohoBooks({
      fetchImpl: (url, opts) => {
        seen.push({ url, opts });
        if (url.includes('/contacts')) return reply(201, { code: 0, contact: { contact_id: 998 } });
        if (url.includes('/recurringinvoices')) return reply(200, { code: 4, message: 'Customer is inactive' });
        return reply(401, { code: 57, message: 'You are not authorized' });
      }
    });
    const id = await z.upsertCustomer('tok', '6001', { name: 'Brew & Co', contactEmail: 'a@b.test' });
    expect(id).toBe('998');
    expect(seen[0].opts.headers.Authorization).toBe('Zoho-oauthtoken tok');
    expect(seen[0].url).toMatch(/books\/v3\/contacts\?organization_id=6001$/);
    expect(JSON.parse(seen[0].opts.body)).toMatchObject({ contact_name: 'Brew & Co', contact_type: 'customer' });

    await expect(z.createRecurringInvoice('tok', '6001', { customerId: '998', subscription: { id: 's', planName: 'Plan', amount: 1, billingCycle: 'monthly', startDate: '2026-12-01' } }))
      .rejects.toMatchObject({ message: 'Zoho Books said: Customer is inactive', fromZoho: true });
    await expect(z.invoices('tok', '6001', '998')).rejects.toMatchObject({ fromZoho: true, status: 401 });
    await expect(z.createRecurringInvoice('tok', '6001', { customerId: '998', subscription: { billingCycle: 'one_time' } }))
      .rejects.toMatchObject({ fromZoho: true });
  });
});
