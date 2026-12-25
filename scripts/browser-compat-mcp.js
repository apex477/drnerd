#!/usr/bin/env node
/*
 * Starts the browser-compat MCP server (@cyanheads/browser-compat-mcp-server) for an agent session; .mcp.json and .codex/config.toml run it.
 *
 * The server uses a regular expression that Node 22 does not read, so it stopped as it started ("Invalid group") in a
 * cloud container, whose default node is 22. Node 24 (.node-version) reads it. The node running this is used when it is
 * 24 or later, else the newest /opt/node<major> that is; its folder goes first on PATH, because npx runs the node it
 * finds there and not the one that started it. With neither, this says what it needs.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const NEEDS = 24;

/* The folder of the node to use, or null. opt: the names in /opt that hold a bin/npx. */
function nodeFolder(version, execPath, opt) {
  if (parseInt(version, 10) >= NEEDS) return path.dirname(execPath);
  const newest = opt.map(d => +(/^node(\d+)$/.exec(d) || [])[1]).filter(v => v >= NEEDS).sort((a, b) => b - a)[0];
  return newest ? '/opt/node' + newest + '/bin' : null;
}
module.exports = { nodeFolder };

if (require.main === module) {
  let opt = [];
  try { opt = fs.readdirSync('/opt').filter(d => fs.existsSync('/opt/' + d + '/bin/npx')); } catch (_) { /* no /opt */ }
  const folder = nodeFolder(process.versions.node, process.execPath, opt);
  if (!folder) {
    console.error('browser-compat needs Node ' + NEEDS + ' or later (.node-version); this is ' + process.version + '.');
    process.exit(1);
  }
  const env = { ...process.env };
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH') || 'PATH';   // Windows writes it Path
  env[key] = folder + path.delimiter + (env[key] || '');
  // Windows needs a shell to execute the npm command shim. All arguments are fixed there.
  const child = spawn('npx', ['--yes', '--ignore-scripts', '@cyanheads/browser-compat-mcp-server@0.3.2'],
    { stdio: 'inherit', env, shell: process.platform === 'win32' });
  child.on('exit', code => process.exit(code === null ? 1 : code));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
}
