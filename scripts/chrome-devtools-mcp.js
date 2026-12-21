#!/usr/bin/env node
/*
 * Starts the Chrome DevTools MCP server (chrome-devtools-mcp) for an agent session; .mcp.json runs it.
 *
 * In a cloud container there is no Chrome and no display, only the Chromium Playwright installed under
 * /opt/pw-browsers: the newest one found there is used, headless, sandbox off, with a profile thrown away on close.
 * Fall back to system Chromium on Linux without Chrome. All sessions use a temporary profile.
 *
 * It is a debugging tool (pages, console, network, performance traces), not a test runner: the suites drive their
 * own browsers through Playwright and do not use it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = '/opt/pw-browsers';
const args = ['--yes', '--ignore-scripts', 'chrome-devtools-mcp@1.17.0',
  '--memoryDebugging', '--isolated', '--no-usage-statistics', '--no-performance-crux'];
try {
  const found = fs.readdirSync(ROOT)
    .filter(d => /^chromium-\d+$/.test(d))
    .sort((a, b) => +b.split('-')[1] - +a.split('-')[1])
    .map(d => ['chrome-linux64', 'chrome-linux'].map(sub => path.join(ROOT, d, sub, 'chrome')).find(f => fs.existsSync(f)))
    .find(Boolean);
  if (found) args.push('--headless', '--executablePath', found, '--chromeArg=--no-sandbox');
} catch (_) { /* not a cloud container: the server finds Chrome itself */ }

if (process.platform === 'linux' && !args.includes('--executablePath') &&
    !fs.existsSync('/opt/google/chrome/chrome') && fs.existsSync('/usr/bin/chromium')) {
  args.push('--executablePath', '/usr/bin/chromium');
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) args.push('--headless');
}

// Windows needs a shell to execute the npm command shim. All arguments are fixed there.
const child = spawn('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' });
child.on('exit', code => process.exit(code === null ? 1 : code));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
