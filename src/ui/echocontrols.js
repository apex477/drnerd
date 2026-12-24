/* ═════════════════════════════════════════════
   echocontrols.js — Echo Studio's live picture joined to the page: the one picture, put back each time the screen is drawn,
   and what the buttons round it do.

   What the screen says is src/ui/echo.js's (EchoUI), and so is what a tap leads to: step() changes the page's ECHO and
   look() says what the picture then shows. The picture is src/ui/echoview.js's. This carries the one to the other.

     mount(doc, env)   called at the end of every draw of the page. On Echo, where the screen has a .echo-screen, the
                       picture is put in it, showing what ECHO asks for; on any other screen, or on the Calculator, it is
                       taken out of the page and stops. The first call adds the two listeners below to the document
     a tap on a [data-echo-do] button
       play, stop, speed    the picture's own clock
       measure, clear       ECHO's fields, so the screen is drawn again, from its top
       view, mode, sign, ghost   the picture changes where it is, and only what follows from it is written again: which
                            buttons are pressed, the line under the picture, and how the view is obtained. The rest of the
                            screen stays as it was, so the probe slides to its new place and nothing loses focus
     the slider        moves the picture, and stops it

   env is the page's: doc's window as win(), echo(), ui(), screen(), render(), toTop() and reducedMotion(), each asked when it
   is used. It is loaded with EchoUI (scripts/build-pwa.js), so what it adds to the page is not there until Echo is opened.
   tests/verify-echoview.js holds it in a browser. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let live = null, page = null;
const at = sel => page.doc.querySelector('.echo-studio ' + sel), all = sel => Array.from(page.doc.querySelectorAll('.echo-studio ' + sel));

/* The clock's side: the play button, and where the slider stands. */
function changed(st) {
  const s = page.env.echo(), b = at('.echo-play'), speed = String(st.speed);
  s.playing = st.playing; s.speed = st.speed;
  if (b && b.getAttribute('data-on') !== String(st.playing)) { b.setAttribute('data-on', String(st.playing)); b.innerHTML = page.env.ui().playHtml(st.playing, page.env.icon); }
  all('[data-echo-do="speed"]').forEach(x => x.setAttribute('aria-pressed', String(x.getAttribute('data-value') === speed)));
  const c = at('.echo-cine'); if (!c) return;
  if (st.playing) c.removeAttribute('aria-valuetext'); else c.setAttribute('aria-valuetext', st.phase + ', beat ' + (Math.floor(st.t % st.beats) + 1) + ' of ' + st.beats);
}
function moved(st) { const c = at('.echo-cine'); if (c) c.value = st.t % st.beats; }

/* What follows from the view, the mode or the sign that was chosen. */
function follow() {
  const ui = page.env.ui(), s = page.env.echo(), o = ui.look(s), on = { view: o.view, mode: o.mode, sign: String(s.sign) };
  all('[data-echo-do][aria-pressed]').forEach(b => {
    const what = b.getAttribute('data-echo-do'); if (what === 'speed') return;
    b.setAttribute('aria-pressed', String(what === 'ghost' ? o.ghost : b.getAttribute('data-value') === on[what]));
  });
  const say = at('.echo-say'), words = ui.captionOf(s); if (say && say.textContent !== words) say.textContent = words;
  const card = at('.echo-view'), probe = at('.echo-probe');
  if (card) card.outerHTML = ui.viewCardHtml(o.view);
  if (probe) probe.setAttribute('style', ui.probeMove(o.view));
  live.show(o); changed(live.state());                       // a sign has its own moment, and the slider says which that is
}

function tap(e) {
  const b = e.target && e.target.closest ? e.target.closest('[data-echo-do]') : null; if (!b) return;
  const what = b.getAttribute('data-echo-do'), value = b.getAttribute('data-value'), env = page.env;
  if (what === 'measure' || what === 'clear') {
    env.ui().step(env.echo(), what, value); env.render(); env.toTop();
    const tab = at('[data-echo-tab="calculator"]'); if (tab) tab.focus(); return;
  }
  if (!live) return;
  if (what === 'play') return live.play(!live.state().playing);
  if (what === 'stop') return live.stop(value);
  if (what === 'speed') return live.speed(Number(value));
  env.ui().step(env.echo(), what, value); follow();
}
function slide(e) { const c = e.target; if (live && c && c.classList && c.classList.contains('echo-cine')) { live.play(false); live.seek(Number(c.value)); } }

function mount(doc, env) {
  const host = env.screen() === 'echo' ? doc.querySelector('.echo-studio .echo-screen') : null;
  if (!host) { if (live) live.detach(); }
  if (!page && env.screen() === 'echo') { page = { doc, env }; doc.addEventListener('click', tap); doc.addEventListener('input', slide); }
  if (!host) return;
  if (!live) live = root.EchoView.create({ doc, win: env.win(), reduced: () => env.reducedMotion(), changed, moved });
  live.show(env.ui().look(env.echo())); live.attach(host); changed(live.state()); moved(live.state());
  /* On a phone the diagnoses are one row that slides: the one that is chosen is brought into it. */
  const list = at('.echo-list'), on = at('.echo-pick.on'); if (list && on && list.scrollWidth > list.clientWidth) list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
}

root.EchoControls = { mount, view: () => live };
})(typeof window !== 'undefined' ? window : module.exports);
