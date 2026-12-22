// The transcode worker: turns each uploaded version into smaller copies
// (1080p / 720p / 540p, H.264 MP4 with fast-start) plus a poster frame, so
// clients can download a lighter file and grids load a still image.
//
// Jobs are rows in review_renditions. Run it as its own process
// (`npm run worker`, see worker.js and backend/Dockerfile) on any machine with
// FFmpeg, or let the local API server run it in the background.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const reviewDb = require('./reviewDb');
const storage = require('./videoStorage');
const realtime = require('./realtime');
const { asSystem } = require('../db/pool');

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const JOB_TIMEOUT_MS = 2 * 3600 * 1000;
const MAX_ATTEMPTS = 3;

const ffmpegAvailable = () => {
  try {
    return spawnSync(FFMPEG, ['-version'], { stdio: 'ignore', timeout: 10000 }).status === 0;
  } catch {
    return false;
  }
};

const run = (args) => new Promise((resolve, reject) => {
  const child = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  const timer = setTimeout(() => child.kill('SIGKILL'), JOB_TIMEOUT_MS);
  child.on('error', (e) => { clearTimeout(timer); reject(e); });
  child.on('close', (code) => {
    clearTimeout(timer);
    if (code === 0) resolve();
    else reject(new Error(err.trim().split('\n').pop() || `ffmpeg exited with ${code}`));
  });
});

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// Output size for a copy whose short side is `short` pixels.
const sizeFor = (asset, short) => {
  const w = asset.width || 1920;
  const h = asset.height || 1080;
  return h > w ? { width: short, height: even((short * h) / w) } : { width: even((short * w) / h), height: short };
};

const makeCopy = async (asset, src, kind, out) => {
  if (kind === 'poster') {
    const at = Math.min(1, (asset.durationMs || 2000) / 2000);
    await run(['-ss', at.toFixed(2), '-i', src, '-frames:v', '1', '-vf', "scale='min(960,iw)':-2", '-q:v', '4', out]);
    return { contentType: 'image/jpeg', width: null, height: null };
  }
  const short = parseInt(kind, 10);
  const { width, height } = sizeFor(asset, short);
  await run([
    '-i', src,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', `scale=${width}:${height}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', short >= 1080 ? '22' : '23', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    out
  ]);
  return { contentType: 'video/mp4', width, height };
};

// Which copies a version should get: sizes below its short side, plus a poster.
const kindsFor = (asset) => {
  const short = Math.min(asset.width || 99999, asset.height || 99999);
  return [...['1080p', '720p', '540p'].filter((k) => parseInt(k, 10) < short), 'poster'];
};

// Catch up on versions uploaded before copies existed. Only queues the ones
// whose file this worker can actually reach (its own R2 bucket or disk).
const backfill = (opts) => asSystem(() => backfillAll(opts));
const backfillAll = async ({ log = console.log } = {}) => {
  const assets = await reviewDb.assetsWithoutRenditions(50);
  let queued = 0;
  for (const a of assets) {
    try {
      const size = await storage.storedSize(a.storageKey);
      if (!size) continue;
    } catch {
      continue; // stored somewhere this worker can't see
    }
    await reviewDb.queueRenditions(a.id, kindsFor(a), storage.mode());
    queued += 1;
  }
  if (queued) log(`[transcode] queued copies for ${queued} older version${queued === 1 ? '' : 's'}`);
  return queued;
};

// Process one version's waiting copies. Returns false when there was nothing to do.
// The worker serves every workspace.
const runOnce = (opts) => asSystem(() => runNext(opts));
const runNext = async ({ log = console.log } = {}) => {
  const job = await reviewDb.claimRenditionJob(storage.mode());
  if (!job) return false;
  const { asset, renditions } = job;
  if (!asset || asset.status !== 'ready') {
    for (const r of renditions) await reviewDb.finishRendition(r.id, { status: 'failed', error: 'Version no longer exists.' });
    return true;
  }
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'velnox-'));
  try {
    const src = await storage.sourceFor(asset.storageKey);
    // Poster first: it's quick and makes grids look right straight away.
    const ordered = [...renditions].sort((a, b) => (a.kind === 'poster' ? -1 : b.kind === 'poster' ? 1 : 0));
    for (const r of ordered) {
      const out = path.join(dir, r.kind === 'poster' ? 'poster.jpg' : `${r.kind}.mp4`);
      const started = Date.now();
      try {
        const meta = await makeCopy(asset, src, r.kind, out);
        const size = await storage.putFile(storage.renditionKey(asset.storageKey, r.kind), out, meta.contentType);
        await reviewDb.finishRendition(r.id, { status: 'ready', size, width: meta.width, height: meta.height });
        log(`[transcode] ${asset.id} ${r.kind} ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);
      } catch (err) {
        const status = r.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued';
        await reviewDb.finishRendition(r.id, { status, error: err.message });
        log(`[transcode] ${asset.id} ${r.kind} ${status === 'failed' ? 'failed' : 'will retry'}: ${err.message}`);
      } finally {
        await fs.promises.rm(out, { force: true });
      }
    }
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
  const item = asset.itemId ? await reviewDb.getItem(asset.itemId) : null;
  if (item) {
    await realtime.publish([realtime.channels.item(item.id), realtime.channels.project(item.projectId)],
      { type: 'renditions', itemId: item.id, projectId: item.projectId });
  }
  return true;
};

// Keep working through the queue; check again every `idleMs` when it's empty.
const startLoop = ({ idleMs = 15000, log = console.log } = {}) => {
  let stopped = false;
  let lastBackfill = 0;
  const loop = async () => {
    while (!stopped) {
      if (Date.now() - lastBackfill > 10 * 60 * 1000) {
        lastBackfill = Date.now();
        await backfill({ log }).catch((err) => log(`[transcode] catch-up failed: ${err.message}`));
      }
      let did = false;
      try {
        did = await runOnce({ log });
      } catch (err) {
        log(`[transcode] ${err.message}`);
      }
      if (!did) await new Promise((r) => setTimeout(r, idleMs));
    }
  };
  loop();
  return () => { stopped = true; };
};

module.exports = { runOnce, startLoop, backfill, kindsFor, ffmpegAvailable };
