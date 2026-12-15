'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Only the standalone registry resumes. The gate rebuilds and tests dist each time.
function fingerprint(root, source, build) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain')) throw Object.assign(new Error('Resume requires a clean worktree'), { code: 'DIRTY_RELEASE' });
  const pw = require('playwright');
  const browsers = [pw.chromium, pw.webkit].map(browser => {
    const file = browser.executablePath();
    return [file, digest(fs.readFileSync(file))];
  });
  return digest(JSON.stringify([git('rev-parse', 'HEAD'), process.version, process.platform,
    process.arch, require('playwright/package.json').version, browsers,
    digest(fs.readFileSync(source)), digest(fs.readFileSync(build))]));
}

function progress(dir, engine, key) {
  if (!/^[a-f0-9]{64}$/.test(key) || !['chromium', 'webkit'].includes(engine)) {
    throw new Error('Invalid release checkpoint identity');
  }
  const file = path.join(dir, 'release-progress-' + engine + '.json');
  const passes = new Map();
  if (fs.existsSync(file)) {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.checksum !== digest(JSON.stringify([saved.key, engine, saved.rows]))) {
      throw new Error('Damaged release checkpoint');
    }
    if (saved.key === key) {
      for (const [name, date] of saved.rows) passes.set(name, date);
    }
  }
  return {
    previous: name => passes.get(name),
    save(name) {
      passes.set(name, new Date().toISOString());
      const rows = [...passes];
      const checksum = digest(JSON.stringify([key, engine, rows]));
      const temp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(temp, JSON.stringify({ key, rows, checksum }));
      fs.renameSync(temp, file);
    },
    clear() { fs.rmSync(file, { force: true }); },
  };
}
module.exports = { fingerprint, progress };
