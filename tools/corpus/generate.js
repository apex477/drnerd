'use strict';
/*
 * A synthetic question-bank corpus with known answers, for measuring an
 * extraction engine without a word of anyone's licensed text.
 *
 *   const { generateCorpus } = require('./tools/corpus/generate.js');
 *   const corpus = generateCorpus({ seed: 1 });
 *
 * WHY. tools/older-acc.js was designed from tools/pdf-shape.js reports on the
 * owner's laptop and proved on hand-built lines in tests/verify-olderacc-pure.js.
 * Neither says how often an engine gets an answer WRONG over hundreds of
 * questions in many layouts, which is the number that matters before a public
 * importer exists: a question left ungraded costs the reader a minute, a
 * question graded with the wrong key teaches them the wrong thing. This builds
 * documents whose every question, option, answer, explanation and figure is
 * known, so tools/corpus/score.js can count each kind of error exactly.
 *
 * WHAT A DOCUMENT IS. The input an engine already takes: pages of LINE RECORDS
 * as tools/older-acc.js describes them — { p, w, h, y0, lines: [{ y, x0, x1,
 * size, font, bold, bf, ink, text }] }, y the baseline in PDF user space,
 * larger higher — plus image records { id, page, top, bottom, x0, x1 }. A
 * scanned page is { p, noText: true } with no lines: the truth still holds its
 * questions, so an engine that cannot read it is charged with missing them.
 * Alongside the pages, `truth` lists every question as it should come out:
 * { n, stem, options: [text], ci, ex, figures: [image id], page, layout }.
 * ci is -1 for a question whose document states no answer — the right
 * extraction of one of those is "ungraded", never a guess.
 *
 * THE LAYOUTS, generic shapes of printed question banks, named for their
 * shape and never for a publisher:
 *   heading     "Question 12" alone, "12. stem", "A. …", "Answer: C", then the
 *               explanation and a "Key point:" paragraph
 *   inline      "12. stem", options, the explanation, then "Answer: C" last
 *   answer-key  chapters of bare questions, each followed by an "ANSWERS"
 *               section of "12. c. rationale" entries; chapters restart
 *               their numbering at 1, so a key maps back only within its own
 *               chapter
 *   spaced      OCR-like: "12 . stem", "a . option", then a short line "(c)"
 *   large       the stem set in 16 pt Calibri, "a.  option", "Answer: c"
 *   ink         no answer line: the correct option inked in colour
 *   bold        no answer line: the correct option set in bold
 *   unanswered  the document gives no answer anywhere (truth ci = -1)
 *   scanned     image-only pages: no text layer at all
 *   two-column  the inline layout set in two columns per page. The line
 *               records come in order of HEIGHT on the page, left column
 *               before right at the same height, as a line builder that
 *               sorts by y gives them, so the two columns' lines interleave.
 *               An engine has to read the left column, then the right, by
 *               x0. A figure in the right column sits beside left-column
 *               text at the same height.
 *   book-key    numbering runs on across chapter headings with no answers in
 *               the body, then one "Answer key" section at the end of the book
 *               holds "12. C. rationale" for every question, so a key maps
 *               back by number across the whole document
 *   option-row  short options set several to a line, "A. Xxx   B. Yyy   C. Zzz",
 *               three or more spaces between them, then "Answer: C" after
 *               the explanation
 *   key-grid    the book-key layout with no rationale anywhere: its key is a
 *               grid, "1. c    2. a    3. d    4. b" several entries to a
 *               line, so a question's explanation is empty
 *   row-wrap    options two to a row in cells (A beside B, C beside D), long
 *               enough to wrap INSIDE their cells. A line builder joins
 *               what shares a height, so one line record holds the first
 *               part of A, three or more spaces, then the first part of B;
 *               the next holds both continuations. Where only the right cell
 *               continues, the record starts at that cell's x0
 *   grid-columns  the key-grid key laid out down columns: a line reads
 *               "1. c   7. a   13. d   19. b", so key order is not line order
 *   key-table   the book-key body, with the key as a ruled table: a header
 *               "Question   Answer   Topic", then a row per question,
 *               "12   C   <topic words>", columns three or more spaces apart,
 *               a horizontal rule under the header and each row (pages carry
 *               them as rules: [{ y, x0, x1 }], graphics, not text). No
 *               point after the number, so no row reads as a numbered line.
 *               The topic is not an explanation: the questions have none
 *   table-ruled the key-table key ruled on every side: vertical rules between
 *               the columns and at both edges as well as the horizontal ones.
 *               With rules doing the separating, the columns stand only TWO
 *               spaces apart in the text. A vertical rule is { x, y0, y1 }
 *               in pages[].rules, a horizontal one { y, x0, x1 }
 *   table-pages the key-table key with a topic long enough to wrap onto a
 *               second line in its column, so the table runs over pages; each
 *               page after the first repeats "Answer key (continued)" and the
 *               header row before its rows
 *   option-row3 the row-wrap layout three cells to a row (A B C, then D E),
 *               narrower cells, so more options wrap, and a line can start
 *               at the middle or right cell's x0
 *   table-bare  the key table with no header row and no rules: only the
 *               "Answer key" title above rows of "12   C   <topic>"
 *   table-merged  the key table with a Chapter column whose cell is merged
 *               down over its chapter's rows: the first row of a chapter
 *               reads "Chapter 2   9   C   <topic>", the rest of its rows
 *               start at the Question column's x0, the merged cell blank.
 *               Rules under a row inside a chapter start at the Question
 *               column; a rule under a chapter's last row runs full width
 *   landscape   the inline layout on landscape pages, 792 wide by 612 high,
 *               each marked rotate: 90 as a page turned on its side is. Line
 *               records are in the turned page's coordinates, as a viewer
 *               shows them, so a line is up to 117 characters long, against
 *               85 on a portrait page, and the running lines sit at the
 *               landscape page's own top and bottom
 * THE TRAPS each layout carries, at rates seeded per document, because these
 * are the ways a parse silently goes wrong:
 *   wrap        an option long enough to wrap onto an indented second line
 *   hyphen      a stem or explanation word broken with a hyphen at a line end
 *   pagebreak   an explanation that runs onto the next page
 *   reflist     a numbered reference list inside an explanation ("1. Author…")
 *   dose        an explanation paragraph opening with a number ("2.5 mg …")
 *   decoy       "Option B is incorrect …" and "the correct answer is a <word>"
 *               sentences that name a letter that is NOT the answer
 *   figure      one or two figures between the stem and the options
 *   running     a running header and a page number on every page
 *   columns     the two-column layout's interleaved lines (every question in it)
 *   option-row  every question of the option-row layout
 *   key-grid    a question whose key entry shares its line with others
 *   row-wrap, grid-columns, key-table, table-ruled, table-pages, option-row3,
 *   table-bare, table-merged, landscape
 *               every question of the layout of that name
 *   stem-split, option-split
 *               not placed on purpose: recorded when the typesetter happened
 *               to break a stem or an option across pages, as a long one does
 * Every question records which traps it carries (truth[i].traps), so the
 * scorer can say which trap an error came from.
 *
 * THE WORDS are invented: syllables strung into pseudo-words, so nothing here
 * is, or could be mistaken for, real question text. Same seed, same corpus,
 * byte for byte (mulberry32; no Math.random, no clock).
 */

/* New layouts go at the end: a document's seed is derived from its layout's
   index, so appending one leaves every existing document unchanged. */
const LAYOUTS = ['heading', 'inline', 'answer-key', 'spaced', 'large', 'ink', 'bold', 'unanswered', 'scanned', 'two-column', 'book-key', 'option-row', 'key-grid', 'row-wrap', 'grid-columns', 'key-table', 'table-ruled', 'table-pages', 'option-row3', 'table-bare', 'table-merged', 'landscape'];
const TRAPS = ['wrap', 'hyphen', 'pagebreak', 'reflist', 'dose', 'decoy', 'figure', 'running', 'stem-split', 'option-split', 'no-text-layer', 'columns', 'option-row', 'key-grid', 'row-wrap', 'grid-columns', 'key-table', 'table-ruled', 'table-pages', 'option-row3', 'table-bare', 'table-merged', 'landscape'];

const PAGE = { w: 612, h: 792, y0: 0, top: 700, bottom: 90, left: 72, right: 540 };
const COLUMN = { width: 228, gutter: 12 };   // two columns: 72-300 and 312-540
const HEADER_Y = 760, FOOTER_Y = 40;
const LANDSCAPE = { w: 792, h: 612, y0: 0, top: 530, bottom: 70, left: 72, right: 720 };
const BODY = { size: 11, font: 'Times-Roman' };
const BOLD = { size: 11, font: 'Times-Bold', bold: true, bf: 1 };
const LARGE = { size: 16, font: 'Calibri' };
const BLACK = 'rgb~0,0,0', BLUE = 'rgb~0,112,192';
const LETTERS = 'ABCDEFGH';

/* ── seeded randomness ─────────────────────────────────────────────────── */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rng(seed) {
  const r = mulberry32(seed);
  const api = {
    next: r,
    int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)),
    pick: arr => arr[Math.floor(r() * arr.length)],
    chance: p => r() < p,
  };
  return api;
}

/* ── invented words ────────────────────────────────────────────────────── */
const SYL = ['car', 'dio', 'ven', 'tri', 'cul', 'mi', 'ro', 'pa', 'thy', 'sys', 'to', 'lan', 'val', 'vu', 'zel',
  'an', 'gi', 'nor', 'sten', 'bra', 'qui', 'tor', 'mex', 'fal', 'den', 'lo', 'sa', 'rin', 'kor', 'tel', 'ny', 'ped'];
const SMALL = ['the', 'with', 'of', 'and', 'in', 'after', 'is', 'most', 'for', 'to', 'by', 'was', 'on', 'over'];
const word = R => { let w = ''; const n = R.int(2, 4); for (let i = 0; i < n; i++) w += R.pick(SYL); return w; };
function phrase(R, lo, hi) {
  const n = R.int(lo, hi), out = [];
  for (let i = 0; i < n; i++) out.push(i > 0 && R.chance(0.3) ? R.pick(SMALL) : word(R));
  return out;
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function sentence(R, lo = 8, hi = 18, end = '.') { return cap(phrase(R, lo, hi).join(' ')) + end; }
function paragraph(R, nS = [2, 4]) {
  const out = [];
  for (let i = 0, n = R.int(nS[0], nS[1]); i < n; i++) out.push(sentence(R));
  return out.join(' ');
}

/* ── laying text into lines ────────────────────────────────────────────── */
/* Characters per line at a size: Times averages about half an em. */
const perLine = (size, indent = 0, width = PAGE.right - PAGE.left) => Math.floor((width - indent) / (size * 0.5));

/* Wrap `text` into lines no longer than `width` characters. With `hyphenate`,
   the first wrap that falls inside a long word breaks it with a hyphen, as a
   typesetter does — joinWrapped() must undo exactly that. Returns the pieces
   and whether a hyphen was used. */
function wrap(text, width, hyphenate = false) {
  const words = text.split(' ');
  const out = [];
  let cur = '', hyph = false;
  for (const w of words) {
    if (!cur) { cur = w; continue; }
    if (cur.length + 1 + w.length <= width) { cur += ' ' + w; continue; }
    const room = width - cur.length - 2;   // a space and the hyphen
    if (hyphenate && !hyph && w.length >= 8 && room >= 4 && /^[a-z]+$/.test(w)) {
      const cut = Math.min(room, w.length - 4);
      out.push(cur + ' ' + w.slice(0, cut) + '-');
      cur = w.slice(cut);
      hyph = true;
      continue;
    }
    out.push(cur);
    cur = w;
  }
  if (cur) out.push(cur);
  return { pieces: out, hyph };
}

/* A typesetter: pages, a cursor, and the records it lays. */
function Typesetter(docId, R, { running = true, columns = 1, landscape = false } = {}) {
  const pages = [], images = [];
  let pg = null, y = 0, col = 0;
  /* The page this document is set on. A portrait document uses PAGE itself,
     so it lays out exactly as before landscape existed. */
  const G = landscape ? LANDSCAPE : PAGE;
  const width = columns === 2 ? COLUMN.width : G.right - G.left;
  const left = () => PAGE.left + col * (COLUMN.width + COLUMN.gutter);
  const newPage = () => {
    pg = landscape ? { p: pages.length + 1, w: G.w, h: G.h, y0: G.y0, rotate: 90, lines: [] }
      : { p: pages.length + 1, w: G.w, h: G.h, y0: G.y0, lines: [] };
    pages.push(pg);
    y = G.top;
    col = 0;
    if (running) {
      pg.lines.push(rec(landscape ? G.h - 32 : HEADER_Y, 'Synthetic Review Series', { size: 9, font: 'Helvetica' }));
      pg.lines.push(rec(FOOTER_Y, String(pg.p), { size: 9, font: 'Helvetica' }));
    }
  };
  const rec = (yy, text, style = {}, x0 = PAGE.left) => ({
    y: +yy.toFixed(1), x0, x1: +(x0 + text.length * (style.size || 11) * 0.5).toFixed(1),
    size: style.size || 11, font: style.font || 'Times-Roman', bold: !!style.bold,
    bf: typeof style.bf === 'number' ? style.bf : 0, ink: style.ink || BLACK, text,
  });
  /* Out of room: the next column, or the next page. */
  const ensure = need => {
    if (pg && y - need >= G.bottom) return;
    if (pg && columns === 2 && col === 0) { col = 1; y = G.top; return; }
    newPage();
  };
  const t = {
    pages, images,
    get page() { if (!pg) newPage(); return pg.p; },
    get y() { return y; },
    newPage,
    /* One line; returns the page it landed on. */
    line(text, style = BODY, indent = 0) {
      const size = style.size || 11;
      ensure(size * 1.3);
      pg.lines.push(rec(y, text, style, left() + indent));
      y -= size * 1.3;
      return pg.p;
    },
    gap(k = 0.8) { if (pg) y -= (BODY.size) * k; },
    /* A horizontal rule just under the line last set: a graphic, so it goes
       in pg.rules, never in the text. Only a page that draws one has the
       field, so pages from before rules existed are unchanged. */
    rule(x0, x1) { (pg.rules = pg.rules || []).push({ y: +(y + BODY.size * 0.9).toFixed(1), x0, x1 }); },
    /* A paragraph, wrapped; the first line may carry a prefix ("12. ") and
       continuation lines an indent. Returns { pages: Set, hyph }. */
    para(text, style = BODY, { prefix = '', indent = 0, hyphenate = false } = {}) {
      const size = style.size || 11;
      const { pieces, hyph } = wrap(prefix + text, perLine(size, indent, width), hyphenate);
      const seen = new Set();
      pieces.forEach((s, i) => seen.add(t.line(s, style, i ? indent : 0)));
      return { pages: seen, hyph };
    },
    figure(id) {
      const hgt = 150;
      ensure(hgt + 20);
      const im = { id, page: pg.p, top: +y.toFixed(1), bottom: +(y - hgt).toFixed(1), x0: left(), x1: left() + Math.min(300, width - 8) };
      images.push(im);
      y -= hgt + 12;
      return im;
    },
    /* Fill the rest of the column with nothing, so the next line starts a new
       one; on a one-column page that is a new page. */
    breakPage() { y = G.bottom - 1; },
    /* A whole new page at the next line, whatever column the cursor is in.
       Lazy, as breakPage is, so a one-column document lays out exactly as it
       did before columns existed. */
    breakToPage() { col = columns - 1; y = G.bottom - 1; },
    /* Lines in order of height, left before right at the same height: what a
       line builder that sorts by y hands an engine. */
    sortByHeight() { for (const p of pages) p.lines.sort((a, b) => b.y - a.y || a.x0 - b.x0); },
    keepTogether(lines) { ensure(lines * 11 * 1.3); },
  };
  return t;
}

/* ── one question's content ────────────────────────────────────────────── */
function makeQuestion(R, n, layout, rates) {
  const nOpts = R.pick([4, 5, 5, 5]);
  const stem = [sentence(R, 10, 22), sentence(R, 6, 14), cap(phrase(R, 6, 12).join(' ')) + '?'].join(' ');
  const options = [];
  const traps = new Set();
  /* Options set side by side are short and never wrap. */
  const wrapAt = layout !== 'option-row' && layout !== 'row-wrap' && layout !== 'option-row3' && R.chance(rates.wrap) ? R.int(0, nOpts - 1) : -1;
  while (options.length < nOpts) {
    const i = options.length;
    const o = i === wrapAt ? cap(phrase(R, 22, 30).join(' ')) : cap((layout === 'row-wrap' ? phrase(R, 3, 12) : layout === 'option-row3' ? phrase(R, 2, 7) : phrase(R, 1, layout === 'option-row' ? 2 : 6)).join(' '));
    if (!options.includes(o)) options.push(o);
  }
  if (wrapAt >= 0) traps.add('wrap');
  const ci = layout === 'unanswered' ? -1 : R.int(0, nOpts - 1);
  const paras = [paragraph(R), paragraph(R)];
  if (R.chance(rates.dose)) { paras.push(`${R.int(1, 9)}.${R.int(1, 9)} mg ${phrase(R, 6, 12).join(' ')}.`); traps.add('dose'); }
  if (R.chance(rates.decoy)) {
    /* A letter that is not the answer, named the way an answer is named, but
       saying it is wrong; and "the correct answer is a <word>", the article. */
    const wrong = ci === -1 ? R.int(0, nOpts - 1) : (ci + 1 + R.int(0, nOpts - 2)) % nOpts;
    paras.push(`Option ${LETTERS[wrong]} is incorrect because ${phrase(R, 6, 12).join(' ')}. The correct answer is a ${word(R)} ${phrase(R, 3, 6).join(' ')}.`);
    traps.add('decoy');
  }
  const refs = [];
  if (R.chance(rates.reflist)) {
    for (let k = 1, m = R.int(2, 4); k <= m; k++) {
      refs.push(`${k}. ${cap(word(R))} ${LETTERS[R.int(0, 7)]}${LETTERS[R.int(0, 7)]}, ${cap(word(R))} ${LETTERS[R.int(0, 7)]}. ${sentence(R, 4, 8)} ${cap(word(R))} ${R.int(1990, 2025)};${R.int(1, 99)}:${R.int(100, 999)}-${R.int(10, 99)}.`);
    }
    traps.add('reflist');
  }
  const keyPoint = layout === 'heading' ? sentence(R, 8, 16) : '';
  const nFig = R.chance(rates.figure) ? R.int(1, 2) : 0;
  if (nFig) traps.add('figure');
  return { n, stem, options, ci, paras, refs, keyPoint, nFig, traps, layout };
}

/* The explanation as the truth states it: every paragraph the document prints
   under the question, in order, joined by newlines. An answer line, a "Key
   point:" heading word and the bare answer letter are not explanation; the
   key point's text and a key entry's rationale are. */
function truthEx(q, extra = []) {
  return [...q.paras, ...q.refs, ...(q.keyPoint ? [q.keyPoint] : []), ...extra].join('\n');
}

/* ── laying out one question in a layout ───────────────────────────────── */
function setQuestion(T, q, docId, rates, R, figSeq) {
  const L = q.layout;
  const lower = L === 'spaced' || L === 'large' || L === 'answer-key';
  const letter = i => lower ? LETTERS[i].toLowerCase() : LETTERS[i];
  const optPrefix = i => L === 'spaced' ? `${letter(i)} . ` : L === 'large' ? `${letter(i)}.  ` : `${letter(i)}. `;
  const stemStyle = L === 'large' ? LARGE : BODY;
  const hyph = R.chance(rates.hyphen);

  T.gap(1.2);
  T.keepTogether(6);
  if (L === 'heading') T.line(`Question ${q.n}`, BOLD);
  const stemPrefix = L === 'spaced' ? `${q.n} . ` : `${q.n}. `;
  const startPage = T.page;
  const s = T.para(q.stem, stemStyle, { prefix: stemPrefix, hyphenate: hyph });
  if (s.hyph) q.traps.add('hyphen');
  if (s.pages.size > 1) q.traps.add('stem-split');
  const figures = [];
  for (let f = 0; f < q.nFig; f++) figures.push(T.figure(`${docId}-fig${figSeq.n++}`).id);
  if (L === 'row-wrap' || L === 'option-row3') {
    /* PER cells to a row, each CELL characters wide; a visual line joins the
       cells' pieces at one height. It starts at the first cell with a piece
       on it, at that cell's x0, and an empty cell between two that continue
       is blank space. */
    const PER = L === 'row-wrap' ? 2 : 3, CELL = PER === 2 ? 38 : 24, GAP = 3;
    for (let i = 0; i < q.options.length; i += PER) {
      const cells = [];
      for (let k = i; k < Math.min(i + PER, q.options.length); k++) cells.push(wrap(`${LETTERS[k]}. ${q.options[k]}`, CELL).pieces);
      for (let r = 0; r < Math.max(...cells.map(c => c.length)); r++) {
        const bits = cells.map(c => c[r] || '');
        const first = bits.findIndex(b => b);
        const text = bits.slice(first).map(b => b.padEnd(CELL)).join(' '.repeat(GAP)).trimEnd();
        T.line(text, BODY, first * (CELL + GAP) * BODY.size * 0.5);
      }
    }
    q.traps.add(L);
  } else if (L === 'option-row') {
    /* Pack options into rows as wide as the line allows, set apart by a run
       of three to five spaces: the gap the importer keeps as three. */
    const width = perLine(BODY.size);
    let row = '';
    const rows = [];
    q.options.forEach((o, i) => {
      const cell = `${LETTERS[i]}. ${o}`;
      const sep = ' '.repeat(R.int(3, 5));
      if (row && row.length + sep.length + cell.length <= width) row += sep + cell;
      else { if (row) rows.push(row); row = cell; }
    });
    rows.push(row);
    /* Options are at most two words, so every question shares a line. */
    q.traps.add('option-row');
    rows.forEach(r => T.line(r, BODY));
  } else q.options.forEach((o, i) => {
    let style = BODY;
    if (L === 'ink') style = { ...BODY, ink: i === q.ci ? BLUE : BLACK };
    if (L === 'bold') style = i === q.ci ? { ...BOLD } : BODY;
    if (T.para(o, style, { prefix: optPrefix(i), indent: 18 }).pages.size > 1) q.traps.add('option-split');
  });
  if (L === 'answer-key' || L === 'book-key' || L === 'key-grid' || L === 'grid-columns' || L === 'key-table' || L === 'table-ruled' || L === 'table-pages' || L === 'table-bare' || L === 'table-merged') return { startPage, figures };

  T.gap();
  if (L === 'heading') { T.line(`Answer: ${LETTERS[q.ci]}`, BOLD); T.gap(); }
  if (L === 'spaced') { T.line(`(${letter(q.ci)})`, BODY); T.gap(); }
  if (L === 'large') { T.line(`Answer: ${letter(q.ci)}`, BODY); T.gap(); }

  const exPages = new Set();
  q.paras.forEach((p, k) => {
    /* The page-break trap: the last explanation paragraph starts on a fresh
       page, as a long explanation does when it outruns the page. */
    if (k === q.paras.length - 1 && k > 0 && R.chance(rates.pagebreak)) { T.breakPage(); q.traps.add('pagebreak'); }
    const r = T.para(p, BODY, { hyphenate: hyph && k === 0 });
    if (r.hyph) q.traps.add('hyphen');
    r.pages.forEach(x => exPages.add(x));
    T.gap();
  });
  for (const ref of q.refs) T.para(ref, { ...BODY, size: 9 }, { indent: 14 });
  if (q.refs.length) T.gap();
  if (q.keyPoint) { T.para(q.keyPoint, BODY, { prefix: 'Key point: ' }); T.gap(); }
  if (L === 'inline' || L === 'two-column' || L === 'option-row' || L === 'row-wrap' || L === 'option-row3' || L === 'landscape') { T.line(`Answer: ${LETTERS[q.ci]}`, BODY); T.gap(); }
  return { startPage, figures };
}

/* ── a key printed as a table, ruled on every side or run over pages ─────── */
function setTable(T, qs, R, layout) {
  const ruled = layout === 'table-ruled', paged = layout === 'table-pages';
  const CH = BODY.size * 0.5;
  const gap = ' '.repeat(ruled ? 2 : 3);
  const W = [8, 6];                                   // Question, Answer; Topic takes the rest
  const c1 = W[0] + gap.length, c2 = c1 + W[1] + gap.length;
  const topicWidth = 34;
  const x0 = PAGE.left, x1 = PAGE.left + (c2 + topicWidth) * CH;
  const pageOf = p => T.pages[p - 1];
  const seg = new Map();                               // page → { top, bottom } of its part of the table
  const hrule = () => { T.rule(x0, x1); const pg = pageOf(T.page); const r = pg.rules[pg.rules.length - 1];
    const s = seg.get(pg.p); s.bottom = r.y; };
  const header = () => {
    const p = T.line(`${'Question'.padEnd(W[0])}${gap}${'Answer'.padEnd(W[1])}${gap}Topic`, BOLD);
    const y = pageOf(p).lines[pageOf(p).lines.length - 1].y;
    seg.set(p, { top: +(y + BODY.size).toFixed(1), bottom: y });
    hrule();
  };
  header();
  for (const { q } of qs) {
    const topic = cap(phrase(R, paged ? 8 : 2, paged ? 12 : 4).join(' '));
    const pieces = paged ? wrap(topic, topicWidth).pieces : [topic];
    if (paged && T.y - pieces.length * BODY.size * 1.3 - BODY.size < PAGE.bottom) {
      T.breakToPage();
      T.line('Answer key (continued)', BOLD);
      T.gap();
      header();
    }
    T.line(`${String(q.n).padEnd(W[0])}${gap}${LETTERS[q.ci].padEnd(W[1])}${gap}${pieces[0]}`, BODY);
    for (const more of pieces.slice(1)) T.line(more, BODY, c2 * CH);
    hrule();
  }
  if (ruled) {
    /* Verticals at both edges and midway through each column gap, over each
       page's part of the table. */
    const xs = [x0 - CH, x0 + (c1 - gap.length / 2) * CH, x0 + (c2 - gap.length / 2) * CH, x1];
    for (const [p, s] of seg) for (const x of xs) pageOf(p).rules.push({ x: +x.toFixed(1), y0: s.bottom, y1: s.top });
  }
}

/* No header row and no rules: the title, then the rows. */
function setBareTable(T, qs, R) {
  for (const { q } of qs) T.line(`${String(q.n).padEnd(8)}   ${LETTERS[q.ci].padEnd(6)}   ${cap(phrase(R, 2, 4).join(' '))}`, BODY);
}

/* A Chapter column merged down over each chapter's rows. */
function setMergedTable(T, qs, R) {
  const CH = BODY.size * 0.5, gap = '   ';
  const W = [10, 8, 6];                                // Chapter, Question, Answer; Topic takes the rest
  const c1 = W[0] + gap.length;                        // where the Question column starts
  const x0 = PAGE.left, x1 = PAGE.left + (c1 + W[1] + W[2] + 2 * gap.length + 34) * CH;
  T.line(`${'Chapter'.padEnd(W[0])}${gap}${'Question'.padEnd(W[1])}${gap}${'Answer'.padEnd(W[2])}${gap}Topic`, BOLD);
  T.rule(x0, x1);
  qs.forEach(({ q, chapter }, i) => {
    const first = i === 0 || qs[i - 1].chapter !== chapter;
    const last = i === qs.length - 1 || qs[i + 1].chapter !== chapter;
    const rest = `${String(q.n).padEnd(W[1])}${gap}${LETTERS[q.ci].padEnd(W[2])}${gap}${cap(phrase(R, 2, 4).join(' '))}`;
    if (first) T.line(`${`Chapter ${chapter}`.padEnd(W[0])}${gap}${rest}`, BODY);
    else T.line(rest, BODY, c1 * CH);
    T.rule(last ? x0 : x0 + c1 * CH, x1);
  });
}

/* ── one document ──────────────────────────────────────────────────────── */
const DEFAULT_RATES = { wrap: 0.25, hyphen: 0.3, pagebreak: 0.15, reflist: 0.2, dose: 0.15, decoy: 0.25, figure: 0.3 };

function generateDocument({ seed, layout, id, questions = 24, rates = DEFAULT_RATES, running = true }) {
  if (!LAYOUTS.includes(layout)) throw new Error(`unknown layout ${layout}`);
  const R = rng(seed);
  const T = Typesetter(id, R, { running, columns: layout === 'two-column' ? 2 : 1, landscape: layout === 'landscape' });
  const truth = [];
  const figSeq = { n: 1 };
  T.newPage();
  T.line(`Synthetic practice set ${id}`, { ...BOLD, size: 14 });
  T.line(cap(phrase(R, 4, 8).join(' ')), BODY);
  T.breakToPage();

  if (['book-key', 'key-grid', 'grid-columns', 'key-table', 'table-ruled', 'table-pages', 'table-bare', 'table-merged'].includes(layout)) {
    /* One numbering for the book, chapter headings between, and one key at
       the end that maps back across all of it. */
    const qs = [];
    let nextChapter = 1, chapter = 0;
    for (let n = 1; n <= questions; n++) {
      if (n === nextChapter) { T.gap(1.5); T.line(`Chapter ${++chapter}`, { ...BOLD, size: 14 }); nextChapter = n + R.int(6, 10); }
      const q = makeQuestion(R, n, layout, { ...rates, reflist: 0, pagebreak: 0 });
      qs.push({ q, chapter, at: setQuestion(T, q, id, rates, R, figSeq) });
    }
    T.breakToPage();
    T.line('Answer key', BOLD);
    T.gap();
    if (layout === 'grid-columns') {
      /* Four columns, filled top to bottom, then the next column. */
      const cols = 4, rows = Math.ceil(qs.length / cols);
      for (let r = 0; r < rows; r++) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const e = qs[c * rows + r];
          if (e) cells.push(`${e.q.n}. ${LETTERS[e.q.ci].toLowerCase()}`.padEnd(8));
        }
        T.line(cells.join('    ').trimEnd(), BODY);
      }
      for (const { q, at } of qs) { q.traps.add('grid-columns'); truth.push(toTruth(q, at, [], true)); }
    } else if (layout === 'table-bare' || layout === 'table-merged') {
      (layout === 'table-bare' ? setBareTable : setMergedTable)(T, qs, R);
      for (const { q, at } of qs) { q.traps.add(layout); truth.push(toTruth(q, at, [], true)); }
    } else if (layout === 'table-ruled' || layout === 'table-pages') {
      setTable(T, qs, R, layout);
      for (const { q, at } of qs) { q.traps.add(layout); truth.push(toTruth(q, at, [], true)); }
    } else if (layout === 'key-table') {
      const x1 = PAGE.left + 60 * BODY.size * 0.5;
      T.line(`${'Question'.padEnd(10)}   ${'Answer'.padEnd(6)}   Topic`, BOLD);
      T.rule(PAGE.left, x1);
      for (const { q } of qs) {
        T.line(`${String(q.n).padEnd(10)}   ${LETTERS[q.ci].padEnd(6)}   ${cap(phrase(R, 2, 4).join(' '))}`, BODY);
        T.rule(PAGE.left, x1);
      }
      for (const { q, at } of qs) { q.traps.add('key-table'); truth.push(toTruth(q, at, [], true)); }
    } else if (layout === 'key-grid') {
      /* Five or six entries to a line; no rationale, so no explanation. */
      const per = R.int(5, 6);
      for (let i = 0; i < qs.length; i += per) {
        T.line(qs.slice(i, i + per).map(({ q }) => `${q.n}. ${LETTERS[q.ci].toLowerCase()}`).join('    '), BODY);
      }
      for (const { q, at } of qs) {
        q.traps.add('key-grid');
        truth.push(toTruth(q, at, [], true));
      }
    } else for (const { q, at } of qs) {
      const rationale = q.paras.join(' ');
      T.para(rationale, BODY, { prefix: `${q.n}. ${LETTERS[q.ci]}. ` });
      T.gap(0.5);
      truth.push(toTruth(q, at, [rationale], true));
    }
  } else if (layout === 'answer-key') {
    /* Chapters restart at 1; each ends with its key. */
    let left = questions;
    for (let ch = 1; left > 0; ch++) {
      const size = Math.min(left, R.int(6, 10));
      left -= size;
      T.line(`Chapter ${ch}`, { ...BOLD, size: 14 });
      const qs = [];
      for (let n = 1; n <= size; n++) {
        const q = makeQuestion(R, n, layout, { ...rates, reflist: 0, pagebreak: 0 });
        const at = setQuestion(T, q, id, rates, R, figSeq);
        qs.push({ q, at });
      }
      T.breakToPage();
      T.line('ANSWERS', BOLD);
      T.gap();
      for (const { q, at } of qs) {
        const rationale = q.paras.join(' ');
        T.para(rationale, BODY, { prefix: `${q.n}. ${LETTERS[q.ci].toLowerCase()}. ` });
        T.gap(0.5);
        truth.push(toTruth(q, at, [rationale], true));
      }
      T.breakToPage();
    }
  } else {
    for (let n = 1; n <= questions; n++) {
      const q = makeQuestion(R, n, layout === 'scanned' ? 'inline' : layout, rates);
      const at = setQuestion(T, q, id, rates, R, figSeq);
      truth.push(toTruth(q, at));
    }
  }
  if (running) truth.forEach(t => t.traps.push('running'));
  if (layout === 'two-column') { T.sortByHeight(); truth.forEach(t => { t.traps.push('columns'); t.traps.sort(); }); }
  if (layout === 'landscape') truth.forEach(t => { t.traps.push('landscape'); t.traps.sort(); });
  let pages = T.pages;
  if (layout === 'scanned') {
    /* The same pages with the text layer gone: what an image-only PDF gives. */
    pages = pages.map(pg => ({ p: pg.p, w: pg.w, h: pg.h, y0: pg.y0, noText: true }));
    /* Its questions carry one trap, the missing text layer: charging the
       layout's other traps with misses no text engine could avoid would bury
       what those traps measure. */
    truth.forEach(t => { t.layout = 'scanned'; t.traps = ['no-text-layer']; });
  }
  return { id, layout, seed, pages, images: T.images, truth };
}

function toTruth(q, at, keyRationale = null, keyOnly = false) {
  return {
    n: q.n,
    stem: q.stem,
    options: q.options.slice(),
    ci: q.ci,
    /* In the answer-key layout the only explanation is the key's rationale. */
    ex: keyOnly ? keyRationale.join('\n') : truthEx(q),
    figures: at.figures,
    page: at.startPage,
    layout: q.layout,
    traps: [...q.traps].sort(),
  };
}

/* ── the corpus ────────────────────────────────────────────────────────── */
/* Every layout, `perLayout` documents each, seeds derived from `seed`. One
   extra document mixes nothing: a layout per document keeps the per-layout
   report honest, and a mixed document would only blur which layout failed. */
function generateCorpus({ seed = 1, perLayout = 2, questions = 24, layouts = LAYOUTS, rates = DEFAULT_RATES } = {}) {
  const docs = [];
  layouts.forEach((layout, li) => {
    for (let k = 0; k < perLayout; k++) {
      const s = (Math.imul(seed, 1000003) + li * 7919 + k * 104729) >>> 0;
      docs.push(generateDocument({ seed: s, layout, id: `${layout}-${k + 1}`, questions, rates }));
    }
  });
  return { version: 1, seed, perLayout, questions, docs };
}

module.exports = { LAYOUTS, TRAPS, DEFAULT_RATES, PAGE, generateCorpus, generateDocument, wrap, rng, perLine };
