'use strict';

const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {booted} = require('../tests/_render');
const {isSyntheticBuild} = require('./synthetic-export');

// Playwright fulfills the document and same-origin API requests on loopback.
const claudeSite = 'http://127.0.0.1/';

// The page uses a placeholder connection. The caller owns request routing.
async function askFixture(page, build, fixture, timeout, provider = 'gemini') {
  if (!isSyntheticBuild(build)) throw new Error('A marked synthetic build is required.');
  await page.goto(provider === 'claude' ? claudeSite : pathToFileURL(path.resolve(build)).href);
  await booted(page);
  await page.evaluate(({fixture: f, provider}) => {
    REF.length = 0;
    REF.push(...f.notes);
    invalidateIndex();
    AI_GROUNDED = true;
    AI.provider = provider;
    if (provider === 'claude') {
      const model = 'evaluation-model';
      AI.claude = {models: {small: model, tutor: model, deep: model}};
    } else {
      AI.gemini = {key: 'offline-evaluation-placeholder', model: 'evaluation-model'};
    }
    CHATS = {};
    S.screen = 'home';
    // Both callers require a marked synthetic build and route every request.
    // Drive the same consent control as a reader, inside the isolated fixture.
    if (!document.getElementById('shell').classList.contains('ai-open')) toggleAI();
    buildAI();
    fire(f.question);
    document.getElementById('allowApexSharing')?.click();
  }, {fixture, provider});
  await page.waitForFunction(() => !aiBusy, null, {timeout});
}

module.exports = {askFixture, claudeSite};
