const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// Stops the throwaway test Postgres. embedded-postgres force-kills Postgres on
// Windows, which can leave one of its helper processes running and keep
// `npm test` from exiting after the tests pass. So Postgres is first asked to
// shut down properly with its own pg_ctl, which ends every helper, and the
// force-kill is only a fallback.
module.exports = async () => {
  const pg = globalThis.__VELNOX_PG__;
  const info = path.join(os.tmpdir(), 'velnox-test-db.json');
  let dir = null;
  try { ({ dir } = JSON.parse(fs.readFileSync(info, 'utf8'))); } catch { /* no info file */ }

  const child = pg && pg.process;
  if (child && dir) {
    const pgCtl = path.join(path.dirname(child.spawnfile), process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl');
    spawnSync(pgCtl, ['stop', '-D', dir, '-m', 'fast', '-w', '-t', '15'], { stdio: 'ignore' });
  }
  if (pg) {
    await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000).unref())]);
  }
  if (child && child.exitCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
    else { try { process.kill(child.pid, 'SIGKILL'); } catch { /* already gone */ } }
  }
  if (child) { child.removeAllListeners(); child.unref(); }

  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(info, { force: true });
};
