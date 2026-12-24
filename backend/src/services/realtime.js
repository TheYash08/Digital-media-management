// Live updates for reviews and open tasks ("something changed, reload").
//
//   ably   ABLY_API_KEY is set: events go out through Ably (works on Vercel,
//          where a function can't hold a connection open).
//   local  no key and not on Vercel: the API server streams events itself
//          over Server-Sent Events. Good for one server on your computer.
//   off    no key on Vercel: pages fall back to polling.
//
// Either way the browser opens an EventSource and reloads what it shows when
// an event arrives. Events carry ids and a type only, never content.
const crypto = require('crypto');
const { sign, verifyExpiring } = require('../utils/signing');

const ABLY = 'https://rest.ably.io';
const key = () => process.env.ABLY_API_KEY || '';
const mode = () => (key() ? 'ably' : process.env.VERCEL ? 'off' : 'local');

// ---------- Local Server-Sent Events hub ----------
const subscribers = new Map(); // channel -> Set<res>

const sendLocal = (channel, event) => {
  const set = subscribers.get(channel);
  if (!set) return;
  // Same shape Ably's SSE uses: { name, data: "<json string>" }.
  const line = `data: ${JSON.stringify({ name: event.type, data: JSON.stringify(event) })}\n\n`;
  for (const res of set) {
    try { res.write(line); } catch { /* closed */ }
  }
};

const streamHandler = (req, res) => {
  const channels = String(req.query.ch || '').split(',').filter(Boolean).slice(0, 10);
  if (!channels.length || !verifyExpiring(`live:${channels.join(',')}:${req.query.exp}`, req.query.exp, req.query.sig)) {
    return res.status(403).json({ success: false, message: 'Live link expired.' });
  }
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders?.();
  res.write('retry: 5000\n\n');
  channels.forEach((c) => {
    if (!subscribers.has(c)) subscribers.set(c, new Set());
    subscribers.get(c).add(res);
  });
  const beat = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, 25000);
  req.on('close', () => {
    clearInterval(beat);
    channels.forEach((c) => {
      const set = subscribers.get(c);
      if (!set) return;
      set.delete(res);
      if (!set.size) subscribers.delete(c);
    });
  });
  return undefined;
};

// ---------- Ably ----------
// This Ably app only accepts identified clients (error 40161), so both sides
// use signed tokens that carry a name: the server publishes as
// "velnox-server", and each page subscribes as a random "viewer-…".

// Ask Ably for a token with these rights, signed with the key (no secret is sent).
const requestToken = async (capability, clientId, ttl) => {
  const [keyName, keySecret] = key().split(':');
  const cap = JSON.stringify(capability);
  const timestamp = Date.now();
  const nonce = crypto.randomBytes(12).toString('hex');
  const text = `${keyName}\n${ttl}\n${cap}\n${clientId}\n${timestamp}\n${nonce}\n`;
  const mac = crypto.createHmac('sha256', keySecret).update(text).digest('base64');
  const res = await fetch(`${ABLY}/keys/${encodeURIComponent(keyName)}/requestToken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyName, ttl, capability: cap, clientId, timestamp, nonce, mac }),
    signal: AbortSignal.timeout(3000)
  });
  if (!res.ok) throw new Error(`Ably token request failed (${res.status})${await ablyDetail(res)}`);
  const body = await res.json();
  return { token: body.token, expires: body.expires || timestamp + ttl };
};

const ablyDetail = async (res) => {
  try { const body = await res.json(); return body?.error ? ` ${body.error.code}: ${body.error.message}` : ''; } catch { return ''; }
};

// The server's own publish token, reused until shortly before it expires.
let serverToken = null;
const publishToken = async () => {
  if (!serverToken || serverToken.expires - Date.now() < 5 * 60 * 1000) {
    serverToken = await requestToken({ 'review:*': ['publish'] }, 'velnox-server', 60 * 60 * 1000);
  }
  return serverToken.token;
};

const ablyPublish = async (channel, event) => {
  const token = await publishToken();
  const res = await fetch(`${ABLY}/channels/${encodeURIComponent(channel)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Buffer.from(token).toString('base64')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: event.type, data: JSON.stringify(event) }),
    signal: AbortSignal.timeout(3000) // never hold a request up for long
  });
  if (!res.ok) {
    if (res.status === 401) serverToken = null; // get a fresh token next time
    throw new Error(`Ably publish failed (${res.status})${await ablyDetail(res)}`);
  }
};

// A short-lived token that may only subscribe to these channels.
const ablyToken = async (channels) => {
  const capability = Object.fromEntries(channels.map((c) => [c, ['subscribe']]));
  const { token } = await requestToken(capability, `viewer-${crypto.randomBytes(6).toString('hex')}`, 60 * 60 * 1000);
  return token;
};

// ---------- Public API ----------

// Tell every open page watching these channels that something changed.
// Never throws: live updates are a nicety, polling covers any miss.
const publish = async (channels, event) => {
  const list = [...new Set(channels.filter(Boolean))];
  if (!list.length) return;
  try {
    if (mode() === 'local') list.forEach((c) => sendLocal(c, event));
    else if (mode() === 'ably') await Promise.all(list.map((c) => ablyPublish(c, event)));
  } catch (err) {
    console.warn('Live update not sent:', err.message);
  }
};

// Owner check: send one test event and report Ably's answer.
const check = async (channel) => {
  const m = mode();
  if (m !== 'ably') return { mode: m, ok: m === 'local', error: m === 'off' ? 'ABLY_API_KEY is not set on this server.' : null };
  const keyName = key().split(':')[0] || '';
  try {
    await ablyPublish(channel, { type: 'check' });
    return { mode: m, ok: true, keyName };
  } catch (err) {
    return { mode: m, ok: false, keyName, error: err.message };
  }
};

// Where the browser should listen: { mode, url } or { mode: 'off' }.
const connectInfo = async (channels) => {
  const m = mode();
  if (m === 'off' || !channels.length) return { mode: 'off' };
  if (m === 'local') {
    const exp = Date.now() + 6 * 3600 * 1000;
    const ch = channels.join(',');
    const sig = sign(`live:${ch}:${exp}`);
    return { mode: 'local', url: `/api/realtime/stream?ch=${encodeURIComponent(ch)}&exp=${exp}&sig=${sig}` };
  }
  const token = await ablyToken(channels);
  return {
    mode: 'ably',
    url: `https://realtime.ably.io/sse?v=1.2&channels=${channels.map(encodeURIComponent).join(',')}&accessToken=${encodeURIComponent(token)}`
  };
};

const channels = {
  item: (id) => `review:item:${id}`,
  project: (id) => `review:project:${id}`,
  // Under review: too, the only names the Ably tokens are asked for.
  task: (id) => `review:task:${id}`
};

module.exports = { mode, publish, check, connectInfo, streamHandler, channels };
