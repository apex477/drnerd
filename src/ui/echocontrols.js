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

let live = null, page = null, trainer = null;
const frames = []; // The last two explicit captures, in memory only.
const at = sel => page.doc.querySelector('.echo-studio ' + sel), all = sel => Array.from(page.doc.querySelectorAll('.echo-studio ' + sel));

/* The clock's side: the play button, and where the slider stands. */
function changed(st) {
  if (trainer) trainer.tools();
  const s = page.env.echo(), b = at('.echo-play'), speed = String(st.speed);
  s.playing = st.playing; s.speed = st.speed;
  if (b && b.getAttribute('data-on') !== String(st.playing)) { b.setAttribute('data-on', String(st.playing)); b.innerHTML = page.env.ui().playHtml(st.playing, page.env.icon); }
  all('[data-echo-do="speed"]').forEach(x => x.setAttribute('aria-pressed', String(x.getAttribute('data-value') === speed)));
  const c = at('.echo-cine'); if (!c) return;
  if (st.playing) c.removeAttribute('aria-valuetext'); else c.setAttribute('aria-valuetext', st.phase + ', beat ' + (Math.floor(st.t % st.beats) + 1) + ' of ' + st.beats);
}
function moved(st) { if (trainer) trainer.read(st); const c = at('.echo-cine'); if (c) c.value = st.t % st.beats; }

/* What follows from the view, the mode or the sign that was chosen. */
function follow(source) {
  const ui = page.env.ui(), s = page.env.echo(), o = ui.look(s), on = { view: o.view, mode: o.mode, sign: String(s.sign) };
  all('[data-echo-do][aria-pressed]').forEach(b => {
    const what = b.getAttribute('data-echo-do'); if (what === 'speed') return;
    b.setAttribute('aria-pressed', String(what === 'ghost' ? o.ghost : b.getAttribute('data-value') === on[what]));
  });
  const say = at('.echo-say'), words = ui.captionOf(s); if (say && say.textContent !== words) say.textContent = words;
  const card = at('.echo-view'), probe = at('.echo-probe');
  if (card) card.outerHTML = ui.viewCardHtml(o.view);
  if (probe) probe.setAttribute('style', ui.probeMove(o.view));
  live.show(o); if (trainer) trainer.preset(source); changed(live.state());                       // a sign has its own moment, and the slider says which that is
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
  env.ui().step(env.echo(), what, value); follow(what);
}
function slide(e) { const c = e.target; if (live && c && c.classList && c.classList.contains('echo-cine')) { live.play(false); live.seek(Number(c.value)); } }

/* Both plots share a pressure scale. Build their paths once when opened,
   then move the cursor and loop marker with the scan's own clock. */
function pressurePlots(panel, b) {
  const plot = panel.querySelector('.echo-hemo svg'), values = panel.querySelectorAll('.echo-legend b');
  const channels = ['plv', 'pao', 'pla'], read = (name, t) => root.EchoHeart.read(b, name, t);
  const low = Math.floor(Math.min(0, ...channels.map(k => b.ch[k].lo)) / 10) * 10;
  const high = Math.ceil(Math.max(...channels.map(k => b.ch[k].hi)) / 10) * 10;
  const left = Math.floor(b.ch.vlv.lo / 20) * 20, right = Math.ceil(b.ch.vlv.hi / 20) * 20;
  const Y = p => 109 - 84 * (p - low) / (high - low);
  const T = t => 32 + 204 * t / b.beats, V = v => 271 + 151 * (v - left) / (right - left);
  const text = (x, y, s, anchor) => '<text x="' + x + '" y="' + y + '" text-anchor="' + (anchor || 'start') + '">' + s + '</text>';
  const line = (x, y, dx, dy) => '<path class="echo-gridline" d="M' + x + ' ' + y + 'l' + dx + ' ' + dy + '"/>';
  let art = text(32, 14, 'Pressure over time') + text(271, 14, 'LV pressure–volume') +
    text(32, 127, '0') + text(236, 127, (b.beats * 0.8).toFixed(1) + ' s', 'end') +
    text(271, 127, left) + text(422, 127, right + ' mL', 'end');
  for (const p of [low, high]) {
    art += text(27, Y(p) + 4, p, 'end') + line(32, Y(p), 204, 0) + line(271, Y(p), 151, 0);
  }
  for (let i = 0; i <= b.beats; i++) art += line(T(i), 25, 0, 84);
  art += line(271, 25, 0, 84) + line(422, 25, 0, 84);
  function curve(key, loop) {
    const points = [];
    for (let i = 0; i <= b.n * 2; i++) {
      const t = b.beats * i / (b.n * 2);
      points.push((loop ? V(read('vlv', t)) : T(t)).toFixed(2) + ',' + Y(read(key, t)).toFixed(2));
    }
    return '<polyline class="echo-' + key + '" points="' + points.join(' ') + '"/>';
  }
  plot.innerHTML = art + channels.map(k => curve(k, false)).join('') + curve('plv', true) +
    '<path class="echo-now" d="M0 25v84"/><circle r="4.5"/>';
  const now = plot.querySelector('.echo-now'), marker = plot.querySelector('circle');
  return (t, ml) => {
    channels.forEach((k, i) => {
      const n = String(Math.round(read(k, t)));
      if (values[i].textContent !== n) values[i].textContent = n;
    });
    now.setAttribute('transform', 'translate(' + T(t % b.beats) + ' 0)');
    marker.setAttribute('cx', V(ml)); marker.setAttribute('cy', Y(read('plv', t)));
  };
}

/* Practice is local to one case. Changing a preset can demonstrate the
   requested plane, but never completes a manual acquisition exercise. */
function practice(panel, env) {
  const find = sel => panel.querySelector(sel), ui = env.ui(), s = env.echo();
  const deck = panel.closest('.echo-live'), bed = find('.echo-bed'), probe = find('.echo-device');
  const cable = find('.echo-cable'), status = find('.echo-contact'), signal = find('.echo-signal span');
  const volume = at('.echo-volume'), metrics = at('.echo-beat'), coach = find('.echo-coach div');
  const phys = at('.echo-phys'), trace = at('.echo-phys summary polyline'), cursor = at('.echo-phys summary circle');
  let pressures;
  phys.addEventListener('toggle', () => {
    if (!phys.isConnected) return;
    s.pressures = phys.open;
    if (phys.open) read(live.state());
  });
  const drill = find('.echo-drill'), next = find('.echo-coach button');
  const sites = Array.from(panel.querySelectorAll('[data-site]'));
  const knobs = {};
  panel.querySelectorAll('[data-scan]').forEach(k => { knobs[k.dataset.scan] = k; });
  const planes = ui.viewsOf(ui.look(s).id).map(ui.contact);
  const label = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  let pointer = null, plane, x, y, lost, lastBeat = -1, lesson = [], goal = 0;

  function place(turn) {
    const a = turn * Math.PI / 180;
    probe.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + turn + ')');
    cable.setAttribute('d', 'M' + (x - 14 * Math.sin(a)) + ' ' + (y + 14 * Math.cos(a)) + ' C' +
      (x - 26 * Math.sin(a)) + ' ' + (y + 26 * Math.cos(a)) + ' 20 95 -5 80');
  }
  function dial(key, value) {
    const k = knobs[key];
    label(k.previousElementSibling, value);
    k.setAttribute('aria-valuetext', value);
  }
  function tune() {
    const gain = Number(knobs.gain.value), depth = Number(knobs.depth.value);
    dial('gain', (gain > 0 ? '+' : '') + gain + ' dB');
    dial('depth', (depth > 0 ? '+' : '') + depth + ' cm');
    live.show({ gain, depth });
  }
  function tiltName(p, n) {
    if (!n) return 'Neutral';
    const direction = p.site === 'Apical' ? (n > 0 ? 'Anterior' : 'Posterior') : (n > 0 ? 'Base' : 'Apex');
    return Math.abs(n) === 100 ? direction : direction + ' ' + Math.abs(n) + '%';
  }
  function guide(aligned) {
    const target = lesson[goal];
    next.hidden = !target;
    label(drill, target ? 'End guide' : 'Guided scan');
    if (!target) {
      label(coach, lost ? 'Move the probe onto a ring or select a window.' :
        'Drag to a ring. Rotate the blue marker and tilt to find a plane. The view keys below centre the probe.');
      return;
    }
    const rotation = +knobs.rotation.value, tilt = +knobs.tilt.value;
    const ready = aligned && plane.view === target.view;
    next.disabled = !ready;
    label(next, goal + 1 === lesson.length ? 'Finish' : 'Next plane');
    const cue = ready ? 'Acquired. Look for ' + root.Echo.VIEWS.find(v => v.id === target.view).sees.slice(0, 3).join(', ') + '.' :
      lost || target.site !== plane.site ? 'Move to the ' + target.site.toLowerCase() + ' window.' :
      Math.hypot(x - plane.x, y - plane.y) > 2 ? 'Centre the probe on the ring.' :
      Math.abs(rotation - target.angle) > 5 ? 'Rotate to ' + target.angle + '°.' :
      Math.abs(tilt - target.tilt) > 10 ? 'Tilt to ' + tiltName(target, target.tilt).toLowerCase() + '.' : 'Fine-tune the marker and tilt.';
    label(coach, (goal + 1) + ' / ' + lesson.length + ' · ' + target.name + ' — ' + cue);
  }
  function orient() {
    const rotation = +knobs.rotation.value, tilt = +knobs.tilt.value;
    // Prefer the nearest supported anatomical plane at this window.
    // Beyond its centre, the sector loses signal instead of inventing slices.
    const error = p => Math.hypot((p.angle - rotation) / 35, (p.tilt - tilt) / 60);
    if (!lost) {
      const best = planes.reduce((a, b) => b.site === plane.site && error(b) < error(a) ? b : a, plane);
      if (best.view !== plane.view) {
        plane = best; ui.step(s, 'view', best.view); follow('probe');
      }
    }
    const offset = Math.hypot(x - plane.x, y - plane.y);
    const miss = Math.min(1, Math.max(0, (offset - 2) / 7)) * (x < plane.x ? -1 : 1);
    const oblique = Math.min(1, Math.max(0, error(plane) - 0.2));
    const loss = Math.max(Math.abs(miss), oblique);
    const aligned = !lost && offset <= 2 && Math.abs(rotation - plane.angle) <= 5 && Math.abs(tilt - plane.tilt) <= 10;
    place(plane.site === 'Parasternal' ? rotation - 45 : 90 - rotation);
    dial('rotation', rotation + '°'); dial('tilt', tiltName(plane, tilt));
    sites.forEach(b => b.setAttribute('aria-pressed', String(!lost && b.dataset.site === plane.site)));
    const level = lost ? 0 : aligned ? 3 : loss < 0.55 ? 2 : 1;
    panel.dataset.signal = String(level);
    label(signal, ['No window', 'Weak signal', 'Partial signal', 'Aligned'][level]);
    label(status, lost ? 'Find a window' : plane.name);
    live.show({ lost, miss, oblique });
    guide(aligned);
    tools();
  }
  function select(p, px, py) {
    plane = p; x = px; y = py; lost = false;
    const here = planes.filter(q => q.site === p.site);
    knobs.rotation.max = String(Math.max(0, ...here.map(q => q.angle)));
    knobs.rotation.disabled = here.every(q => q.angle === here[0].angle);
    knobs.rotation.value = p.angle;
    knobs.tilt.min = String(Math.min(0, ...here.map(q => q.tilt)));
    knobs.tilt.max = String(Math.max(0, ...here.map(q => q.tilt)));
    knobs.tilt.disabled = here.every(q => q.tilt === here[0].tilt);
    knobs.tilt.value = p.tilt;
    orient();
  }
  function centre() {
    const p = ui.contact(ui.look(s).view);
    select(p, p.x, p.y);
  }
  function preset(source) {
    if (source === 'probe') return;
    if (source === 'ghost' || (source === 'mode' && plane.view === ui.look(s).view)) { tools(); return; }
    lesson = []; centre();
  }
  function reset() {
    lesson = []; pointer = null;
    knobs.gain.value = knobs.depth.value = '0';
    if (beam.value !== '0') { beam.value = '0'; steerBeam(); }
    centre(); tune();
  }
  function locate(px, py) {
    x = px; y = py;
    const hit = planes.find(p => Math.hypot(x - p.x, y - p.y) <= 9);
    lost = !hit;
    if (hit && hit.site !== plane.site) {
      ui.step(s, 'view', hit.view); follow('probe'); select(hit, x, y);
    } else orient();
  }
  function move(e) {
    if (pointer !== e.pointerId) return;
    const box = bed.getBoundingClientRect(), pct = v => Math.max(0, Math.min(100, 100 * v / box.width));
    locate(pct(e.clientX - box.left), pct(e.clientY - box.top));
  }
  bed.addEventListener('pointerdown', e => {
    if (pointer !== null || e.button) return;
    pointer = e.pointerId;
    try { bed.setPointerCapture(pointer); } catch (_) { /* already released */ }
    move(e);
  });
  bed.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => bed.addEventListener(type, e => {
    if (e.pointerId === pointer) pointer = null;
  }));
  sites.forEach(b => b.addEventListener('click', () => {
    const p = planes.find(q => q.site === b.dataset.site);
    locate(p.x, p.y);
  }));
  knobs.gain.addEventListener('input', tune);
  knobs.depth.addEventListener('input', tune);
  knobs.rotation.addEventListener('input', orient);
  knobs.tilt.addEventListener('input', orient);
  drill.addEventListener('click', () => {
    if (lesson.length) { lesson = []; guide(false); return; }
    const i = planes.findIndex(p => p.view === plane.view);
    lesson = planes.slice(i + 1).concat(planes.slice(0, i + 1)); goal = 0;
    orient();
  });
  next.addEventListener('click', () => {
    if (!lesson.length || next.disabled) return;
    if (++goal < lesson.length) { orient(); return; }
    label(coach, 'Sequence complete. You acquired all ' + lesson.length + ' planes in this case.');
    lesson = []; next.hidden = true; label(drill, 'Guided scan'); drill.focus();
  });
  find('.echo-reset').addEventListener('click', reset);
  panel.addEventListener('toggle', () => {
    if (!panel.isConnected) return;
    s.training = panel.open;
    deck.classList.toggle('echo-acquiring', panel.open);
    if (!panel.open) { reset(); live.show({ hideLabels: false }); closeReview(); }
    else {
      read(live.state()); tools();
      const screen = at('.echo-screen');
      if (deck.getBoundingClientRect().left < panel.getBoundingClientRect().left - 10) reveal(deck);
      else reveal(panel, env.win().getComputedStyle(screen).position === 'sticky' ? screen.offsetHeight + 8 : 0);
    }
  });
  function read(st) {
    if (!panel.open) return;
    const b = root.EchoHeart.beat(st.shown.id), beat = Math.floor(st.t) % b.beats;
    if (beat !== lastBeat) {
      lastBeat = beat;
      const n = b.n / b.beats, samples = b.ch.vlv.a.subarray(beat * n, (beat + 1) * n);
      const edv = Math.round(Math.max.apply(null, samples)), esv = Math.round(Math.min.apply(null, samples));
      label(metrics, 'EDV ' + edv + ' mL · ESV ' + esv + ' mL · Total SV ' + (edv - esv) +
        ' mL · EF ' + Math.round(root.Echo.ejectionFraction(edv, esv)) + '%');
    }
    // Draw a whole breath, or a single beat when there is no respiratory
    // variation. Only the cursor moves on subsequent frames.
    const ch = b.ch.vlv, height = ml => 35 - 30 * (ml - ch.lo) / (ch.hi - ch.lo);
    if (!trace.hasAttribute('points')) {
      const line = [];
      for (let i = 0; i <= b.n; i++) line.push((5 + 140 * i / b.n) + ',' + height(root.EchoHeart.read(b, 'vlv', b.beats * i / b.n)));
      trace.setAttribute('points', line.join(' '));
    }
    const ml = root.EchoHeart.read(b, 'vlv', st.t);
    cursor.setAttribute('cx', 5 + 140 * (st.t % b.beats) / b.beats);
    cursor.setAttribute('cy', height(ml));
    if (phys.open) {
      if (!pressures) pressures = pressurePlots(phys, b);
      pressures(st.t, ml);
    }
    label(volume, 'Model LV ' + Math.round(ml) + ' mL');
  }

  const steer = at('.echo-steer'), beam = steer.querySelector('input');
  function steerBeam() {
    const a = Number(beam.value);
    steer.querySelector('span').textContent = a + '°';
    beam.setAttribute('aria-valuetext', a + ' degrees');
    live.show({ beam: a });
  }
  beam.addEventListener('input', steerBeam);
  const ruler = at('.echo-ruler'), labels = at('.echo-labels'), save = at('.echo-store');
  const note = at('.echo-distance'), review = at('.echo-compare'), gallery = at('.echo-gallery');
  function tools() {
    const st = live.state(), o = st.shown;
    const weak = o.lost || o.oblique > 0.5 || Math.abs(o.miss) > 0.5;
    save.disabled = weak;
    steer.hidden = o.mode !== 'motion';
    ruler.disabled = weak || o.mode === 'doppler' || o.mode === 'motion';
    ruler.setAttribute('aria-pressed', String(st.measuring));
    labels.setAttribute('aria-pressed', String(!o.hideLabels));
    labels.disabled = st.measuring;
    label(review, 'Review (' + frames.length + ')');
    review.disabled = !frames.length;
    label(note, weak ? 'Centre the probe.' :
      st.measuring ? st.distance ? st.distance + ' · Drag either crosshair to adjust.' :
        st.points ? 'Place the second point inside the sector.' : 'Tap two points inside the sector. Use Enter and arrow keys.' :
      ruler.disabled ? 'Choose 2D or Colour to measure distance.' : '');
  }
  function reveal(el, inset) {
    const port = page.doc.getElementById('app'), nav = page.doc.getElementById('navbar');
    const scroll = port && port.scrollHeight > port.clientHeight && env.win().getComputedStyle(port).overflowY === 'auto' ? port : env.win();
    const top = Math.max(scroll === port ? port.getBoundingClientRect().top : 0, nav ? nav.getBoundingClientRect().bottom : 0);
    scroll.scrollBy(0, el.getBoundingClientRect().top - top - 10 - (inset || 0));
  }
  function closeReview() {
    gallery.hidden = true; gallery.textContent = ''; review.setAttribute('aria-expanded', 'false');
  }
  function openReview() {
    review.setAttribute('aria-expanded', 'true');
    gallery.innerHTML = '<div class="echo-bar"><h3>Frame review</h3><button class="echo-key" type="button">Back to scan</button></div>' +
      '<p class="echo-note">The two most recent frames stay in memory until you reload. Save a PNG to keep a copy.</p>' +
      '<div class="echo-pair">' + frames.map((f, i) => '<figure><img alt="' + ui.esc(f.title + ', ' + f.info) + '" src="' + f.url +
        '"><figcaption><strong>' + ui.esc(f.title) + '</strong><div class="echo-bar"><a class="echo-key" download="simulation-' + ui.esc(f.view) +
        '-' + (i + 1) + '.png" href="' + f.url + '">Save PNG</a><button type="button" class="echo-key">Remove</button></div></figcaption></figure>').join('') + '</div>';
    gallery.hidden = false;
    const back = () => { closeReview(); save.focus({ preventScroll: true }); reveal(deck); };
    const first = gallery.querySelector('button');
    first.addEventListener('click', back);
    gallery.querySelectorAll('figure button').forEach((b, i) => b.addEventListener('click', () => {
      frames.splice(i, 1); tools();
      if (frames.length) openReview(); else back();
    }));
    first.focus({ preventScroll: true }); reveal(gallery);
  }
  ruler.addEventListener('click', () => live.calipers(!live.state().measuring));
  labels.addEventListener('click', () => { live.show({ hideLabels: !live.state().shown.hideLabels }); tools(); });
  save.addEventListener('click', () => {
    const frame = live.snapshot(); if (!frame) return;
    frames.push(frame);
    const replaced = frames.length > 2;
    if (replaced) frames.shift();
    closeReview(); tools();
    label(note, replaced ? 'Saved. Review now holds the latest two frames.' : 'Saved to frame review.');
  });
  review.addEventListener('click', () => { if (gallery.hidden) openReview(); else closeReview(); });
  reset();
  return { preset, read, tools };
}

function mount(doc, env) {
  const host = env.screen() === 'echo' ? doc.querySelector('.echo-studio .echo-screen') : null;
  if (!host) { trainer = null; if (live) live.detach(); }
  if (!page && env.screen() === 'echo') { page = { doc, env }; doc.addEventListener('click', tap); doc.addEventListener('input', slide); }
  if (!host) return;
  if (!live) live = root.EchoView.create({ doc, win: env.win(), reduced: () => env.reducedMotion(), changed, moved });
  trainer = null;
  live.show(Object.assign(env.ui().look(env.echo()), { hideLabels: false, beam: 0 }));
  trainer = practice(at('.echo-training'), env);
  live.attach(host); changed(live.state()); moved(live.state());
  /* On a phone the diagnoses are one row that slides: the one that is chosen is brought into it. */
  const list = at('.echo-list'), on = at('.echo-pick.on'); if (list && on && list.scrollWidth > list.clientWidth) list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
}

root.EchoControls = { mount, view: () => live };
})(typeof window !== 'undefined' ? window : module.exports);
