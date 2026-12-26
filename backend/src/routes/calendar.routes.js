// The content calendar.
//   /api/calendar                 owners and Project Leaders plan posts
//   /api/calendar-links/:token    the client looks and approves, without an account
const asyncRouter = require('../utils/asyncRouter');
const { authenticateToken, requireConfirmedEmail, requireRole } = require('../middleware/auth');
const { inWorkspace } = require('../db/pool');
const calendar = require('../services/contentCalendar');
const rateLimit = require('../services/rateLimit');
const { bad } = require('../services/taskFields');
const { calendarLinkToken, parseCalendarLinkToken } = require('../utils/signing');

const answer = (work) => async (req, res) => {
  try {
    return await work(req, res);
  } catch (err) {
    if (!err.expected) throw err;
    return res.status(err.status).json({ success: false, message: err.message, ...(err.problems && { problems: err.problems }), ...(err.taskId && { taskId: err.taskId }) });
  }
};
const GONE = 'That post is not there any more.';
const one = (v) => (typeof v === 'string' && v ? v : null);

const team = asyncRouter();
team.use(authenticateToken, requireRole(['owner', 'manager']));

// GET /api/calendar/posts?from=2026-12-01&to=2026-12-31&clientId=
team.get('/posts', answer(async (req, res) => res.json({
  success: true, ...(await calendar.list({ from: one(req.query.from), to: one(req.query.to), clientId: one(req.query.clientId) }))
})));
team.get('/posts/:id', async (req, res) => {
  const post = await calendar.getPost(req.params.id);
  return post ? res.json({ success: true, post }) : res.status(404).json({ success: false, message: GONE });
});
team.post('/posts', answer(async (req, res) => res.status(201).json({ success: true, post: await calendar.create(req.body || {}, req.user) })));
team.post('/posts/import', answer(async (req, res) => {
  const done = await calendar.importRows(req.body, req.user);
  return res.status(201).json({ success: true, ...done, message: `${done.count} post${done.count === 1 ? '' : 's'} added.` });
}));
team.patch('/posts/:id', answer(async (req, res) => {
  const post = await calendar.update(req.params.id, req.body || {});
  return post ? res.json({ success: true, post }) : res.status(404).json({ success: false, message: GONE });
}));
team.delete('/posts/:id', async (req, res) => ((await calendar.remove(req.params.id))
  ? res.json({ success: true, message: 'Post deleted.' })
  : res.status(404).json({ success: false, message: GONE })));
team.post('/posts/:id/task', answer(async (req, res) => {
  const post = await calendar.makeTask(req.params.id, req.body || {}, req.user);
  return post ? res.status(201).json({ success: true, post, message: 'Task created.' }) : res.status(404).json({ success: false, message: GONE });
}));

// The client's link: look, turn on, turn off.
const publicLink = (l) => l && ({ token: calendarLinkToken(l.id), createdAt: l.created_at, lastOpenedAt: l.last_opened_at });
team.get('/links/:clientId', async (req, res) => res.json({ success: true, link: publicLink(await calendar.openLink(req.params.clientId)) }));
team.post('/links/:clientId', requireConfirmedEmail, async (req, res) => {
  const link = await calendar.makeLink(req.params.clientId, req.user);
  return link ? res.status(201).json({ success: true, link: publicLink(link) }) : res.status(404).json({ success: false, message: 'Client not found.' });
});
team.delete('/links/:clientId', async (req, res) => ((await calendar.closeLink(req.params.clientId))
  ? res.json({ success: true, message: 'The link is off. Whoever has it sees nothing.' })
  : res.status(404).json({ success: false, message: 'There is no link to turn off.' })));

// ---------- The client ----------

const client = asyncRouter({ mergeParams: true });
client.use(async (req, res, next) => {
  const id = parseCalendarLinkToken(req.params.token);
  const link = id ? await calendar.findLink(id) : null;
  if (!link) return res.status(404).json({ success: false, message: 'This link is not valid any more. Ask the agency for a new one.' });
  req.link = link;
  res.set('Cache-Control', 'no-store');
  return inWorkspace(link.workspace_id, next);
});

client.get('/', answer(async (req, res) => {
  const posts = await calendar.listForClient(req.link.client_id, { from: one(req.query.from), to: one(req.query.to) });
  await calendar.touchLink(req.link.id);
  return res.json({ success: true, clientName: req.link.client_name, agency: req.link.agency, posts });
}));

// { decision: 'approved' | 'changes', name, note, revision }
client.post('/posts/:id/decision', answer(async (req, res) => {
  if (await rateLimit.tooMany(`calendar:${req.link.id}:${req.ip}`, 200, 60 * 60 * 1000)) throw bad('Too many answers at once. Wait a little and try again.', 429);
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const { decision } = req.body || {};
  const name = text(req.body?.name, 60).replace(/\s+/g, ' ');
  const note = text(req.body?.note, 1000);
  if (!['approved', 'changes'].includes(decision)) throw bad('Approve it or ask for changes.');
  if (name.length < 2) throw bad('Enter your name so the team knows who answered.');
  if (decision === 'changes' && !note) throw bad('Say what should change.');
  const post = await calendar.decide(req.link, req.params.id, { decision, name, note, revision: Number(req.body.revision) });
  if (!post) throw bad('This post is not in the calendar any more.', 404);
  return res.json({ success: true, post });
}));

module.exports = { team, client };
