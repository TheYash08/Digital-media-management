// Error tracking with Sentry. Off unless SENTRY_DSN is set, so local runs and
// tests send nothing. Request bodies, cookies and auth headers are never sent.
let Sentry = null;

const init = (service) => {
  if (Sentry !== null) return Sentry || null;
  if (!process.env.SENTRY_DSN) { Sentry = false; return null; }
  Sentry = require('@sentry/node');
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0),
    sendDefaultPii: false,
    initialScope: { tags: { service } },
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        // Review and invite links work without signing in: keep them out of reports.
        delete event.request.query_string;
        if (event.request.url) event.request.url = event.request.url.split('?')[0].replace(/(\/(?:review-links|calendar-links|invites\/accept)\/)[^/]+/, '$1…');
        if (event.request.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
          delete event.request.headers['x-review-session'];
        }
      }
      return event;
    }
  });
  return Sentry;
};

// Report an error if Sentry is on; never throws.
const capture = (err, context) => {
  try {
    if (Sentry) Sentry.captureException(err, context ? { extra: context } : undefined);
  } catch { /* reporting must never break the app */ }
};

const flush = async (ms = 2000) => {
  try { if (Sentry) await Sentry.flush(ms); } catch { /* ignore */ }
};

module.exports = { init, capture, flush };
