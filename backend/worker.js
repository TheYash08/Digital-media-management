// Transcode worker: makes 1080p / 720p / 540p copies and poster frames for
// review videos. Run it on any always-on machine with FFmpeg:
//
//   npm run worker
//
// It needs the same DATABASE_URL and R2_* settings as the API
// (and ABLY_API_KEY if you use live updates). On Railway it builds from the
// Dockerfile (repo root or backend/), which includes FFmpeg.
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

// Check the settings before loading anything that needs them, so a missing
// one shows up as a clear message instead of a stack trace.
const REQUIRED = ['DATABASE_URL', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];
const missing = REQUIRED.filter((k) => !process.env[k] || !String(process.env[k]).trim());
if (missing.length) {
  console.error(`Transcode worker can't start. Missing settings: ${missing.join(', ')}.`);
  console.error('Add them as variables on this service (copy the values from Vercel), then redeploy.');
  // Wait before exiting so the host doesn't restart it in a tight loop.
  setTimeout(() => process.exit(1), 60 * 1000);
  return;
}

const sentry = require('./src/config/sentry');
sentry.init('worker');
const { startLoop, ffmpegAvailable } = require('./src/services/transcoder');
const storage = require('./src/services/videoStorage');

if (!ffmpegAvailable()) {
  console.error('FFmpeg was not found. Build with the Dockerfile (it installs FFmpeg), or set FFMPEG_PATH.');
  setTimeout(() => process.exit(1), 60 * 1000);
  return;
}
console.log(`Transcode worker started (storage: ${storage.mode()}${process.env.ABLY_API_KEY ? ', live updates: Ably' : ''}).`);
const stop = startLoop({
  log: (msg) => {
    console.log(msg);
    if (/failed/.test(msg)) sentry.capture(new Error(msg));
  }
});
const quit = () => { console.log('Stopping after the current file…'); stop(); setTimeout(() => process.exit(0), 1000); };
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
