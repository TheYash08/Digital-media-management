const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const sentry = require('./src/config/sentry');
sentry.init('api');

const authRoutes = require('./src/routes/auth.routes');
const tasksRoutes = require('./src/routes/tasks.routes');
const usersRoutes = require('./src/routes/users.routes');
const notificationsRoutes = require('./src/routes/notifications.routes');
const analyticsRoutes = require('./src/routes/analytics.routes');
const clientsRoutes = require('./src/routes/clients.routes');
const filesRoutes = require('./src/routes/files.routes');
const reviewRoutes = require('./src/routes/reviews.routes');
const invitesRoutes = require('./src/routes/invites.routes');

const app = express();
app.disable('x-powered-by');

// On Vercel the app sits behind Vercel's proxy; trust it so req.ip is the
// real client address (the login rate limiter keys on it).
if (process.env.VERCEL) app.set('trust proxy', 1);

// Middleware
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  // Requests with no Origin header (same-origin, curl, server-to-server) are allowed;
  // browsers on any other site get no CORS headers and are blocked.
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin))
}));
app.use(express.json({ limit: '4mb' })); // files are sent as raw bytes, not JSON

// Request logger for API calls. Links that work without signing in (review and
// invite links, profile photos) and everything after "?" (signatures, one-time codes) stay out.
const loggable = (url) => url.split('?')[0].replace(/^(\/api\/(?:review-links|calendar-links|invites\/accept|avatars)\/)[^/]+/, '$1…');
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${loggable(req.url)}`);
  next();
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/avatars', require('./src/routes/avatars.routes'));
app.use('/api/tasks', tasksRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/invites', invitesRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/clients', clientsRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/attendance', require('./src/routes/attendance.routes'));
app.use('/api/leave', require('./src/routes/leave.routes'));
app.use('/api/payroll', require('./src/routes/payroll.routes'));
app.use('/api/billing', require('./src/routes/billing.routes'));
app.use('/api/expenses', require('./src/routes/expenses.routes'));
app.use('/api/integrations', require('./src/routes/integrations.routes'));
app.use('/api/storage', require('./src/routes/storage.routes'));
const calendarRoutes = require('./src/routes/calendar.routes');
app.use('/api/calendar', calendarRoutes.team);
app.use('/api/calendar-links/:token', calendarRoutes.client);
app.use('/api/reviews', reviewRoutes.team);
app.use('/api/review-links/:token', reviewRoutes.client);
app.use('/api/review-media', reviewRoutes.media);
app.get('/api/realtime/stream', require('./src/services/realtime').streamHandler);

// Health Check
app.get('/api/health', async (req, res) => {
  // ?db=1 also runs a trivial query, which wakes a paused Neon database.
  if (req.query.db) {
    try {
      await require('./src/db/pool').pool.query('SELECT 1');
    } catch (err) {
      return res.status(503).json({ status: 'database-unavailable' });
    }
  }
  // ?backup=1 is for the uptime monitor: it fails when the nightly copy of the
  // database hasn't been made for a day and a half.
  if (req.query.backup) {
    const { state, last } = await require('./src/services/backup').health().catch(() => ({ state: 'unknown', last: null }));
    return res.status(['ok', 'off'].includes(state) ? 200 : 503).json({ status: `backup-${state}`, last });
  }
  return res.json({
    status: 'online',
    appName: 'Velnox API',
    timestamp: new Date().toISOString()
  });
});

// 404 handler for API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  // Body too big (e.g. an upload over the limit) or unreadable JSON: the client's fault, say so.
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: 'That file or request is too large. The limit for uploads is 4 MB.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'The request body could not be read.' });
  }
  console.error('Server error:', err);
  sentry.capture(err, { method: req.method, path: loggable(req.originalUrl) });
  const reply = () => res.status(500).json({
    success: false,
    message: 'Internal server error occurred.',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
  // Vercel freezes the function as soon as it replies, so send the error
  // report first (at most 2 s; flush does nothing when Sentry is off).
  if (process.env.VERCEL) sentry.flush(2000).finally(reply);
  else reply();
});

module.exports = app;
