// Sends email through Resend (https://resend.com), over plain HTTPS.
//
//   RESEND_API_KEY   from the Resend dashboard
//   MAIL_FROM        the sender, like: Velnox <hello@yourdomain.com>
//   APP_URL          the site's address, used in the links
//
// - With those set, emails are sent.
// - On your own computer without them, the email is printed in the terminal, so
//   every flow can be tried without an account.
// - On a server without them, email is off: nobody is asked to confirm an
//   address, and "Forgot password" says it isn't available yet.
const outbox = []; // what tests look at instead of a real inbox

const TIMEOUT_MS = 8000;
const onServer = () => !!process.env.VERCEL || process.env.NODE_ENV === 'production';
const mode = () => {
  if (process.env.NODE_ENV === 'test') return process.env.TEST_MAIL === 'off' ? 'off' : 'test';
  if (process.env.RESEND_API_KEY && process.env.MAIL_FROM) return 'resend';
  return onServer() ? 'off' : 'print';
};
const enabled = () => mode() !== 'off';

// Links always use an address from our own settings. Taking it from the request
// would let someone put their own site in another person's reset email.
const siteUrl = () => {
  const set = process.env.APP_URL
    || (process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL)
    || 'http://localhost:3000';
  return (/^https?:\/\//.test(set) ? set : `https://${set}`).replace(/\/+$/, '');
};

// Addresses that can't exist (the demo studio's people). Sending to them would
// only bounce, and bounces hurt the sender's reputation.
const NOT_REAL = /@(?:[^@]+\.)?(?:test|example|invalid|localhost)$/i;

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// One plain layout for every email: a heading, a few lines, one button.
const layout = ({ title, lines, button, note }) => `<!doctype html>
<html><body style="margin:0;background:#F6F5FA;padding:32px 16px;font-family:-apple-system,'Segoe UI',Arial,sans-serif;color:#0B0A10">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border:1px solid #E6E4EE;border-radius:16px">
<tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:18px;font-weight:600">Velnox</p>
<h1 style="margin:0 0 12px;font-size:24px;line-height:30px;font-weight:600">${escapeHtml(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:23px">${escapeHtml(l)}</p>`).join('\n')}
${button ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#7C3AED;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">${escapeHtml(button.label)}</a></p>
<p style="margin:0 0 12px;font-size:13px;line-height:19px;color:#625E70">If the button doesn't work, copy this address into your browser:<br><span style="word-break:break-all">${escapeHtml(button.url)}</span></p>` : ''}
${note ? `<p style="margin:16px 0 0;font-size:13px;line-height:19px;color:#625E70">${escapeHtml(note)}</p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
const plain = ({ title, lines, button, note }) =>
  [title, ...lines, button && `${button.label}: ${button.url}`, note].filter(Boolean).join('\n\n');

// Sends one email. Returns whether it went out; never throws, so a mail problem
// can't break the request that caused it.
const send = async (to, { subject, ...content }) => {
  const how = mode();
  if (how === 'off') return false;
  if (how === 'test') { outbox.push({ to, subject, text: plain(content), html: layout(content) }); return true; }
  if (how === 'print') {
    console.log(`\n--- Email to ${to} (not sent: email isn't set up on this computer)\n${subject}\n\n${plain(content)}\n---\n`);
    return true;
  }
  if (NOT_REAL.test(to)) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html: layout(content), text: plain(content) }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.ok) return true;
    const why = await res.json().catch(() => ({}));
    throw new Error(`Resend answered ${res.status} (${why.name || 'no reason given'})`);
  } catch (err) {
    // Neither the address nor the link goes into logs or reports.
    const problem = new Error(`An email could not be sent: ${err.message}`);
    console.error(problem.message);
    require('../config/sentry').capture(problem, { subject });
    return false;
  }
};

module.exports = { enabled, send, siteUrl, escapeHtml, outbox };
