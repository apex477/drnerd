'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const android = path.join(root, 'android');
const template = path.join(android, 'twa-manifest.json');
const dist = path.join(root, 'build/public/dist');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const json = data => JSON.stringify(data, null, 2) + '\n';

function checkPackage(id) {
  if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(id))
    throw new Error('Set a valid Android packageId in android/twa-manifest.json');
  return id;
}

function statements(packageId, value) {
  const fingerprints = value.split(',').map(s => s.trim().toUpperCase());
  if (!fingerprints.every(s => /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s)))
    throw new Error('SYSTOLE_ANDROID_SHA256 requires comma-separated SHA-256 fingerprints of 32 colon-separated hex bytes each');
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: checkPackage(packageId),
      sha256_cert_fingerprints: fingerprints
    }
  }];
}

function writeAssetLinks(directory) {
  const value = process.env.SYSTOLE_ANDROID_SHA256;
  const file = path.join(directory, '.well-known', 'assetlinks.json');
  if (value === undefined) {
    console.log('SYSTOLE_ANDROID_SHA256 unset, omitting .well-known/assetlinks.json');
    return;
  }
  const data = statements(read(template).packageId, value);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, json(data));
  // Pages serves this static resource directly. Keep the site-wide CSP intact.
  fs.appendFileSync(path.join(directory, '_headers'), '\n/.well-known/assetlinks.json\n  Content-Type: application/json\n');
}

function twaManifest(web, host, packageId) {
  if (!host || host.length > 253 || !host.includes('.') ||
      !host.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s)))
    throw new Error('Set SYSTOLE_PUBLIC_HOST to the public DNS name without a scheme, port or path');
  const webManifestUrl = 'https://' + host + '/manifest.webmanifest';
  const resolve = src => new URL(src, webManifestUrl);
  const start = resolve(web.start_url);
  if (start.origin !== resolve('.').origin) throw new Error('Expected a same-origin start URL');
  function icon(purpose) {
    const matches = web.icons.filter(i => (i.purpose || 'any').split(/\s+/).includes(purpose));
    const best = matches.sort((a, b) => parseInt(b.sizes, 10) - parseInt(a.sizes, 10))[0];
    if (!best) throw new Error('Missing ' + purpose + ' launcher icon');
    return resolve(best.src).href;
  }
  return {
    packageId: checkPackage(packageId), host, name: web.name, launcherName: web.short_name,
    display: web.display, orientation: web.orientation,
    themeColor: web.theme_color, themeColorDark: web.theme_color,
    navigationColor: web.background_color, backgroundColor: web.background_color,
    startUrl: start.pathname + start.search + start.hash,
    iconUrl: icon('any'), maskableIconUrl: icon('maskable'),
    webManifestUrl, fullScopeUrl: resolve(web.scope).href,
    enableNotifications: false, splashScreenFadeOutDuration: 300,
    appVersion: '1', appVersionCode: 1
  };
}

function generate(refresh) {
  const host = process.env.SYSTOLE_PUBLIC_HOST?.toLowerCase();
  if (!host) throw new Error('Set SYSTOLE_PUBLIC_HOST before generating the Android manifest');
  const id = fs.existsSync(template) ? read(template).packageId : 'com.systole.app';
  const manifest = twaManifest(read(path.join(dist, 'manifest.webmanifest')), host, id);
  const file = refresh ? template : path.join(android, 'build/twa-manifest.json');
  if (refresh) {
    for (const key of ['iconUrl', 'maskableIconUrl', 'webManifestUrl', 'fullScopeUrl'])
      manifest[key] = manifest[key].replace('https://' + host + '/', 'https://${SYSTOLE_PUBLIC_HOST}/');
    manifest.host = '${SYSTOLE_PUBLIC_HOST}';
  }
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, json(manifest), {flag: refresh ? 'w' : 'wx'});
  console.log('Wrote ' + path.relative(root, file));
}

module.exports = {statements, writeAssetLinks, twaManifest};
if (require.main === module) {
  try {
    if (process.argv.length === 2) generate(false);
    else if (process.argv.length === 3 && process.argv[2] === '--template') generate(true);
    else throw new Error('usage: node scripts/assetlinks.js [--template]');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
