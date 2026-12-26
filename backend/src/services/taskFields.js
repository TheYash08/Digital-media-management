// The columns an agency adds to its Tasks table, and what may go in them.
const crypto = require('crypto');
const { query, withTransaction } = require('../db/pool');
const { cleanLink } = require('../utils/links');

const TYPES = ['text', 'number', 'date', 'select', 'link'];
const MAX_FIELDS = 30;
const MAX_OPTIONS = 100;

const toField = (r) => ({ id: r.id, name: r.name, type: r.type, options: r.options || [] });
const newId = () => `tf_${crypto.randomBytes(8).toString('hex')}`;
const bad = (message, status = 400) => Object.assign(new Error(message), { status, expected: true });

const list = async (q = { query }) => (await q.query('SELECT * FROM task_fields ORDER BY position, created_at, id')).rows.map(toField);

const cleanOptions = (options) => {
  if (options === undefined) return [];
  if (!Array.isArray(options)) throw bad('The choices must be a list.');
  const seen = new Map();
  for (const o of options) {
    const v = typeof o === 'string' ? o.trim().slice(0, 60) : '';
    if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  }
  if (seen.size > MAX_OPTIONS) throw bad(`A dropdown can have up to ${MAX_OPTIONS} choices.`);
  return [...seen.values()];
};
const cleanName = (name) => {
  const v = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (!v) throw bad('Give the column a name.');
  if (v.length > 60) throw bad('That column name is too long (max 60 characters).');
  return v;
};
const nameTaken = (err) => (err.code === '23505' ? bad('There is already a column with that name.', 409) : err);

// Adds a column, in the caller's transaction when it has one.
const create = async (body, client = null) => {
  const name = cleanName(body?.name);
  if (!TYPES.includes(body.type)) throw bad('Choose what goes in the column.');
  const options = body.type === 'select' ? cleanOptions(body.options) : [];
  const work = async (c) => {
    const { rows } = await c.query('SELECT COUNT(*)::int AS n, COALESCE(MAX(position), 0) AS last FROM task_fields');
    if (rows[0].n >= MAX_FIELDS) throw bad(`You can add up to ${MAX_FIELDS} columns.`);
    const res = await c.query('INSERT INTO task_fields (id, name, type, options, position) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [newId(), name, body.type, JSON.stringify(options), rows[0].last + 1]);
    return toField(res.rows[0]);
  };
  try { return await (client ? work(client) : withTransaction(work)); } catch (err) { throw nameTaken(err); }
};

const update = async (id, body, client = { query }) => {
  const name = body.name === undefined ? null : cleanName(body.name);
  const options = body.options === undefined ? null : JSON.stringify(cleanOptions(body.options));
  try {
    const { rows } = await client.query(
      `UPDATE task_fields SET name = COALESCE($2, name), options = CASE WHEN type = 'select' THEN COALESCE($3::jsonb, options) ELSE options END
        WHERE id = $1 RETURNING *`, [id, name, options]
    );
    return rows[0] ? toField(rows[0]) : null;
  } catch (err) { throw nameTaken(err); }
};

// Takes the column away, with everything in it.
const remove = (id) => withTransaction(async (client) => {
  const { rowCount } = await client.query('DELETE FROM task_fields WHERE id = $1', [id]);
  if (rowCount) {
    await client.query('UPDATE tasks SET custom = custom - $1::text WHERE custom ? $1::text', [id]);
    await client.query('UPDATE task_sheets SET columns = columns - $1::text WHERE columns ? $1::text', [id]);
  }
  return rowCount > 0;
});

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

// One value as it is stored; null clears the cell. Throws with a clear message.
const cleanValue = (field, value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') throw bad(`${field.name}: that can't go in this column.`);
  const v = String(value).trim();
  if (!v) return null;
  if (v.length > 2000) throw bad(`${field.name} is too long (max 2,000 characters).`);
  switch (field.type) {
    case 'number': {
      const n = Number(v.replace(/[,\s₹$€£]/g, ''));
      if (!Number.isFinite(n) || !/\d/.test(v)) throw bad(`${field.name} needs a number.`);
      return n;
    }
    case 'date':
      if (!isDay(v)) throw bad(`${field.name} needs a date.`);
      return v;
    case 'select': {
      const match = field.options.find((o) => o.toLowerCase() === v.toLowerCase());
      if (!match) throw bad(`${field.name} doesn't have the choice “${v.slice(0, 60)}”.`);
      return match;
    }
    case 'link': {
      const link = cleanLink(v);
      if (!link) throw bad(`${field.name} needs a web address, like https://example.com.`);
      return link;
    }
    default:
      return v;
  }
};

// { fieldId: value } from a request -> { set: {...}, clear: [...] }.
const cleanValues = (fields, custom) => {
  if (!custom || typeof custom !== 'object' || Array.isArray(custom)) throw bad('Those values could not be read.');
  const set = {};
  const clear = [];
  for (const [id, value] of Object.entries(custom)) {
    const field = fields.find((f) => f.id === id);
    if (!field) throw bad('That column does not exist any more. Reload the page.', 409);
    const v = cleanValue(field, value);
    if (v === null) clear.push(id); else set[id] = v;
  }
  return { set, clear };
};

module.exports = { TYPES, MAX_OPTIONS, list, create, update, remove, cleanValue, cleanValues, isDay, bad };
