// Local entry point: runs the Express app as a normal server.
// On Vercel, api/index.js serves the same app as a function instead.
const app = require('./app');

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Velnox Backend running on http://localhost:${PORT}`);
});

// On your own computer, also make the smaller video copies in the background
// when FFmpeg is installed (REVIEW_WORKER=off turns this off). In production
// run `npm run worker` on a machine with FFmpeg instead.
if (process.env.REVIEW_WORKER !== 'off') {
  const { startLoop, ffmpegAvailable } = require('./src/services/transcoder');
  const storage = require('./src/services/videoStorage');
  if (storage.mode() !== 'off' && ffmpegAvailable()) {
    startLoop();
    console.log(`🎬 Transcode worker running (storage: ${storage.mode()})`);
  }
}
