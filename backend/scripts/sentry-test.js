#!/usr/bin/env node
// Sends one test error to Sentry so you can check it arrives.
//   SENTRY_DSN=... npm run sentry:test
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const sentry = require('../src/config/sentry');

if (!sentry.init('api')) {
  console.error('SENTRY_DSN is not set. Add it to backend/.env (or pass it in front of the command) first.');
  process.exit(1);
}
sentry.capture(new Error('Velnox Sentry test error (safe to ignore)'));
sentry.flush(5000).then(() => console.log('Test error sent. It should appear in Sentry within a minute.'));
