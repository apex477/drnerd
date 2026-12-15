# Release validation

`npm run release-check -- path/to/licensed-export.html` builds fresh artifacts,
runs the full standalone registry in Chromium, checks the split PWA over HTTP,
and runs the full standalone registry in WebKit.

The PWA step uses `--only pwa --pwa`. This retains the split-build browser,
Worker and cache checks without repeating the standalone registry. Both full
browser runs remain mandatory for certification. Failed steps still refuse
certification, and explicit skips still produce an incomplete result.

The gate passes `--no-record` to the verifier, so its Chromium, split and
WebKit stages all read the same existing test-count record. This prevents the
Chromium stage from changing the record before later stages have measured the
release. A separate complete green private recording run can update the record
when the owner chooses to refresh the published counts.

## Resume a private run

Run `npm run release-check -- path/to/licensed-export.html --resume` from a
clean checkout on the first run and repeat the same command after a failure
or interruption. Use one process per worktree. To pause, press Ctrl+C.
Keep the two `build/release-progress-*.json` files on the same machine.
Delete both to start over. A plain invocation always measures everything.

Each invocation rebuilds and checks the PWA. The serial standalone runs save
each passing suite locally by browser. The commit, export, standalone HTML,
Node, platform, Playwright version and browser executables must match for
reuse. Changed inputs start new measurements. Failed and interrupted suites
run again. Diagnostic reruns never earn credit. A damaged checkpoint blocks
verification until removed. The report counts resumed suites separately.
Certification clears the checkpoints. Dry runs and skips cannot use resume.
Earlier reports cannot seed checkpoints. Keep raw logs and licensed inputs local.
