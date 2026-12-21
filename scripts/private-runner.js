'use strict';

// Manual, dedicated runner only. Never echo filesystem errors: even the
// path of an unreadable reference can identify its subject.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function privateRun(root, env, run = spawnSync, log = console.log) {
  const content = path.join(root, 'content');
  const names = ['refs', 'refs-images'];
  const owned = [];
  let phase = 'checking the clean checkout';
  const checkContent = () => {
    const parent = fs.lstatSync(content, { throwIfNoEntry: false });
    if (parent && !parent.isDirectory()) throw new Error();
    for (const name of names) {
      if (fs.lstatSync(path.join(content, name), { throwIfNoEntry: false })) throw new Error();
    }
  };
  function command(file, args, childEnv) {
    const result = run(file, args, {
      cwd: root, env: childEnv, stdio: 'inherit',
      // npm.cmd needs the Windows shell. Only fixed flags go through it.
      shell: process.platform === 'win32' && file === 'npm'
    });
    return result.status ?? 1;
  }
  try {
    checkContent();
    const installEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^SYSTOLE_/i.test(key)));
    phase = 'installing locked dependencies';
    const npm = command('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], installEnv);
    if (npm) return npm;
    phase = 'installing browsers';
    const browsers = command(process.execPath, ['node_modules/playwright/cli.js', 'install', 'chromium', 'webkit'], installEnv);
    if (browsers) return browsers;

    phase = 'checking SYSTOLE_SOURCE and SYSTOLE_REFS';
    const source = env.SYSTOLE_SOURCE, refs = env.SYSTOLE_REFS;
    if (!source || !refs || !path.isAbsolute(source) || !path.isAbsolute(refs) ||
        !fs.statSync(source).isFile() || !fs.statSync(refs).isDirectory()) throw new Error();
    checkContent();
    fs.mkdirSync(content, { recursive: true });
    try {
      for (const name of names) {
        phase = 'staging ' + name;
        const dest = path.join(content, name);
        fs.mkdirSync(dest, { mode: 0o700 });
        owned.push(dest);
        let count = 0;
        const from = path.join(refs, name);
        if (!fs.lstatSync(from).isDirectory()) throw new Error();
        const options = {
          recursive: true, force: false, errorOnExist: true,
          filter(file) {
            const info = fs.lstatSync(file);
            if (info.isDirectory()) return true;
            if (!info.isFile()) throw new Error();
            if (name === 'refs-images' || file.endsWith('.md')) count++;
            return true;
          }
        };
        for (const entry of fs.readdirSync(from)) {
          fs.cpSync(path.join(from, entry), path.join(dest, entry), options);
        }
        if (!count) throw new Error();
        log(name + ' staged: ' + count + ' files');
      }
      phase = 'running release-check';
      return command(process.execPath, ['scripts/release-check.js', source], env);
    } finally {
      let failed = false;
      for (const dir of owned) {
        try {
          if (!fs.lstatSync(content).isDirectory()) throw new Error();
          fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        } catch (_) { failed = true; }
      }
      if (failed) {
        phase = 'removing staged references';
        throw new Error();
      }
    }
  } catch (_) {
    log('Private check failed while ' + phase + '. Check the runner locally.');
    return 1;
  }
}

module.exports = privateRun;
if (require.main === module) process.exitCode = privateRun(path.resolve(__dirname, '..'), process.env);
