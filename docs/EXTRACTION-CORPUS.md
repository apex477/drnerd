# The synthetic extraction corpus

`tools/corpus/` measures a question-bank extraction engine against documents
whose every question, option, key, explanation and figure is known. None of
it is anyone's licensed text: the words are invented syllables, and the
layouts are generic shapes of printed question banks, named for their shape
and never for a publisher.

```sh
npm run corpus                                # older-acc, seed 1
node tools/corpus/run.js --engine path/to/engine.js --seed 3 --errors
node tools/corpus/run.js --json report.json --write-corpus corpus.json
node tests/verify-corpus-pure.js              # the generator and scorer themselves
```

## The parts

| File | What it does |
| --- | --- |
| `tools/corpus/generate.js` | Seeded generator. Each document is pages of line records in the form `tools/older-acc.js` takes, plus image records and a `truth` list. |
| `tools/corpus/score.js` | Pairs an engine's questions with the truth by stem words, never by number, and counts every kind of error. |
| `tools/corpus/engines.js` | Adapters to the one output shape the scorer reads. `older-acc` is master's importer; `none` is the floor. |
| `tools/corpus/run.js` | The report: a row per layout, the wrong-key count first, errors by trap. |
| `tests/verify-corpus-pure.js` | Proves the truth is what the pages print, and that each scorer count moves on its own defect. |

## Plugging in an engine

A module exporting `extract(doc)` that returns, per document,
`[{ n, stem, options: [text], ci, ex, figures: [image id] }]`, with `ci` -1
for a question left ungraded. Pass its path to `--engine`. The corpus and the
scorer do not change for a new engine, so two engines' reports compare
directly.

## Layouts that stress more than one rule

- **two-column**: the inline layout set in two columns. The engine gets the
  lines in order of height on the page, left before right at the same
  height, as a line builder that sorts by y produces them. A stem, its
  options and its explanation are interleaved with the other column's lines,
  and a figure in the right column sits at the height of left-column text.
- **book-key**: one numbering across chapter headings, no answers in the
  body, and a single "Answer key" section at the end of the book. A key
  entry has to map back across the whole document.
- **option-row**: short options set several to a line, `A. Xxx   B. Yyy`,
  three to five spaces apart.
- **key-grid**: the book-key layout with no rationale anywhere. Its key is a
  grid of five or six `n. c` entries to a line, and the questions have no
  explanation, so an engine must not attach one.
- **row-wrap**: options two to a row in cells, long enough to wrap inside
  their cells. One line record holds the start of A, a gap, then the start
  of B. The next record holds both continuations. A continuation of the
  right cell alone starts at that cell's x0.
- **grid-columns**: the key-grid key filled down four columns, so a line
  reads `1. c   7. a   13. d   19. b`.
- **key-table**: the key as a ruled table: a `Question   Answer   Topic`
  header, then one row per question (`12   C   topic words`). Rows have no
  point after the number. Each rule is a graphic in the page's
  `rules: [{ y, x0, x1 }]`, a field only pages that draw a rule have. The
  topic is not an explanation.
- **table-ruled**: the key table ruled on every side. It has vertical rules
  at both edges and between columns, stored as `{ x, y0, y1 }` alongside the
  horizontal `{ y, x0, x1 }`. With rules doing the separating, the columns
  are only two spaces apart in the text.
- **table-pages**: a key table whose topics wrap onto a second line at the
  topic column, so it runs over pages. Each later page repeats
  `Answer key (continued)` and the header row.
- **option-row3**: the row-wrap layout with three narrower cells to a row. A
  line can start at the middle or right cell's x0.
- **table-bare**: the key table with no header row and no rules. Only the
  "Answer key" title sits above the rows.
- **table-merged**: a Chapter column whose cell is merged down over its
  chapter's rows. A chapter's first row opens `Chapter 2   9   C …`, and its
  other rows start at the Question column's x0. Rules inside a chapter start
  at that column; the rule under a chapter's last row runs full width.
- **landscape**: the inline layout on 792 × 612 pages marked `rotate: 90`.
  The line records use the turned page's coordinates, so lines run longer
  than a portrait page allows, and the running lines sit at the landscape
  page's own top and bottom.

New layouts are appended to the end of `LAYOUTS`. A document's seed comes
from its layout's position in that list, so an appended layout leaves every
existing document byte-identical and earlier reports stay comparable.

## Reading the report

The first number is **wrong keys**: questions handed out graded with a key
that is not the document's. That count is the sum of three:

- **wrong**: the document answers it, the engine keyed another option
- **invented**: the document answers it nowhere, the engine keyed one
- **spurious graded**: a question the document does not have, keyed

Ungraded and missed questions cost coverage, not correctness, and are
reported apart. For medical study material a wrong key is the expensive
error: it teaches the wrong thing. An ungraded question only costs the
reader a moment.

**Traps** say where errors come from. Every question records the traps it
carries: a wrapped option, a hyphenated word, an explanation across a page
break, a numbered reference list, a paragraph that opens with a dose, a
decoy sentence naming a wrong letter, figures, running headers, and
`columns`, `option-row`, `key-grid`, `row-wrap`, `grid-columns`,
`key-table`, `table-ruled`, `table-pages`, `option-row3`, `table-bare`,
`table-merged` and `landscape` for every question in those layouts. Two traps
are recorded when the typesetter happens to produce them: a stem or an
option split across pages. A scanned document's questions carry only
`no-text-layer`, because no text engine can read them.

## What it does not do

- It sets no score thresholds. `run.js` exits 0 whatever it measures. A
  threshold belongs in a suite, with the reason for its level written beside
  it, once someone has decided what is good enough.
- It does not render PDFs. It feeds line records straight to the engine, so
  it tests the parsing rules, not pdf.js's text extraction. The scanned
  layout records only that a text layer is missing. It does not simulate
  OCR output.
- One layout per document. A mixed document would blur which layout failed.
