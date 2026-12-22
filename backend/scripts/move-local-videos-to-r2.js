// Moves review videos that were uploaded on this computer (kept in
// backend/uploads/review) into the R2 bucket, so the live site and clients
// can play them. Their smaller copies and posters go too.
//
//   1. Put the R2_* settings in backend/.env (same values as on Vercel).
//   2. npm run videos:to-r2            (add --dry-run to only list them)
//
// Files are copied, not deleted: once you've checked the live site, you can
// empty backend/uploads/review yourself.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const { pool } = require('../src/db/pool');

const query = (text, params) => pool.query(text, params); // every workspace
const storage = require('../src/services/videoStorage');

const dryRun = process.argv.includes('--dry-run');
const TYPES = { poster: 'image/jpeg' };

(async () => {
  if (storage.mode() !== 'r2') {
    console.error('R2 is not set up in backend/.env. Add R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET first.');
    process.exit(1);
  }
  const { rows: assets } = await query(
    "SELECT * FROM review_assets WHERE status = 'ready' AND storage_mode = 'local' ORDER BY created_at"
  );
  if (!assets.length) { console.log('Nothing to move: no videos are stored only on a computer.'); return; }

  let moved = 0;
  for (const a of assets) {
    const file = storage.localPath(a.storage_key);
    if (!fs.existsSync(file)) {
      console.log(`- ${a.name} (${a.id}): not on this computer, skipped. It was uploaded from another one.`);
      continue;
    }
    const { rows: copies } = await query(
      "SELECT * FROM review_renditions WHERE asset_id = $1 AND status = 'ready'", [a.id]
    );
    console.log(`- ${a.name}: original + ${copies.length} cop${copies.length === 1 ? 'y' : 'ies'}${dryRun ? ' (dry run)' : ''}`);
    if (dryRun) continue;

    await storage.putFile(a.storage_key, file, a.mime_type);
    for (const c of copies) {
      const key = storage.renditionKey(a.storage_key, c.kind);
      const local = storage.localPath(key);
      if (fs.existsSync(local)) {
        await storage.putFile(key, local, TYPES[c.kind] || 'video/mp4');
        await query("UPDATE review_renditions SET storage_mode = 'r2' WHERE id = $1", [c.id]);
      } else {
        // Copy missing here: let a worker make it again from the original in R2.
        await query("UPDATE review_renditions SET storage_mode = 'r2', status = 'queued', attempts = 0 WHERE id = $1", [c.id]);
      }
    }
    // Copies that never finished locally get redone from R2.
    await query(
      "UPDATE review_renditions SET storage_mode = 'r2', status = 'queued', attempts = 0 WHERE asset_id = $1 AND status <> 'ready'", [a.id]
    );
    await query("UPDATE review_assets SET storage_mode = 'r2' WHERE id = $1", [a.id]);
    moved += 1;
  }
  console.log(dryRun ? 'Dry run finished.' : `Moved ${moved} video${moved === 1 ? '' : 's'} to R2.`);
})()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => pool.end());
