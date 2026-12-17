#!/usr/bin/env node
/* PR review images, always assembled from the same synthetic export.
   Run from the repository root after the public CI synthetic build. */
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { launch } = require('../tests/_engine');
const { booted, onScreen, quiet, settled } = require('../tests/_render');
const { isSyntheticBuild } = require('../scripts/synthetic-export');

async function capture(browser, stage, file, shape, width, height, theme) {
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    colorScheme: theme, reducedMotion: 'reduce',
  });
  await page.goto(pathToFileURL(file).href);
  await booted(page);
  await page.evaluate(() => Store.ready());
  await page.evaluate(mode => {
    setTheme(mode === 'dark' ? 'midnight' : 'daylight');
    updateDisplaySetting('pencil', 'on');
    setReadWidth(0);
    const q = POOL.find(item => !item.bad && item.o.length >= 4 && !item.imgopt && !item.img);
    NOTES[q.id] = [
      { id: 'n1', color: 'blue', x: .06, y: .1, text: 'Review on rounds', folded: true },
      { id: 'n2', color: '', x: 1.017, y: .06, text: 'Check rhythm', ink: [
        [12,53,25,53,29,49,34,56,39,27,43,67,48,53,58,53,65,44,72,53,83,53,87,48,92,56,97,27,102,67,107,53,118,53,124,44,132,53,149,53],
        [13,76,50,74,87,75,130,74],
      ] },
    ];
    startAdhocQuiz([q], null);
  }, theme);
  await onScreen(page, 'quiz', { marker: '.q-card' });
  await quiet(page);
  await page.evaluate(() => { railMin(false); railAction('pen'); });
  for (const layout of ['reading', 'split']) {
    if (layout === 'split') {
      await page.evaluate(() => { updateDisplaySetting('layout', 'split'); selectOpt(currentQ().ci); });
      await settled(page, () => !!document.querySelector('.reading-split .reveal-card'), { label: 'split explanation' });
      await page.evaluate(() => { window.scrollTo(0, 0); document.getElementById('app').scrollTop = 0; });
    }
    await quiet(page);
    const name = [shape, theme, layout, stage].join('-') + '.png';
    await page.screenshot({ path: path.join('build', 'annotation-review', name), animations: 'disabled' });
  }
  await page.close();
}

(async () => {
  const browser = await launch();
  try {
    for (const [stage, file] of [['before', 'build/annotation-base.html'], ['after', 'build/synthetic/systole.html']]) {
      if (!isSyntheticBuild(file)) throw new Error('Review captures require a synthetic build');
      for (const [shape, width, height] of [['landscape', 1366, 1024], ['portrait', 1024, 1366]]) {
        for (const theme of ['light', 'dark']) await capture(browser, stage, file, shape, width, height, theme);
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
