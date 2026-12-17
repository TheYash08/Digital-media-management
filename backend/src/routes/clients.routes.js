const router = require('../utils/asyncRouter')();
const db = require('../services/db');
const storage = require('../services/storage');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.use(authenticateToken);

const STATUSES = ['active', 'paused', 'archived'];
const SOCIAL_LABELS = { instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn', facebook: 'Facebook', x: 'X', behance: 'Behance' };
const SOCIAL_PLATFORMS = Object.keys(SOCIAL_LABELS);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 80, industry: 80, contactName: 80, contactEmail: 120, contactPhone: 40, website: 300, notes: 2000 };

// A link people will click: only http(s). Anything else with a scheme (javascript:, data:) is refused.
const cleanLink = (value) => {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null;
  if (/^[\w.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(v)) return `https://${v}`;
  return null;
};

// A social profile: a full http(s) link, or a plain @handle.
const cleanSocial = (value) => {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^@?[\w.]{1,60}$/.test(v)) return v.startsWith('@') ? v : `@${v}`;
  return cleanLink(v);
};

// Checks the fields that are present. Returns { data } or { error }.
const validateClient = (body, { partial = false } = {}) => {
  const data = {};

  for (const field of ['name', 'industry', 'contactName', 'contactEmail', 'contactPhone', 'notes']) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string') return { error: `${field} must be text.` };
    const v = body[field].trim();
    if (v.length > LIMITS[field]) return { error: `${field} is too long (max ${LIMITS[field]} characters).` };
    data[field] = v;
  }
  if (!partial && !data.name) return { error: 'Client name is required.' };
  if (data.name === '') return { error: 'Client name cannot be empty.' };
  if (data.contactEmail && !EMAIL_RE.test(data.contactEmail)) return { error: 'Contact email is not valid.' };

  if (body.website !== undefined) {
    const site = cleanLink(body.website);
    if (site === null) return { error: 'Website must be a web address, like https://example.com.' };
    data.website = site;
  }

  if (body.socials !== undefined) {
    if (!body.socials || typeof body.socials !== 'object' || Array.isArray(body.socials)) {
      return { error: 'Social platforms must be a list of links.' };
    }
    const socials = {};
    for (const [platform, value] of Object.entries(body.socials)) {
      if (!SOCIAL_PLATFORMS.includes(platform)) return { error: `Unknown platform: ${platform}.` };
      const cleaned = cleanSocial(value);
      if (cleaned === null) return { error: `The ${SOCIAL_LABELS[platform]} entry must be a link (https://...) or an @handle.` };
      if (cleaned) socials[platform] = cleaned;
    }
    data.socials = socials;
  }

  if (body.monthlyTarget !== undefined && body.monthlyTarget !== null && body.monthlyTarget !== '') {
    if (!['number', 'string'].includes(typeof body.monthlyTarget)) return { error: 'Monthly deliverables must be a number.' };
    const n = Number(body.monthlyTarget);
    if (!Number.isInteger(n) || n < 0 || n > 500) return { error: 'Monthly deliverables must be a whole number from 0 to 500.' };
    data.monthlyTarget = n;
  } else if (body.monthlyTarget === '' || body.monthlyTarget === null) {
    data.monthlyTarget = 0;
  }
  // Revisions included per video (empty = not tracked) and the price of an
  // extra round, shown to the client before they ask for one.
  if (body.freeRevisions !== undefined) {
    if (body.freeRevisions === '' || body.freeRevisions === null) data.freeRevisions = null;
    else {
      const n = Number(body.freeRevisions);
      if (!Number.isInteger(n) || n < 0 || n > 50) return { error: 'Free revisions must be a whole number from 0 to 50.' };
      data.freeRevisions = n;
    }
  }
  if (body.revisionFee !== undefined) {
    if (typeof body.revisionFee !== 'string') return { error: 'Revision fee must be text, like ₹1,500.' };
    const fee = body.revisionFee.trim();
    if (fee.length > 60) return { error: 'Revision fee is too long (max 60 characters).' };
    data.revisionFee = fee;
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return { error: `Status must be one of: ${STATUSES.join(', ')}.` };
    data.status = body.status;
  }
  return { data };
};

const sendNameTaken = (res) => res.status(409).json({ success: false, message: 'A client with this name already exists.' });

// GET /api/clients
// Owners get full client records and work numbers. Managers only need names to tag tasks.
router.get('/', requireRole(['owner', 'manager']), async (req, res) => {
  const clients = await db.getClients();
  if (req.user.role !== 'owner') {
    return res.json({
      success: true,
      clients: clients.filter((c) => c.status !== 'archived').map(({ id, name, status }) => ({ id, name, status }))
    });
  }
  return res.json({ success: true, clients });
});

// GET /api/clients/:id (owner): details, work numbers, team and tasks
router.get('/:id', requireRole(['owner']), async (req, res) => {
  const client = await db.getClientById(req.params.id);
  if (!client) return res.status(404).json({ success: false, message: 'Client not found.' });
  const tasks = await db.getTasks({ clientId: client.id }, { details: false });
  return res.json({ success: true, client, tasks });
});

// POST /api/clients (owner)
router.post('/', requireRole(['owner']), async (req, res) => {
  const { data, error } = validateClient(req.body || {});
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const client = await db.createClient(data, req.user);
    return res.status(201).json({ success: true, message: `${client.name} was added.`, client });
  } catch (err) {
    if (err.code === 'CLIENT_NAME_TAKEN') return sendNameTaken(res);
    throw err;
  }
});

// PATCH /api/clients/:id (owner)
router.patch('/:id', requireRole(['owner']), async (req, res) => {
  const { data, error } = validateClient(req.body || {}, { partial: true });
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const client = await db.updateClient(req.params.id, data);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found.' });
    return res.json({ success: true, message: 'Client updated.', client });
  } catch (err) {
    if (err.code === 'CLIENT_NAME_TAKEN') return sendNameTaken(res);
    throw err;
  }
});

// DELETE /api/clients/:id (owner). Tasks stay, without a client.
router.delete('/:id', requireRole(['owner']), async (req, res) => {
  const files = await db.getClientFiles(req.params.id);
  const result = await db.deleteClient(req.params.id);
  if (!result) return res.status(404).json({ success: false, message: 'Client not found.' });
  // The file records went with the client; remove the stored bytes too.
  await Promise.all(files.filter((f) => f.kind === 'upload').map((f) => storage.remove({ key: f.storageKey, url: f.storageUrl })));
  return res.json({
    success: true,
    unlinkedTasks: result.unlinked,
    message: result.unlinked
      ? `Client deleted. ${result.unlinked} task${result.unlinked === 1 ? '' : 's'} kept without a client.`
      : 'Client deleted.'
  });
});

module.exports = router;
