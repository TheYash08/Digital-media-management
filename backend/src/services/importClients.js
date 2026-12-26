// Clients named in a spreadsheet: finds the ones there are and, when the owner
// asked for it, adds the rest. Used by the task and the calendar import.
const crypto = require('crypto');
const { bad } = require('./taskFields');

const nameOf = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : '');

// Returns { of(row) -> client id or null, added }. Throws for a client that
// doesn't exist or is archived.
const clientsFor = async (client, rows, { newClients, user }) => {
  const ids = [...new Set(rows.map((r) => r.clientId).filter((v) => typeof v === 'string' && v))];
  const byId = new Map((await client.query('SELECT id, name, status FROM clients WHERE id = ANY($1)', [ids])).rows.map((c) => [c.id, c]));
  const names = new Map();
  for (const r of rows) { const n = nameOf(r.clientName); if (n && !r.clientId && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n); }
  const byName = new Map();
  let added = 0;
  if (names.size) {
    const { rows: there } = await client.query('SELECT id, name, status FROM clients WHERE LOWER(name) = ANY($1)', [[...names.keys()]]);
    there.forEach((c) => { byId.set(c.id, c); byName.set(c.name.toLowerCase(), c.id); });
    const missing = [...names].filter(([k]) => !byName.has(k)).map(([, name]) => ({ id: `client_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`, name }));
    if (missing.length) {
      if (!newClients) throw bad(`There is no client called “${missing[0].name}”.`);
      if (user.role !== 'owner') throw bad('Only the owner can add clients.', 403);
      if (missing.length > 200) throw bad('That column has too many different names to be clients. Check which column you matched.');
      await client.query('INSERT INTO clients (id, name, created_by) SELECT id, name, $2 FROM json_to_recordset($1) AS x(id text, name text)', [JSON.stringify(missing), user.id]);
      missing.forEach((c) => { byId.set(c.id, { ...c, status: 'active' }); byName.set(c.name.toLowerCase(), c.id); });
      added = missing.length;
    }
  }
  const of = (row) => {
    if (!row.clientId) return byName.get(nameOf(row.clientName).toLowerCase()) ? check(byId.get(byName.get(nameOf(row.clientName).toLowerCase()))) : null;
    return check(byId.get(row.clientId));
  };
  return { of, added };
};

const check = (c) => {
  if (!c) throw bad('That client does not exist.');
  if (c.status === 'archived') throw bad(`${c.name} is archived. Reactivate it to add work.`);
  return c.id;
};

module.exports = { clientsFor };
