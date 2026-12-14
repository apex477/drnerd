# Device preflight

What was checked without an iPad, before a trial with one. It follows the
preflight record in the Memorizer repository (`memorizer/DEVICE-PREFLIGHT.md`):
each entry names the commit it was measured on and how, says what it does not
show, and keeps measured results apart from results reused or recorded earlier.
The trial itself is [IPAD-RUNSHEET.md](IPAD-RUNSHEET.md).

An entry is added, never edited into a newer one: a later run gets its own
heading with its own commit. Counts belong in the suite output and in
`tests/test-stats.json`, not here; an entry says which suites ran, where and
with what result.

## What no preflight can show

Linux Chromium and Linux WebKit are not Safari on an iPad. None of the entries
below measures battery, memory pressure on the device, Safari's storage eviction,
the Home Screen app's own process, Access sign-in on the device, or touch. Those
are the run sheet's.

## 14 December 2026

**Measured on:** branch `claude/dazzling-turing-bxyh9x` from master `1b2b11b`,
Node 22, in a cloud container; no licensed export, no iPad.

- **Access in front of the deployed address.** An unauthenticated request to
  `systole-9hq.pages.dev` (`/` and `/systole.html`) was redirected to the
  Cloudflare Access login. Measured with a plain HTTPS request; it does not show
  what the iPad's signed-in session receives.
- **Storage failure paths, in Node.** `tests/verify-store-pure.js`, with
  `tests/_fakeidb.js` (ported from Memorizer), drives `src/core/store.js`
  through a write refused by its own request, a migration whose read-back
  fails, a write held open, a write that never finishes (with and without an
  answered abort), and a stored key the session could not read. Two were
  defects and are fixed in the same change: a write that never finished held
  `flush()` for ever, and a key that could not be read was written over by the
  session's next save. Run here and under `TZ=America/New_York`; passed.
- **The store in a browser.** `verify-store`, `verify-flushguard`,
  `verify-inksave`, `verify-backup` and `verify-quietquiz` on the synthetic
  build in Chromium, measured now; passed. WebKit is not installed in this
  container: those suites' WebKit run is CI's, on the pull request.
- **Not run here:** the private build and its release gate (the laptop's), and
  every row of the run sheet.

```sh
node tests/verify-store-pure.js
TZ=America/New_York node tests/verify-store-pure.js
node scripts/verify.js <synthetic build> --only store,flushguard,inksave,backup,quietquiz --engine chromium
```
