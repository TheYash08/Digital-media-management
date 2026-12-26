// The one-time links sent by email: a new password, confirming an address, and
// moving an account to a new address.
//
// A link's token is random and only its hash is stored. It works once, only
// until it expires, and only while the account still has the address it was sent
// to. The token sits after the "#" in the link, so browsers never send it to a
// server on their own: it stays out of logs and out of other sites' statistics.
const crypto = require('crypto');
const { query, withTransaction, asSystem } = require('../db/pool');
const mailer = require('./mailer');

const MINUTE = 60 * 1000;
const LASTS = { reset: 30 * MINUTE, confirm: 48 * 60 * MINUTE, change: 24 * 60 * MINUTE };
const PATHS = { reset: '/reset-password', confirm: '/confirm-email', change: '/confirm-email' };

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const looksRight = (token) => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

// Makes a link; earlier links of the same kind stop working.
const makeLink = async (userId, kind, email) => {
  const token = crypto.randomBytes(32).toString('base64url');
  await asSystem(() => withTransaction(async (client) => {
    await client.query('DELETE FROM account_tokens WHERE (user_id = $1 AND kind = $2) OR expires_at < NOW()', [userId, kind]);
    await client.query(
      'INSERT INTO account_tokens (token_hash, user_id, kind, email, expires_at) VALUES ($1, $2, $3, $4, $5)',
      [hash(token), userId, kind, email, new Date(Date.now() + LASTS[kind])]
    );
  }));
  return `${mailer.siteUrl()}${PATHS[kind]}#${token}`;
};

// The account and address behind a link, or null when it can't be used.
const FIND = `
  SELECT t.kind, t.email, u.id, u.name, u.email AS current_email, u.workspace_id
    FROM account_tokens t JOIN users u ON u.id = t.user_id
   WHERE t.token_hash = $1 AND t.kind = ANY($2) AND t.expires_at > NOW() AND u.is_active
     AND (t.kind = 'change' OR LOWER(t.email) = LOWER(u.email))`;
const find = async (token, kinds) => {
  if (!looksRight(token)) return null;
  const { rows } = await asSystem(() => query(FIND, [hash(token), kinds]));
  return rows[0] || null;
};

// Anyone can sign up with somebody else's address, so a name is only used when it
// looks like one. Otherwise "Hi You won, see spam.example" would go out from us.
const hello = (name) => (/^[\p{L}\p{M}][\p{L}\p{M}'’ -]{0,39}$/u.test(name) ? `Hi ${name}` : 'Hi');

const sendReset = async (user) => mailer.send(user.email, {
  subject: 'Choose a new Velnox password',
  title: 'Choose a new password',
  lines: [`${hello(user.name)}, someone asked to reset the password of your Velnox account.`],
  button: { label: 'Choose a new password', url: await makeLink(user.id, 'reset', user.email) },
  note: 'This link works once, for 30 minutes. If it wasn’t you, ignore this email: your password stays as it is.'
});

const sendConfirm = async (user) => mailer.send(user.email, {
  subject: 'Confirm your email for Velnox',
  title: 'Confirm your email',
  lines: [`${hello(user.name)}, one click and you can upload work and invite your team.`],
  button: { label: 'Confirm my email', url: await makeLink(user.id, 'confirm', user.email) },
  note: 'This link works for 48 hours. If you didn’t sign up for Velnox, ignore this email.'
});

const sendChange = async (user, newEmail) => mailer.send(newEmail, {
  subject: 'Confirm your new email for Velnox',
  title: 'Confirm your new email',
  lines: [`${hello(user.name)}, you asked to sign in to Velnox with this address from now on.`],
  button: { label: 'Use this address', url: await makeLink(user.id, 'change', newEmail) },
  note: 'This link works for 24 hours. Until you click it, you sign in with your old address.'
});

const taken = () => Object.assign(new Error('Another account already uses that address.'), { code: 'EMAIL_TAKEN' });

// Uses a link up inside a transaction: only one of two clicks at once gets it.
const useUp = async (client, token, kinds) => {
  const { rows } = await client.query(
    `WITH t AS (DELETE FROM account_tokens WHERE token_hash = $1 RETURNING *)
     ${FIND.replace('FROM account_tokens t', 'FROM t')}`, [hash(token), kinds]
  );
  return rows[0] || null;
};

// Sets the new password. Opening the link also shows the address is theirs.
// Every older sign-in and every other link stops working.
const resetPassword = (token, passwordHash) => asSystem(() => withTransaction(async (client) => {
  const found = await useUp(client, token, ['reset']);
  if (!found) return null;
  await client.query(
    `UPDATE users SET password_hash = $2, password_changed_at = $3, email_verified_at = COALESCE(email_verified_at, $3) WHERE id = $1`,
    [found.id, passwordHash, new Date()]
  );
  await client.query('DELETE FROM account_tokens WHERE user_id = $1', [found.id]);
  return found;
}));

// Confirms the address, or moves the account to the new one.
const confirm = (token) => {
  if (!looksRight(token)) return null;
  return asSystem(() => withTransaction(async (client) => {
    const found = await useUp(client, token, ['confirm', 'change']);
    if (!found) return null;
    await client.query('UPDATE users SET email = $2, email_verified_at = NOW() WHERE id = $1', [found.id, found.email]);
    // A reset link sent to the old address must not open the account any more.
    if (found.kind === 'change') await client.query('DELETE FROM account_tokens WHERE user_id = $1', [found.id]);
    return found;
  })).then(async (found) => {
    if (found?.kind === 'change') {
      await mailer.send(found.current_email, {
        subject: 'Your Velnox email was changed',
        title: 'Your email was changed',
        lines: [`${hello(found.name)}, your Velnox account now uses another email address.`],
        note: 'If this wasn’t you, answer this email straight away.'
      });
    }
    return found;
  }).catch((err) => { throw err.code === '23505' ? taken() : err; });
};

// The new address someone asked for but hasn't confirmed yet.
const pendingChange = async (userId) => {
  const { rows } = await asSystem(() => query(
    "SELECT email FROM account_tokens WHERE user_id = $1 AND kind = 'change' AND expires_at > NOW()", [userId]
  ));
  return rows[0]?.email || null;
};
const cancelLinks = (userId) => asSystem(() => query('DELETE FROM account_tokens WHERE user_id = $1', [userId]));

module.exports = { find, sendReset, sendConfirm, sendChange, resetPassword, confirm, pendingChange, cancelLinks };
