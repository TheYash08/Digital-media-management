// Client money, owner only: what each client pays (subscriptions and payments
// received), what the agency spends on them (costs), and an overview of the
// month across every client, with payroll.
const crypto = require('crypto');
const router = require('../utils/asyncRouter')();
const { query, withTransaction } = require('../db/pool');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { CURRENCY, isDate, parseMonth, currentMonth, today, parseAmount, round2, clean } = require('../services/money');
const expenses = require('../services/expenses');
const { monthCosts } = require('../services/teamCost');
const zoho = require('../services/zohoSync');

router.use(authenticateToken, requireRole(['owner']));

const newId = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const CYCLES = ['monthly', 'quarterly', 'yearly', 'one_time'];
const SUB_STATUSES = ['active', 'paused', 'cancelled'];
const COST_CATEGORIES = ['freelancer', 'stock', 'ads', 'software', 'travel', 'equipment', 'other'];
const CYCLE_MONTHS = { monthly: 1, quarterly: 3, yearly: 12, one_time: 0 };

// What a subscription is worth per month (one-time deals count as 0).
const monthlyValue = (s) => (CYCLE_MONTHS[s.billingCycle] ? round2(s.amount / CYCLE_MONTHS[s.billingCycle]) : 0);

const toSub = (r) => r && ({
  id: r.id,
  clientId: r.client_id,
  clientName: r.client_name,
  planName: r.plan_name,
  amount: Number(r.amount),
  currency: r.currency,
  billingCycle: r.billing_cycle,
  startDate: r.start_text,
  nextBillingDate: r.next_text,
  status: r.status,
  notes: r.notes,
  createdAt: r.created_at
});
const SUB_SELECT = `SELECT s.*, to_char(s.start_date, 'YYYY-MM-DD') AS start_text,
  to_char(s.next_billing_date, 'YYYY-MM-DD') AS next_text, c.name AS client_name
  FROM client_subscriptions s JOIN clients c ON c.id = s.client_id`;

const toPayment = (r) => r && ({
  id: r.id, clientId: r.client_id, subscriptionId: r.subscription_id, amount: Number(r.amount), currency: r.currency,
  paidOn: r.paid_text, method: r.method, note: r.note, createdAt: r.created_at
});
const toCost = (r) => r && ({
  id: r.id, clientId: r.client_id, description: r.description, category: r.category, amount: Number(r.amount),
  currency: r.currency, spentOn: r.spent_text, createdAt: r.created_at
});

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const getClient = async (id) => (await query('SELECT id, name FROM clients WHERE id = $1', [id])).rows[0] || null;

// Adds a billing cycle to a YYYY-MM-DD date (keeps month ends sensible).
const addCycle = (date, cycle) => {
  const months = CYCLE_MONTHS[cycle];
  if (!months || !date) return null;
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
};

// Checks subscription fields that are present. Returns { error } or { fields }.
const readSubscription = (body, { partial = false } = {}) => {
  const fields = {};
  if (!partial || body.planName !== undefined) {
    fields.planName = clean(body.planName, 120);
    if (!fields.planName) return { error: 'Give the plan a name, like "Monthly retainer".' };
  }
  if (!partial || body.amount !== undefined) {
    const a = parseAmount(body.amount, { label: 'Amount', allowZero: true });
    if (a.error) return { error: a.error };
    fields.amount = a.value;
  }
  if (!partial || body.billingCycle !== undefined) {
    fields.billingCycle = body.billingCycle || 'monthly';
    if (!CYCLES.includes(fields.billingCycle)) return { error: 'Billing must be monthly, quarterly, yearly or one time.' };
  }
  if (!partial || body.startDate !== undefined) {
    fields.startDate = body.startDate || today();
    if (!isDate(fields.startDate)) return { error: 'Start date must be a real date.' };
  }
  if (body.nextBillingDate !== undefined) {
    fields.nextBillingDate = body.nextBillingDate || null;
    if (fields.nextBillingDate && !isDate(fields.nextBillingDate)) return { error: 'Next billing date must be a real date.' };
  }
  if (body.status !== undefined) {
    if (!SUB_STATUSES.includes(body.status)) return { error: 'Status must be active, paused or cancelled.' };
    fields.status = body.status;
  }
  if (body.notes !== undefined) fields.notes = clean(body.notes, 1000);
  return { fields };
};

// Money in and out for one client (or all when clientId is null) over a range.
const sums = async (clientId, from, to) => {
  const params = clientId ? [from, to, clientId] : [from, to];
  const filter = clientId ? 'AND client_id = $3' : '';
  const [paid, spent] = await Promise.all([
    query(`SELECT COALESCE(SUM(amount), 0) AS n FROM client_payments WHERE paid_on >= $1 AND paid_on < $2 ${filter}`, params),
    query(`SELECT COALESCE(SUM(amount), 0) AS n FROM client_costs WHERE spent_on >= $1 AND spent_on < $2 ${filter}`, params)
  ]);
  return { received: Number(paid.rows[0].n), costs: Number(spent.rows[0].n) };
};

// ---------- One client ----------

// GET /api/billing/clients/:clientId
router.get('/clients/:clientId', async (req, res) => {
  const client = await getClient(req.params.clientId);
  if (!client) return fail(res, 404, 'Client not found.');
  const m = parseMonth(currentMonth());
  const [subs, payments, costs, month, allTime] = await Promise.all([
    query(`${SUB_SELECT} WHERE s.client_id = $1 ORDER BY (s.status = 'active') DESC, s.created_at DESC`, [client.id]),
    query(`SELECT *, to_char(paid_on, 'YYYY-MM-DD') AS paid_text FROM client_payments WHERE client_id = $1
           ORDER BY paid_on DESC, created_at DESC LIMIT 100`, [client.id]),
    query(`SELECT *, to_char(spent_on, 'YYYY-MM-DD') AS spent_text FROM client_costs WHERE client_id = $1
           ORDER BY spent_on DESC, created_at DESC LIMIT 200`, [client.id]),
    sums(client.id, m.first, m.next),
    sums(client.id, '1900-01-01', '9999-12-31')
  ]);
  const team = (await monthCosts(m.month)).byClient.get(client.id) || { minutes: 0, timeCost: 0, pieceCost: 0, cost: 0 };
  const subscriptions = subs.rows.map(toSub);
  const [zohoStatus, zohoInvoices, zohoLinks] = await Promise.all([
    zoho.status(), zoho.invoicesFor(client.id), zoho.linksFor(client.id)
  ]);
  const mrr = round2(subscriptions.filter((s) => s.status === 'active').reduce((n, s) => n + monthlyValue(s), 0));
  return res.json({
    success: true,
    currency: CURRENCY,
    subscriptions,
    payments: payments.rows.map(toPayment),
    zoho: {
      connected: zohoStatus.connected && !!zohoStatus.organizationId,
      customerId: zohoLinks.customerId,
      pushedSubscriptions: zohoLinks.subscriptions,
      invoices: zohoInvoices
    },
    costs: costs.rows.map(toCost),
    summary: {
      mrr,
      month: m.month,
      receivedThisMonth: month.received,
      costsThisMonth: month.costs,
      // What the team's work on this client cost this month (hours × hourly
      // cost for salaried members, piece pay for freelancers).
      teamMinutesThisMonth: team.minutes,
      teamCostThisMonth: team.cost,
      trueProfitThisMonth: round2(month.received - month.costs - team.cost),
      receivedAllTime: allTime.received,
      costsAllTime: allTime.costs,
      profitAllTime: round2(allTime.received - allTime.costs)
    }
  });
});

// POST /api/billing/clients/:clientId/subscriptions
router.post('/clients/:clientId/subscriptions', async (req, res) => {
  const client = await getClient(req.params.clientId);
  if (!client) return fail(res, 404, 'Client not found.');
  const { error, fields } = readSubscription(req.body || {});
  if (error) return fail(res, 400, error);
  // The first bill is due on the start date unless another date was given.
  const next = fields.nextBillingDate !== undefined ? fields.nextBillingDate : fields.startDate;
  const { rows } = await query(
    `INSERT INTO client_subscriptions (id, client_id, plan_name, amount, currency, billing_cycle, start_date,
                                       next_billing_date, status, notes, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [newId('sub'), client.id, fields.planName, fields.amount, CURRENCY, fields.billingCycle, fields.startDate,
      next, fields.status || 'active', fields.notes || '', req.user.id]
  );
  const sub = toSub((await query(`${SUB_SELECT} WHERE s.id = $1`, [rows[0].id])).rows[0]);
  return res.status(201).json({ success: true, message: `${sub.planName} added.`, subscription: sub });
});

// PATCH /api/billing/subscriptions/:id
router.patch('/subscriptions/:id', async (req, res) => {
  const { error, fields } = readSubscription(req.body || {}, { partial: true });
  if (error) return fail(res, 400, error);
  const cols = { planName: 'plan_name', amount: 'amount', billingCycle: 'billing_cycle', startDate: 'start_date',
    nextBillingDate: 'next_billing_date', status: 'status', notes: 'notes' };
  const sets = [];
  const values = [req.params.id];
  for (const [key, col] of Object.entries(cols)) {
    if (fields[key] !== undefined) { values.push(fields[key]); sets.push(`${col} = $${values.length}`); }
  }
  if (!sets.length) return fail(res, 400, 'Nothing to change.');
  const { rowCount } = await query(`UPDATE client_subscriptions SET ${sets.join(', ')} WHERE id = $1`, values);
  if (!rowCount) return fail(res, 404, 'Subscription not found.');
  const sub = toSub((await query(`${SUB_SELECT} WHERE s.id = $1`, [req.params.id])).rows[0]);
  return res.json({ success: true, message: 'Subscription saved.', subscription: sub });
});

// DELETE /api/billing/subscriptions/:id (payments already recorded stay)
router.delete('/subscriptions/:id', async (req, res) => {
  const { rowCount } = await query('DELETE FROM client_subscriptions WHERE id = $1', [req.params.id]);
  if (!rowCount) return fail(res, 404, 'Subscription not found.');
  return res.json({ success: true, message: 'Subscription removed. Payments already recorded are kept.' });
});

// POST /api/billing/subscriptions/:id/record-payment  { amount?, paidOn?, method?, note? }
// Records this period's payment and moves the next billing date on one cycle.
router.post('/subscriptions/:id/record-payment', async (req, res) => {
  const body = req.body || {};
  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT *, to_char(next_billing_date, 'YYYY-MM-DD') AS next_text, to_char(start_date, 'YYYY-MM-DD') AS start_text
         FROM client_subscriptions WHERE id = $1 FOR UPDATE`, [req.params.id]
    );
    const sub = toSub(rows[0]);
    if (!sub) return { status: 404, message: 'Subscription not found.' };
    const amount = parseAmount(body.amount ?? sub.amount, { label: 'Amount' });
    if (amount.error) return { status: 400, message: amount.error };
    const paidOn = body.paidOn || today();
    if (!isDate(paidOn)) return { status: 400, message: 'Payment date must be a real date.' };

    const { rows: pay } = await client.query(
      `INSERT INTO client_payments (id, client_id, subscription_id, amount, currency, paid_on, method, note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *, to_char(paid_on, 'YYYY-MM-DD') AS paid_text`,
      [newId('pmt'), sub.clientId, sub.id, amount.value, CURRENCY, paidOn, clean(body.method, 60),
        clean(body.note, 300), req.user.id]
    );
    const next = sub.billingCycle === 'one_time' ? null : addCycle(sub.nextBillingDate || sub.startDate, sub.billingCycle);
    await client.query('UPDATE client_subscriptions SET next_billing_date = $2 WHERE id = $1', [sub.id, next]);
    return { payment: toPayment(pay[0]), nextBillingDate: next };
  });
  if (result.status) return fail(res, result.status, result.message);
  return res.status(201).json({ success: true, message: 'Payment recorded.', ...result });
});

// POST /api/billing/clients/:clientId/payments  { amount, paidOn?, method?, note? }  (money not tied to a plan)
router.post('/clients/:clientId/payments', async (req, res) => {
  const client = await getClient(req.params.clientId);
  if (!client) return fail(res, 404, 'Client not found.');
  const body = req.body || {};
  const amount = parseAmount(body.amount);
  if (amount.error) return fail(res, 400, amount.error);
  const paidOn = body.paidOn || today();
  if (!isDate(paidOn)) return fail(res, 400, 'Payment date must be a real date.');
  const { rows } = await query(
    `INSERT INTO client_payments (id, client_id, amount, currency, paid_on, method, note, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *, to_char(paid_on, 'YYYY-MM-DD') AS paid_text`,
    [newId('pmt'), client.id, amount.value, CURRENCY, paidOn, clean(body.method, 60), clean(body.note, 300), req.user.id]
  );
  return res.status(201).json({ success: true, message: 'Payment recorded.', payment: toPayment(rows[0]) });
});

router.delete('/payments/:id', async (req, res) => {
  const { rowCount } = await query('DELETE FROM client_payments WHERE id = $1', [req.params.id]);
  if (!rowCount) return fail(res, 404, 'Payment not found.');
  return res.json({ success: true, message: 'Payment removed.' });
});

// POST /api/billing/clients/:clientId/costs  { description, amount, category?, spentOn? }
router.post('/clients/:clientId/costs', async (req, res) => {
  const client = await getClient(req.params.clientId);
  if (!client) return fail(res, 404, 'Client not found.');
  const body = req.body || {};
  const description = clean(body.description, 200);
  if (!description) return fail(res, 400, 'Say what the money was spent on.');
  const amount = parseAmount(body.amount);
  if (amount.error) return fail(res, 400, amount.error);
  const category = body.category || 'other';
  if (!COST_CATEGORIES.includes(category)) return fail(res, 400, `Category must be one of: ${COST_CATEGORIES.join(', ')}.`);
  const spentOn = body.spentOn || today();
  if (!isDate(spentOn)) return fail(res, 400, 'Date must be a real date.');
  const { rows } = await query(
    `INSERT INTO client_costs (id, client_id, description, category, amount, currency, spent_on, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *, to_char(spent_on, 'YYYY-MM-DD') AS spent_text`,
    [newId('cost'), client.id, description, category, amount.value, CURRENCY, spentOn, req.user.id]
  );
  return res.status(201).json({ success: true, message: 'Cost added.', cost: toCost(rows[0]) });
});

router.delete('/costs/:id', async (req, res) => {
  const { rowCount } = await query('DELETE FROM client_costs WHERE id = $1', [req.params.id]);
  if (!rowCount) return fail(res, 404, 'Cost not found.');
  return res.json({ success: true, message: 'Cost removed.' });
});

// ---------- Every client ----------

// GET /api/billing/overview?month=YYYY-MM
// The month across the agency: recurring revenue, money in, client costs,
// payroll and what's left; each client's numbers; and payments coming due.
router.get('/overview', async (req, res) => {
  const m = parseMonth(req.query.month || currentMonth());
  if (!m) return fail(res, 400, 'Month must look like 2026-12.');

  const [subs, perClient, payroll, due] = await Promise.all([
    query(`${SUB_SELECT} WHERE s.status = 'active'`),
    query(
      `SELECT c.id, c.name, c.status,
              COALESCE((SELECT SUM(amount) FROM client_payments p WHERE p.client_id = c.id AND p.paid_on >= $1 AND p.paid_on < $2), 0) AS received,
              COALESCE((SELECT SUM(amount) FROM client_costs k WHERE k.client_id = c.id AND k.spent_on >= $1 AND k.spent_on < $2), 0) AS costs
         FROM clients c ORDER BY c.name`, [m.first, m.next]
    ),
    query(`SELECT COALESCE(SUM(net_amount), 0) AS total,
                  COALESCE(SUM(net_amount) FILTER (WHERE status = 'paid'), 0) AS paid
             FROM payroll WHERE month = $1`, [m.first]),
    query(`${SUB_SELECT} WHERE s.status = 'active' AND s.next_billing_date IS NOT NULL
             AND s.next_billing_date < (CURRENT_DATE + 15) ORDER BY s.next_billing_date LIMIT 50`)
  ]);

  const team = (await monthCosts(m.month)).byClient;
  const mrrByClient = new Map();
  subs.rows.map(toSub).forEach((s) => mrrByClient.set(s.clientId, round2((mrrByClient.get(s.clientId) || 0) + monthlyValue(s))));

  const clients = perClient.rows.map((r) => {
    const received = Number(r.received);
    const costs = Number(r.costs);
    const t = team.get(r.id) || { minutes: 0, cost: 0 };
    return {
      id: r.id, name: r.name, status: r.status, mrr: mrrByClient.get(r.id) || 0, received, costs,
      profit: round2(received - costs),
      teamMinutes: t.minutes, teamCost: t.cost, trueProfit: round2(received - costs - t.cost)
    };
  }).filter((c) => c.status !== 'archived' || c.received || c.costs || c.teamCost);

  const received = round2(clients.reduce((n, c) => n + c.received, 0));
  const costs = round2(clients.reduce((n, c) => n + c.costs, 0));
  const payrollTotal = Number(payroll.rows[0].total);
  const agencyExpenses = await expenses.monthTotal(m.month);
  const todayStr = today();
  return res.json({
    success: true,
    month: m.month,
    currency: CURRENCY,
    totals: {
      mrr: round2(clients.reduce((n, c) => n + c.mrr, 0)),
      received,
      clientCosts: costs,
      payroll: payrollTotal,
      payrollPaid: Number(payroll.rows[0].paid),
      agencyExpenses,
      profit: round2(received - costs - payrollTotal - agencyExpenses)
    },
    clients: clients.sort((a, b) => b.received - a.received || b.mrr - a.mrr || a.name.localeCompare(b.name)),
    upcoming: due.rows.map(toSub).map((s) => ({ ...s, overdue: s.nextBillingDate < todayStr }))
  });
});

// GET /api/billing/pnl?end=YYYY-MM&months=6
// Profit and loss for each month up to `end`: received − client costs −
// payroll − agency expenses = profit. Oldest first.
const shift = (month, by) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
router.get('/pnl', async (req, res) => {
  const end = req.query.end || currentMonth();
  if (!parseMonth(end)) return fail(res, 400, 'Month must look like 2026-12.');
  const count = Number(req.query.months || 6);
  if (!Number.isInteger(count) || count < 1 || count > 24) return fail(res, 400, 'Show 1 to 24 months.');
  const months = Array.from({ length: count }, (_, i) => shift(end, i - count + 1));
  const rows = [];
  for (const month of months) {
    const m = parseMonth(month);
    const [money, pay, agency] = await Promise.all([
      sums(null, m.first, m.next),
      query('SELECT COALESCE(SUM(net_amount), 0) AS n FROM payroll WHERE month = $1', [m.first]),
      expenses.monthTotal(month)
    ]);
    const payroll = Number(pay.rows[0].n);
    rows.push({
      month,
      received: money.received,
      clientCosts: money.costs,
      payroll,
      agencyExpenses: agency,
      profit: round2(money.received - money.costs - payroll - agency)
    });
  }
  const total = rows.reduce((t, r) => ({
    received: round2(t.received + r.received), clientCosts: round2(t.clientCosts + r.clientCosts),
    payroll: round2(t.payroll + r.payroll), agencyExpenses: round2(t.agencyExpenses + r.agencyExpenses),
    profit: round2(t.profit + r.profit)
  }), { received: 0, clientCosts: 0, payroll: 0, agencyExpenses: 0, profit: 0 });
  return res.json({ success: true, currency: CURRENCY, months: rows, total });
});

module.exports = router;
