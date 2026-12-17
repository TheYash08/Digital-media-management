// Transcode worker: makes 1080p / 720p / 540p copies and poster frames for
// review videos. Run it on any always-on machine with FFmpeg:
//
//   npm run worker
//
// It needs the same DATABASE_URL and R2_* settings as the API (and
// ABLY_API_KEY if you use live updates). See Dockerfile.worker.
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const { startLoop, ffmpegAvailable } = require('./src/services/transcoder');
const storage = require('./src/services/videoStorage');

if (!ffmpegAvailable()) {
  console.error('FFmpeg was not found. Install it, or set FFMPEG_PATH to the ffmpeg binary.');
  process.exit(1);
}
if (storage.mode() === 'off') {
  console.error('Video storage is not configured (set the R2_* variables).');
  process.exit(1);
}
console.log(`Transcode worker started (storage: ${storage.mode()}).`);
const stop = startLoop();
const quit = () => { console.log('Stopping after the current file…'); stop(); setTimeout(() => process.exit(0), 1000); };
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
