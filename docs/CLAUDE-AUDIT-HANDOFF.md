# Systole audit handoff for Claude Code

Start with **T22 offline readiness**. This is the remaining infrastructure work for `drfahadkhan477-lab/drnerd`. Treat this as a point-in-time handoff and check GitHub before starting each task. Keep each change small enough for independent review.

## Starting state

The reviewed master was `f9d07ea7` (#759). The handoff branch is `codex/ipad-navigation`. It includes these changes since that master.

| Commit | Preserve |
| --- | --- |
| 5ea03094 | T24 records completed exchange timings, retries, tool follow-ups and paired cache coverage. Missing counters stay unknown. |
| 01d54af2 | T25 compares two observed weeks on-device. Incomplete observations cannot trigger a suggestion. |
| b4b1cac6 | The local Sessions back arrow and the navigation tab both reach Labs. |
| da1a4018 | Personal attribution only in private Settings. Preserve owner exemption and clear on dismissal or disconnection. |
| e5f66380 | T23 paired iPad evidence sheet in docs/IPAD.md. Device readings outstanding. |
| d591ff53 | T27 separate level-6 gzip totals with a revision. Private total strictly below 368,640 bytes. Public size report-only. |

Earlier audit work already reached master, including bank isolation and follow-up review (#745 and #752), T05 session keys, T06 Worker policy, T13–19 storage and build safeguards and T20 secret exclusions. Do not replay the old patches. Check `git log`, tests and any open reviews before declaring a gap. Do not assume a remote branch was merged merely because it exists.

## First ten minutes

1. Read AGENTS.md and CLAUDE.md before edits. Read package.json, docs/ROADMAP.md, the latest relevant entries of docs/ROADMAP-NOTES.md, and the affected code and tests.
2. Inspect `git status -sb`, fetch origin, review current master and all open PRs, including CI and unresolved review threads. Preserve unrelated work. Compare `git log --oneline origin/master..origin/codex/ipad-navigation` when the branch exists. Check for equivalent squash merges. If these changes are still pending, base new work on the handoff tip in a clean worktree. Otherwise start from current master. Coordinate any shared edits to scripts/build-pwa.js and src/app/settings.js.
3. Use Node 24, the lockfile and project Playwright browsers. Run `npm run doctor`. Use `npm ci` in a clean worktree if needed. Keep generated content, sensitive logs and private files out of Git.
4. Check the issues below against current source. Start the first confirmed gap. Write a failing synthetic regression before production edits. Keep one task per commit. Document each failed check, fix and rerun in the commit or PR.

## T22 · Accurate offline status

**Why first.** At the reviewed revision, `settingsDevice` in src/app/settings.js used a service-worker controller to describe offline availability. Registration could fail silently in scripts/build-pwa.js. A controller alone cannot prove the current build and the selected bank are recoverable offline.

- Trace the split loader, registration, generated worker, owned cache names, installation and activation in scripts/build-pwa.js. Inspect src/core/bankstore.js, src/app/settings.js, tests/verify-bankstore.js, tests/verify-pwa.js, tests/verify-settings.js and tests/verify-swlifetime-pure.js. Check actual file names on the new head.
- Distinguish unsupported or failed registration, first install pending, public shell with no bank, interrupted or unreadable import, ready core study and missing optional media. Keep connection state separate from availability. Define required entries per build type from the real current cache inventory and committed local bank state. Do not read every figure into memory or add network probes on every view.
- Prove a completed import and install survive closing and reopening offline. Verify incomplete caching resumes, an old cache cannot certify a new build, blocked IndexedDB cannot present a destructive first-import prompt, and optional image failure does not disable core study. Show a useful local recovery action. Preserve unrelated caches, existing build mismatch guards, integrity checks and the one-reload rule. Exclude APIs, redirects and Access sign-in responses.
- Test public and private-style synthetic fixtures over loopback in Chromium and WebKit. Exercise Settings before and after activation, upgrade, offline restart and reconnect. Never clear a real profile.

## T21 · No background telemetry

Use the existing browser harness and synthetic content. Install observation before navigation. Cover boot, one recoverable error, review, import, backup restore, offline recovery and reconnect. Account for service-worker traffic as well as the page. Inspect fetch, XHR, beacons, WebSocket attempts, diagnostics and persisted or queued events. Use a local deny-by-default test transport that prevents real outbound traffic. Allow only necessary scoped assets and deliberately mocked, initiated actions. Check the private identity lookup occurs only while Settings is open.

Seed distinct invented markers for stems, keys, reference text, study history and a test credential. Fail on unexpected destinations, background sends or marker disclosure. Report only the category and count. Never print a request body, key, query string or marker value. Inject one rejected send and one queued event to prove sensitivity. Add no tracking SDK, analytics consent prompt or external integration.

## T26 · Release evidence by target

Read scripts/release-check.js, tests/verify-release.js, scripts/build-public.js, docs/BUILD.md, docs/PUBLIC-APP.md and .github/workflows/verify.yml. Preserve the existing distinction between failed, incomplete and fully checked runs. Extend offline fixtures and a checklist for each target. Match expected project, candidate SHA, required jobs, build identity, provenance and artifact coverage. Reject stale SHA, wrong project, missing jobs, unknown coverage and skipped required stages. A public run must never read a private export or need private credentials. A public pass cannot certify a private release. Exercise the documented dry run with invented data. Record a known-good code version, schema compatibility and non-destructive rollback steps. Do not deploy, alter branch protection or change a live service.

## T07 · Daily-counter expiry

**Decided 22 December 2026:** the owner chose seven UTC days, today included. The Worker now sweeps (`DAILY_KEEP_DAYS`, `src/worker/apex.js`). The brief below is as it was given.

In src/worker/apex.js inspect `apex_daily`, day rollover and the existing minute sweep separately. Use tests/verify-worker.js and local SQLite fixtures. The daily counter stores one current row per identity. Design a parameterized retention experiment using integer UTC days. Keep the interval undecided until explicitly approved. Test the cutoff on either side, current and future days, concurrent increments, midnight, a repeated sweep, failed cleanup and retry. Prove current allowances never reset and counters cannot fail open. Do not expose raw identities, run a D1 migration, rotate identity keys, change production caps or choose a retention default. Continue unrelated tests while policy is pending.

## Separate decisions and evidence

- T23 device measurements require a physical iPad. Use the paired sheet in docs/IPAD.md, including five pairs per launch condition and matched battery intervals. Keep unavailable readings explicit. Linux WebKit cannot establish battery, Safari eviction, GPU pressure or real touch behavior.
- Home is a design proposal only. At 834 px portrait the synthetic pair measured 400 and 370 px. At 1024 px landscape it shrank to 320 px each. If approved separately, prototype a switch when the smaller available card drops below about 360 CSS px. Preserve first-run Welcome, answer state, readable clinical qualifiers and local scheduling. Delay a linked Pearl if it reveals an answer. Do not infer a relationship between independent daily items.
- Live AI evaluation, licensed exports, deployment and production settings require separate owner direction. Keep IndexedDB and offline ownership. No new backend, provider, billing action, external messages or dependency changes. Do not push, merge, publish or deploy without the owner's direction for your work.

## Verification and handback

Use the affected suites first. Run `npm run test:pure`, repeat calendar-sensitive checks with `TZ=America/New_York`, then `npm run suites`, `node tools/shell-map.js --check`, `node tests/verify-stats.js`, `npm run leak-guard` and `git diff --check`. Follow AGENTS.md for `npm test` and `SYSTOLE_ENGINE=webkit npm test` with synthetic fixtures. Preserve iPadOS 13.4 / Safari 13.1 compatibility. Never relax timeouts, budgets or provenance gates to get green results. Rerun a timing failure alone and report both results.

Prior evidence for orientation only: the Phase 3 logic run passed 168 suites. The Sessions and Settings suites passed 183 and 43 checks per engine. Home passed 287 checks in Chromium. Concurrent WebKit missed two short animations, then passed all 287 alone. The shell reporter has independent boundary fixtures. These are historical results, never proof for a new commit.

End each task with branch and commit, changed behavior, affected files, measured versus reused versus failed or unavailable checks, and the next concrete step. Keep the handoff to five lines, with longer evidence in the commit or PR.
