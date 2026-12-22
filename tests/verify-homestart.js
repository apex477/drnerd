'use strict';
/*
 * What the day starts with on Home, in the real app.
 *
 *   node tests/verify-homestart.js <build.html | URL>
 *
 * WHAT IT HOLDS THE APP TO:
 *   · the question of the day is a question answered: a miss tapped on Home is one row of the review log, wrong, with the
 *     option chosen, and no confidence or time borrowed from the quiz before it; it makes the question's first card as a
 *     miss, puts it on the missed list, and counts once in the day and in the score the header shows;
 *   · Read the explanation shows the explanation: the question opens answered as it was on Home, its options closed, and
 *     nothing is recorded again; the reason for the miss is written on the row Home made;
 *   · the keyboard is not lost when an answer redraws the card;
 *   · an option of yesterday's card is no answer to today's question; and Home, left open overnight and seen again, is
 *     today's: the day, what is due and the question.
 * The rules behind these are held without a browser by verify-dailyq-pure, verify-quiz-pure and verify-shared-pure; this
 * is the reader's way through them, on an invented bank.
 */
const path = require('path');
const { launch } = require('./_engine');
const { booted, settled, quiet } = require('./_render');
const { onDeath, watch } = require('./_deathnote');
const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-homestart.js <build.html | URL>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);
let passed = 0, failed = 0, section = 'startup';
const errors = [], events = [];
onDeath(() => ({ section, checks: passed + failed, errors, events }));
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };
const J = x => JSON.stringify(x);

(async () => {
  const browser = await launch();
  const page = watch(await browser.newPage({ viewport: { width: 1180, height: 820 } }), events, 'homestart', errors);
  page.setDefaultNavigationTimeout(200000);
  await page.goto(URL); await booted(page); await quiet(page);

  /* Home as a reader who has been here before finds it: the welcome dismissed. */
  const home = async label => {
    await page.evaluate(() => { try { localStorage.setItem('accsap12.welcomed', '1'); } catch (_) {} homePage = 0; goHome(); });
    await settled(page, () => S.screen === 'home' && !window.__vtLive && !!document.querySelector('#app[data-screen="home"] #dailyQ'), { label });
    await quiet(page);
  };
  /* What the record holds of the question of the day. */
  const record = id => page.evaluate(id => ({ rows: LOG.filter(r => r.q === id).map(r => ({ ok: r.ok, pick: r.pick, cf: r.cf, ms: r.ms, m: r.m, why: r.why })),
    card: S.srs[id] ? { due: S.srs[id].due, reps: S.srs[id].reps } : null, missed: S.missed.has(id), day: S.daily[todayISO()] || null,
    score: (document.querySelector('#navbar .score-pill') || { getAttribute: () => null }).getAttribute('aria-label') }), id);

  try {
    head('the question of the day is a question answered');
    /* The quiz before it: one question answered right and Certain, so the page holds a confidence and a time that are not
       this question's. It is not the day's own question. */
    const day = await page.evaluate(() => dailyNow().id);
    await page.evaluate(id => startAdhocQuiz([POOL.find(q => q.id !== id && !q.img)], null), day);
    await settled(page, () => S.screen === 'quiz' && !window.__vtLive && !!document.querySelector('.cf-chip[data-cf="3"]'), { label: 'a question before Home' });
    await page.locator('.cf-chip[data-cf="3"]').click();
    await page.evaluate(() => selectOpt(S.questions[0].ci));
    await home('Home after a quiz');
    const before = await record(day);
    ok('before it is answered nothing is recorded of it (precondition), and the card offers no second place to answer it',
       before.rows.length === 0 && !before.card && !before.missed && await page.locator('#dailyQ [data-action="dailyOpen"]').count() === 0, J(before));
    const wrong = await page.evaluate(() => { const q = dailyNow(); return q.ci === 0 ? 1 : 0; });
    await page.locator(`#dailyQ .dq-opt[data-opt="${wrong}"]`).click();
    await settled(page, () => !!document.querySelector('#dailyQ .dq-verdict'), { label: 'the verdict on the card' });
    const missed = await record(day), tomorrow = await page.evaluate(() => FSRS.addDays(todayISO(), 1));
    ok('a miss on Home is one row of the review log: wrong, the option chosen, and no confidence or time that is another question\'s',
       J(missed.rows) === J([{ ok: 0, pick: wrong, cf: null, ms: null, m: 'practice', why: null }]), J(missed.rows));
    ok('it makes the question\'s first card, as a miss: back tomorrow, and on the missed list', !!missed.card && missed.card.due === tomorrow && missed.card.reps === 0 && missed.missed, J([missed.card, missed.missed]));
    ok('and counts once: in the day\'s answers, and in the score the header shows', !!missed.day && missed.day.a === (before.day ? before.day.a : 0) + 1 && missed.day.c === (before.day ? before.day.c : 0)
       && /: 1 of 2 correct/.test(String(missed.score)) && /: 1 of 1 correct/.test(String(before.score)), J([before.day, missed.day, before.score, missed.score]));

    head('Read the explanation shows the explanation');
    await page.locator('#dailyQ [data-action="dailyOpen"]').click();
    await settled(page, () => S.screen === 'quiz' && !window.__vtLive && !!document.querySelector('.q-card'), { label: 'the question opened from Home' });
    await quiet(page);
    const open = await page.evaluate(id => { const r = document.querySelector('.reveal-card .exp-text'), o = [...document.querySelectorAll('.opt')];
      return { is: S.questions[0].id === id, reveal: r ? Math.round(r.getBoundingClientRect().height) : 0, closed: o.length > 1 && o.every(b => b.disabled), chosen: o.findIndex(b => b.classList.contains('wrong')) }; }, day);
    ok('the question opens as it was answered: its explanation on the screen, its options closed, the one chosen marked', open.is && open.reveal > 0 && open.closed && open.chosen === wrong, J(open));
    ok('and it is not recorded again', J((await record(day)).rows) === J(missed.rows));
    await page.locator('.miss-chip[data-why="gap"]').click();
    ok('the reason given for the miss is written on the row Home made', await page.evaluate(id => LOG.filter(r => r.q === id).map(r => r.why).join(), day) === 'gap');
    await home('Home again');
    const again = await page.evaluate(() => ({ verdict: !!document.querySelector('#dailyQ .dq-verdict.no'), open: !!document.querySelector('#dailyQ [data-action="dailyOpen"]'), closed: [...document.querySelectorAll('#dailyQ .dq-opt')].every(b => b.disabled) }));
    ok('back on Home the card keeps its answer, closed', again.verdict && again.open && again.closed, J(again));

    head('the keyboard stays on the card');
    await page.locator('#dailyQ .dq-another').focus(); await page.keyboard.press('Enter');
    await settled(page, () => !document.querySelector('#dailyQ .dq-verdict'), { label: 'another question' });
    const onAnother = await page.evaluate(() => !!document.activeElement && document.activeElement.classList.contains('dq-another'));
    await page.locator('#dailyQ .dq-opt').first().focus(); await page.keyboard.press('Enter');
    await settled(page, () => !!document.querySelector('#dailyQ .dq-verdict'), { label: 'an answer by the keyboard' });
    const onOpen = await page.evaluate(() => !!document.activeElement && document.activeElement.classList.contains('dq-open'));
    ok('Another keeps it on Another, and an answer moves it to the explanation, not to the page', onAnother && onOpen, J([onAnother, onOpen]));

    head('a new day');
    /* The day after, by the page's own todayISO(), with one card falling due on it, and Home still showing the day before. */
    await page.evaluate(() => { window.__real = todayISO; localStorage.removeItem(DAILYQ_KEY); dailyRec = DailyQ.clean(null); });
    await home('Home the evening before');
    const eve = await page.evaluate(() => { const first = __real(); let n = 1; while (n < 60 && DailyQ.pick(dailyList(), FSRS.addDays(first, n)).id === dailyNow().id) n++;
      return { n, shown: dailyNow().id, next: DailyQ.pick(dailyList(), FSRS.addDays(first, n)).id, day: document.getElementById('app').dataset.day === first, due: dueQuestions().length }; });
    await page.evaluate(n => { todayISO = () => FSRS.addDays(__real(), n); }, eve.n);
    const rows = await page.evaluate(() => LOG.length), dueNow = await page.evaluate(() => dueQuestions().length);
    await page.locator('#dailyQ .dq-opt').first().click(); await quiet(page);
    const tapped = await page.evaluate(() => ({ stem: (document.querySelector('#dailyQ .dq-opt') || { dataset: {} }).dataset.qid, verdict: !!document.querySelector('#dailyQ .dq-verdict'), picked: dailyRec.picked, rows: LOG.length }));
    ok('an option of yesterday\'s question is no answer to today\'s: nothing is kept or recorded, and today\'s question is put up',
       eve.day && eve.shown !== eve.next && tapped.rows === rows && tapped.picked === null && !tapped.verdict && tapped.stem === eve.next, J({ eve, tapped }));
    const seen = async v => page.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    const said = () => page.evaluate(() => ({ day: document.getElementById('app').dataset.day === todayISO(), door: ((document.querySelector('.home-door-mastery .hm-stats') || { textContent: '' }).textContent.match(/(\d+) due/) || [])[1], due: String(dueQuestions().length) }));
    const stale = await said();
    await seen('hidden'); await seen('visible');
    await settled(page, () => !window.__vtLive && !!document.querySelector('#homePage0 .hero-h1'), { label: 'Home seen again' }); await quiet(page);
    const fresh = await said();
    ok('Home left open overnight says yesterday\'s until it is seen again (precondition: more is due on the new day)', !stale.day && dueNow > eve.due && stale.door === String(eve.due), J([stale, eve.due, dueNow]));
    ok('and seen again it is drawn for today: the day, and what is due', fresh.day && fresh.door === fresh.due && fresh.due === String(dueNow), J(fresh));
    await page.evaluate(() => { delete document.visibilityState; todayISO = __real; });

    head('hygiene');
    ok('the page threw nothing', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (err) {
    ok('the suite ran to its end', false, section + ': ' + String(err && err.message || err).split('\n')[0]);
  }
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
