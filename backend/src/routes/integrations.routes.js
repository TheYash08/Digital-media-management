// Integrations (owner only), for now Zoho Books.
//
// Connecting: the owner presses Connect, Velnox sends them to Zoho, Zoho sends
// them back to /api/integrations/zoho/callback with a code. That callback is
// opened by the browser without Velnox's sign-in, so it is tied to the owner
// by a one-time state made when they pressed Connect.
const router = require('../utils/asyncRouter')();
const { authenticateToken, requireRole } = require('../middleware/auth');
const { inWorkspace } = require('../db/pool');
const zoho = require('../services/zohoSync');

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const backTo = (res, outcome) => res.redirect(302, `/settings/integrations?zoho=${encodeURIComponent(outcome)}`);
// Our own checks keep their status; anything Zoho refused is a 502 (Zoho's
// own 401 must not look like the owner's sign-in failing).
const errorStatus = (err) => (err.fromZoho ? 502 : err.status || 500);

// GET /api/integrations/zoho/callback?code=&state=   (no sign-in header: see above)
router.get('/zoho/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const owner = await zoho.takeState(state);
  if (!owner) return backTo(res, 'expired');
  if (error || typeof code !== 'string' || !code) return backTo(res, 'cancelled');
  try {
    const result = await inWorkspace(owner.workspaceId, () => zoho.connect(code, owner.id));
    return backTo(res, result.chosen ? 'connected' : 'choose');
  } catch (err) {
    console.warn('Zoho Books connect failed:', err.status || '', err.zohoCode || '');
    return backTo(res, 'failed');
  }
});

router.use(authenticateToken, requireRole(['owner']));

router.get('/zoho', async (req, res) => res.json({ success: true, zoho: await zoho.status() }));

// POST /api/integrations/zoho/connect -> { url } to open
router.post('/zoho/connect', async (req, res) => {
  if (!zoho.getAdapter().isConfigured()) {
    return fail(res, 400, 'Zoho Books isn\'t set up on this server yet. Add the Zoho keys to the server settings first.');
  }
  const state = await zoho.newState(req.user.id);
  return res.json({ success: true, url: zoho.getAdapter().authorizeUrl(state) });
});

// PUT /api/integrations/zoho/organization  { organizationId }
router.put('/zoho/organization', async (req, res) => {
  const org = await zoho.chooseOrganization(req.body?.organizationId);
  if (!org) return fail(res, 400, 'Pick one of the organisations from your Zoho Books account.');
  return res.json({ success: true, message: `Using ${org.name}.`, zoho: await zoho.status() });
});

router.delete('/zoho', async (req, res) => {
  if (!(await zoho.disconnect())) return fail(res, 404, 'Zoho Books isn\'t connected.');
  return res.json({ success: true, message: 'Zoho Books disconnected. Invoices already read stay on client pages.' });
});

const run = (fn, message) => async (req, res) => {
  try {
    const result = await fn(req);
    return res.json({ success: true, message: message(result), ...result });
  } catch (err) {
    if (err.code === 'NO_KEY') return fail(res, 500, 'The server is missing ZOHO_TOKEN_KEY.');
    return fail(res, errorStatus(err), err.message);
  }
};

router.post('/zoho/sync-clients', run(() => zoho.syncAllClients(),
  (r) => `${r.done} client${r.done === 1 ? '' : 's'} synced to Zoho Books${r.failed.length ? `, ${r.failed.length} failed` : ''}.`));

router.post('/zoho/subscriptions/:id/push', run((req) => zoho.pushSubscription(req.params.id),
  () => 'Sent to Zoho Books as a recurring invoice.'));

router.post('/zoho/pull', run(() => zoho.pullInvoices(),
  (r) => `${r.invoices} invoice${r.invoices === 1 ? '' : 's'} read from Zoho Books for ${r.clients} client${r.clients === 1 ? '' : 's'}.`));

module.exports = router;
