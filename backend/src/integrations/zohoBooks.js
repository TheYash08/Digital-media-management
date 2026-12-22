// Zoho Books adapter: the only file that knows Zoho's URLs and data shapes.
// Everything else talks to the small interface below, so tests can swap in a
// fake and Zoho can be replaced without touching the rest of the app.
//
// Settings come from environment variables the owner sets (never stored in
// code or the database):
//   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET   from the Zoho API console app
//   ZOHO_REDIRECT_URI                    e.g. https://<your site>/api/integrations/zoho/callback
//   ZOHO_DC                              Zoho data centre: in (India), com, eu, com.au, jp ... default in
//
// Zoho docs: https://www.zoho.com/books/api/v3/
const SCOPES = [
  'ZohoBooks.settings.READ',
  'ZohoBooks.contacts.CREATE', 'ZohoBooks.contacts.UPDATE', 'ZohoBooks.contacts.READ',
  'ZohoBooks.recurringinvoices.CREATE', 'ZohoBooks.recurringinvoices.READ',
  'ZohoBooks.invoices.READ'
].join(',');

const FREQUENCY = { monthly: 1, quarterly: 3, yearly: 12 };

const config = () => {
  const dc = (process.env.ZOHO_DC || 'in').replace(/[^a-z.]/g, '') || 'in';
  return {
    clientId: process.env.ZOHO_CLIENT_ID || '',
    clientSecret: process.env.ZOHO_CLIENT_SECRET || '',
    redirectUri: process.env.ZOHO_REDIRECT_URI || '',
    accountsUrl: `https://accounts.zoho.${dc}`,
    apiUrl: `https://www.zohoapis.${dc}/books/v3`,
    dc
  };
};

// Zoho sometimes answers 200 with { code: <non-zero>, message }. Turn any
// failure into an Error with a message safe to show (no tokens in it).
const zohoError = (status, body) => {
  const err = new Error(body?.message ? `Zoho Books said: ${body.message}` : `Zoho Books didn't answer as expected (${status}).`);
  err.status = status;
  err.zohoCode = body?.code;
  err.fromZoho = true;
  return err;
};

const createZohoBooks = ({ fetchImpl = globalThis.fetch } = {}) => {
  const call = async (method, url, { token, form, json } = {}) => {
    const headers = {};
    if (token) headers.Authorization = `Zoho-oauthtoken ${token}`;
    let body;
    if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    const res = await fetchImpl(url, { method, headers, body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || (typeof data.code === 'number' && data.code !== 0) || data.error) throw zohoError(res.status, data.error ? { message: data.error } : data);
    return data;
  };
  const api = (path, org) => `${config().apiUrl}${path}${path.includes('?') ? '&' : '?'}organization_id=${encodeURIComponent(org)}`;

  return {
    isConfigured() {
      const c = config();
      return !!(c.clientId && c.clientSecret && c.redirectUri && process.env.ZOHO_TOKEN_KEY);
    },

    authorizeUrl(state) {
      const c = config();
      const q = new URLSearchParams({
        response_type: 'code', client_id: c.clientId, scope: SCOPES, redirect_uri: c.redirectUri,
        access_type: 'offline', prompt: 'consent', state
      });
      return `${c.accountsUrl}/oauth/v2/auth?${q}`;
    },

    // -> { accessToken, refreshToken, expiresIn }
    async exchangeCode(code) {
      const c = config();
      const d = await call('POST', `${c.accountsUrl}/oauth/v2/token`, {
        form: { grant_type: 'authorization_code', code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: c.redirectUri }
      });
      if (!d.refresh_token) throw zohoError(400, { message: 'no refresh token was given. Disconnect Velnox in Zoho and connect again.' });
      return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresIn: Number(d.expires_in) || 3600 };
    },

    // -> { accessToken, expiresIn }
    async refresh(refreshToken) {
      const c = config();
      const d = await call('POST', `${c.accountsUrl}/oauth/v2/token`, {
        form: { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: c.clientId, client_secret: c.clientSecret }
      });
      return { accessToken: d.access_token, expiresIn: Number(d.expires_in) || 3600 };
    },

    async revoke(refreshToken) {
      const c = config();
      await call('POST', `${c.accountsUrl}/oauth/v2/token/revoke`, { form: { token: refreshToken } }).catch(() => {});
    },

    // -> [{ id, name }]
    async organizations(token) {
      const d = await call('GET', `${config().apiUrl}/organizations`, { token });
      return (d.organizations || []).map((o) => ({ id: String(o.organization_id), name: o.name }));
    },

    // Creates the customer, or updates it when externalId is given. -> external id
    async upsertCustomer(token, org, client, externalId = null) {
      const json = {
        contact_name: client.name,
        company_name: client.name,
        contact_type: 'customer',
        website: client.website || undefined,
        ...(client.contactEmail || client.contactName ? {
          contact_persons: [{
            first_name: client.contactName || client.name, email: client.contactEmail || undefined,
            phone: client.contactPhone || undefined, is_primary_contact: true
          }]
        } : {})
      };
      const d = externalId
        ? await call('PUT', api(`/contacts/${encodeURIComponent(externalId)}`, org), { token, json })
        : await call('POST', api('/contacts', org), { token, json });
      return String(d.contact.contact_id);
    },

    // A subscription as a recurring invoice. -> external id
    async createRecurringInvoice(token, org, { customerId, subscription }) {
      const every = FREQUENCY[subscription.billingCycle];
      if (!every) throw zohoError(400, { message: 'one-time plans are invoiced once in Zoho Books, not as recurring invoices.' });
      const d = await call('POST', api('/recurringinvoices', org), {
        token,
        json: {
          recurrence_name: `${subscription.planName} (Velnox ${subscription.id})`.slice(0, 100),
          customer_id: customerId,
          start_date: subscription.nextBillingDate || subscription.startDate,
          recurrence_frequency: 'months',
          repeat_every: every,
          line_items: [{ name: subscription.planName, rate: subscription.amount, quantity: 1 }]
        }
      });
      return String(d.recurring_invoice.recurrence_id || d.recurring_invoice.recurring_invoice_id);
    },

    // -> [{ id, number, date, dueDate, total, balance, status, currency }]
    async invoices(token, org, customerId) {
      const d = await call('GET', api(`/invoices?customer_id=${encodeURIComponent(customerId)}&per_page=200`, org), { token });
      return (d.invoices || []).map((i) => ({
        id: String(i.invoice_id), number: i.invoice_number || '', date: i.date || null, dueDate: i.due_date || null,
        total: Number(i.total) || 0, balance: Number(i.balance) || 0, status: i.status || '', currency: i.currency_code || ''
      }));
    }
  };
};

module.exports = { createZohoBooks, SCOPES };
