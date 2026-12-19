// Runs before every test file: point the app at the throwaway database.
// These values win over backend/.env (dotenv never overrides set variables).
const fs = require('fs');
const os = require('os');
const path = require('path');

const { url } = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'velnox-test-db.json'), 'utf8'));
if (new URL(url).hostname !== 'localhost') throw new Error('Tests must only run against a local database.');
process.env.DATABASE_URL = url;
process.env.JWT_SECRET = process.env.JWT_SECRET_TEST || 'velnox-test-secret-only-for-local-tests-0123456789';
process.env.NODE_ENV = 'test';
// Keep tests away from outside services.
for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'ABLY_API_KEY', 'BLOB_READ_WRITE_TOKEN', 'SENTRY_DSN']) {
  process.env[k] = '';
}
