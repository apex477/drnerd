'use strict';
const fs = require('fs');
const path = require('path');

/* A renderer can exit after writing only the first icon. Report only the
   process status and declared paths, never child output or directory entries. */
function checkIcons(dist, icons, result) {
  if (result.status !== 0) {
    const reason = result.signal || result.error?.code || 'exit ' + result.status;
    throw new Error('icon renderer failed (' + reason + ')');
  }
  for (const { src } of icons) {
    const file = fs.lstatSync(path.join(dist, src), { throwIfNoEntry: false });
    if (!file?.isFile() || !file.size) throw new Error('missing or empty icon: ' + src);
  }
}
module.exports = { checkIcons };
