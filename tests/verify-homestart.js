'use strict';
/*
 * What the day starts with on Home, in the real app.
 *
 *   node tests/verify-homestart.js <build.html | URL>
 *
 * WHAT IT HOLDS THE APP TO:
 *   · one next step, in the hero, that is what it says when it is tapped: minutes of the plan with nothing waiting, the
 *     reviews due, the part of a long backlog most at risk, a chapter left half way (after a real reload, at the
 *     question it was left on) and a mock block left open; what was left within a shift before what is due, and what was
 *     left longer ago after it; none on the first day, whose one filled button is the welcome's;
 *   · the step stays where it is while the rhythm's name under it changes, clear of the heart and of the words, a finger
 *     tall, on an iPad both ways, on a mini and on two phones;
 *   · the question of the day is a question answered: a miss tapped on Home is one row of the review log, wrong, with the
 *     option chosen, and no confidence or time borrowed from the quiz before it; it makes the question's first card as a
 *     miss, puts it on the missed list, and counts once in the day and in the score the header shows;
 *   · Read the explanation shows the explanation: the question opens answered as it was on Home, its options closed, and
 *     nothing is recorded again; the reason for the miss is written on the row Home made;
 *   · the keyboard is not lost when an answer redraws the card;
 *   · an option of yesterday's card is no answer to today's question; and Home, left open overnight and seen again, is
 *     today's: the day, what is due and the question.
 * The rules behind these are held without a browser by verify-nextstep-pure, verify-resume-pure, verify-dailyq-pure,
 * verify-quiz-pure and verify-shared-pure; this is the reader's way through them, on an invented bank.
 */
const path = require('path');
const { launch } = require('./_engine');
const { booted, settled, quiet, resized, watchTransitions } = require('./_render');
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
  await watchTransitions(page);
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

  /* The step as it is read, and what is on the screen once it is tapped. */
  const step = () => page.evaluate(() => { const b = document.querySelector('#homePage0 .hero-next'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : null; });
  const tapStep = async () => {
    await page.locator('#homePage0 .hero-next').click();
    await settled(page, () => S.screen !== 'home' && !window.__vtLive && !!document.querySelector('.q-card'), { label: 'the step tapped' });
    return page.evaluate(() => S.screen === 'mock' ? { screen: 'mock', at: S.mock.i + 1, of: S.mock.ids.length }
      : { screen: S.screen, mode: S.mode, ch: S.chapter, at: S.qIdx + 1, of: S.questions.length, ids: S.questions.map(q => q.id), answered: Object.keys(S.answers).length });
  };
  /* The first n questions of the bank with cards due, the first of them the furthest gone; no others. */
  const due = n => page.evaluate(n => { const t = todayISO(); S.srs = {};
    POOL.slice(0, n).forEach((q, k) => { S.srs[q.id] = { difficulty: 5, stability: 2 + k, ivl: 2, reps: 2, lapses: 0, due: FSRS.addDays(t, -1), last: FSRS.addDays(t, -20) }; }); save(); return POOL.slice(0, n).map(q => q.id); }, n);
  const same = (a, b) => J([...a].sort()) === J([...b].sort());

  try {
    head('one next step');
    const first = await page.evaluate(() => { try { localStorage.removeItem('accsap12.welcomed'); } catch (_) {} homePage = 0; S.screen = 'home'; render();
      return { welcome: !!document.querySelector('#homeHello .hello-study'), step: !!document.querySelector('.hero-next') }; });
    ok('on the first day there is none: the welcome\'s Browse chapters is the one filled button', first.welcome && !first.step, J(first));
    await home('Home with nothing waiting');
    const plan = await page.evaluate(() => planNow(NextStep.PLAN_MIN).items.map(x => x.id));
    const planWords = await step(), planned = await tapStep();
    ok('with nothing left and nothing due, minutes of the plan, and tapped it is that plan', planWords === `Study 10 minutes ${plan.length} questions, none due` && planned.mode === 'due' && J(planned.ids) === J(plan), J([planWords, planned.of]));
    const three = await due(3);
    await home('Home with three due');
    const dueWords = await step(), review = await tapStep();
    ok('with reviews due, how many and what tops them up, and tapped it is the review session: every one of them, and that many new',
       dueWords === 'Review 3 due and 17 new' && review.mode === 'due' && review.of === 20 && three.every(id => review.ids.includes(id)), J([dueWords, review.of]));

    head('what was left is where it was left');
    const ch = await page.evaluate(() => CHAPTERS.find(c => CH_SHORT[c] && POOL.filter(q => q.ch === c).length > 5));
    await page.evaluate(ch => { startQuiz(ch); }, ch);
    await settled(page, ch => S.screen === 'quiz' && S.chapter === ch && !window.__vtLive && !!document.querySelector('.q-card'), { arg: ch, label: 'a chapter started' });
    for (let k = 0; k < 2; k++) { await page.evaluate(() => { selectOpt(S.questions[S.qIdx].ci); nextQ(); }); await quiet(page); }
    const left = await page.evaluate(() => ({ id: S.questions[S.qIdx].id, n: S.questions.length }));
    await page.reload(); await booted(page); await quiet(page);
    await home('Home after a reload');
    const backWords = await step(), short = await page.evaluate(ch => CH_SHORT[ch], ch), back = await tapStep();
    ok('a chapter left on its third question, the app closed and opened: Home says so before what is due, and tapped it is that question, its answers kept',
       backWords === `Resume ${short} 3 of ${left.n} · then 3 due` && back.ch === ch && back.at === 3 && back.ids[2] === left.id && back.answered === 2, J([backWords, back.at, back.answered]));
    await page.evaluate(() => { Object.values(S.resume).forEach(r => { r.ts -= NextStep.SHIFT_MS; }); save(); });
    await home('Home a shift later');
    const later = await step();
    await page.evaluate(() => { S.srs = Object.fromEntries(Object.entries(S.srs).map(([k, c]) => [k, Object.assign({}, c, { due: FSRS.addDays(todayISO(), 9) })])); save(); });
    await home('Home with the reviews done');
    const done = await step();
    ok('a shift later what is due comes first, and the chapter is offered when that is done', /^Review 3 due/.test(later) && done === `Resume ${short} 3 of ${left.n}`, J([later, done]));

    head('coming back to a long backlog');
    await page.evaluate(() => { S.resume = {}; save(); });
    const many = await due(35);
    await home('Home with thirty-five due');
    const longWords = await step(), part = await tapStep(), still = await page.evaluate(() => dueQuestions().length);
    ok('a session of it, and of how many it says; tapped it is that many, the most likely forgotten first, and the rest still due',
       longWords === 'Review 20 of 35 due Most at risk first' && part.of === 20 && part.mode === 'due' && J(part.ids) === J(many.slice(0, 20)) && still === 35, J([longWords, part.of, still]));

    head('a mock block left open');
    await page.evaluate(() => { startMock(); mockNext(); mockNext(); });
    await settled(page, () => S.screen === 'mock' && !!S.mock && S.mock.i === 2 && !window.__vtLive, { label: 'a mock block on its third question' });
    await home('Home with a block open');
    const mockWords = await step(), block = await tapStep();
    ok('Home says so, and tapped it is that block, at that question', mockWords === `Resume mock block 3 of ${block.of} · then 35 due` && block.screen === 'mock' && block.at === 3, J([mockWords, block]));
    await page.evaluate(() => { mockLeave(); S.mock = null; mockWrite(MOCK_KEY, null); });

    head('the step keeps its place');
    /* The longest words a step has, and the rhythms with the longest names, which take two lines in a narrow hero (three at
       320px). The heart is measured as drawn (MedicalHeart.silhouette), as verify-homepager measures it. */
    await page.evaluate(ch => { const qs = POOL.filter(q => q.ch === ch); S.resume = { ['all|' + ch]: { ids: qs.map(q => q.id), i: 12, answers: { 0: { selected: 1 } }, correct: 0, total: 1, ts: Date.now() - 60000 } }; }, 'Congenital Heart Disease');
    await home('Home with the longest words');
    await page.locator('#heroMedicalHeart.is-ready').waitFor({ timeout: 60000 });
    for (const [w, h] of [[1180, 820], [1024, 768], [820, 1180], [744, 1000], [390, 844], [320, 568]]) {
      await resized(page, w, h); await quiet(page);
      await settled(page, w => { const s = MedicalHeart.silhouette(); return !!s && s.right <= w + 1 && s.right - s.left > 40; }, { arg: w, label: 'the heart drawn at ' + w });
      const m = await page.evaluate(async () => {
        clearInterval(heroRotateTimer); heroRotateTimer = -1;
        const b = document.querySelector('.hero-next'), label = document.getElementById('heroRhythmLabel'), hero = document.querySelector('.hero-live').getBoundingClientRect(), pg = document.getElementById('homePage0');
        const meet = (a, r) => Math.min(a.right, r.right) - Math.max(a.left, r.left) > 0.5 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 0.5;
        const words = el => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()]; };
        const tops = new Set(); let lines = 0, over = 0;
        for (const k of ['sinus', 'svt', 'pea']) {
          paintHeroLabel(k); label.getAnimations && label.getAnimations().forEach(a => a.finish()); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          const box = b.getBoundingClientRect(), s = MedicalHeart.silhouette(); tops.add(Math.round(box.top)); lines = Math.max(lines, new Set(words(label).map(r => Math.round(r.top))).size);
          over += meet(box, s) + words(label).filter(r => meet(r, box) || meet(r, s)).length + words(document.querySelector('.hero-h1')).filter(r => meet(r, box) || meet(r, s)).length;
        }
        const box = b.getBoundingClientRect();
        return { stood: tops.size === 1, lines, over, tall: Math.round(box.height), inside: box.left >= hero.left && box.right <= hero.right && box.bottom <= hero.bottom, cut: b.scrollWidth > b.clientWidth + 1, scrolls: innerWidth >= 700 ? pg.scrollHeight - pg.clientHeight : 0 };
      });
      ok(`${w}x${h}: it does not move as the rhythm's name changes, meets neither the heart nor a word, and is a finger tall, inside the hero, the page not scrolling on an iPad`,
         m.stood && m.over === 0 && m.tall >= 44 && m.inside && !m.cut && m.scrolls <= 1, J(m));
    }
    /* A bank with no notes has no pearl, as every bank imported in the public app: the question and the introduction stood
       above the hero, and on a phone the step was a screen and a half down. */
    await resized(page, 390, 844);
    await page.evaluate(() => { window.__pearl = pearlNow; pearlNow = () => null; });
    await home('Home with no notes, on a phone');
    const bare = await page.evaluate(() => { const b = document.querySelector('.hero-next').getBoundingClientRect(), q = document.getElementById('dailyQ').getBoundingClientRect(); return { bottom: Math.round(b.bottom), window: innerHeight, question: Math.round(q.top) }; });
    await page.evaluate(() => { pearlNow = window.__pearl; });
    ok('with no notes, on a phone, the step is on the first screen, above the question', bare.bottom <= bare.window && bare.bottom < bare.question, J(bare));
    await resized(page, 1180, 820);
    await page.evaluate(() => { S.resume = {}; S.srs = {}; S.missed = new Set(); S.practice = {}; LOG.length = 0; S.daily = {}; S.sessionTotal = 0; S.sessionCorrect = 0; save(); });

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
    const filled = await page.evaluate(() => { const at = s => getComputedStyle(document.querySelector(s)).backgroundColor, clear = c => c === 'transparent' || /, 0\)$/.test(c); return { step: !clear(at('.hero-next')), explanation: !clear(at('#dailyQ .dq-open')) }; });
    ok('and the step is still the one filled button on Home: the way to the explanation is drawn without a fill', filled.step && !filled.explanation, J(filled));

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

    head('a daily answer stands across tabs');
    const ctx=await browser.newContext();
    const launchCard=async()=>{
      const p=await ctx.newPage();
      await p.goto(URL,{timeout:200000});await booted(p);await p.evaluate(()=>Store.ready());
      await p.evaluate(()=>{if(document.querySelector('#homeHello'))dismissHello();});
      await quiet(p);
      return p;
    };
    const a=await launchCard(),b=await launchCard();
    const answer=(p,i)=>p.evaluate(async index=>{
      await dailyAnswer(index,dailyNow().id);
      flushLog(); await Store.flush();
    },i);
    await Promise.all([answer(a,0),answer(b,1)]);
    const c=await launchCard();
    const total=await c.evaluate(()=>({reviews:LOG.filter(row=>row.q===dailyNow().id).length,
      score:S.sessionTotal,picked:dailyRec.picked}));
    ok('two competing daily choices produce one durable grade',total.reviews===1&&total.score===1&&
      [0,1].includes(total.picked),J(total));
    await ctx.close();
    head('hygiene');
    ok('the page threw nothing', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (err) {
    ok('the suite ran to its end', false, section + ': ' + String(err && err.message || err).split('\n')[0]);
  }
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
