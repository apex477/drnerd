'use strict';

const { gzipSync } = require('node:zlib');

// Match the independent transfer check in tests/verify-pwa.js. Only the
// revision and byte counts belong in a comparison between two builds.
function shellReport(commit, index, app) {
  const indexBytes = gzipSync(index, { level: 6 }).length;
  const appBytes = gzipSync(app, { level: 6 }).length;
  return {
    commit: typeof commit === 'string' && /^[0-9a-f]{7,40}(?:-dirty)?$/.test(commit) ? commit : 'unknown',
    indexBytes, appBytes, totalBytes: indexBytes + appBytes
  };
}

module.exports = { shellReport };
