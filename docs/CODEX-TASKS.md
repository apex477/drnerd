# Codex tasks (written 13 December 2026, master at `fc14923`)

**Current status.** These prompts describe the original assignments. The heart texture work (#690, #699),
public host scaffolding (#691), shell measurement (#692) and Android scaffolding (#694) have merged.
See [the roadmap](ROADMAP.html) for outstanding public release work under P.
For the current P7 result, run `node tests/verify-publicbudget-pure.js`. The `Public shell` line reports the
combined gzipped bytes of `index.html` and `app.js`. The per-part figures use separate compression and
cannot be summed to get that total. The owner chose reporting without a public limit.

Four tasks for Codex, picked because each has a tight specification, a check that can be seen to fail, and its own
files. Each block below is a whole prompt: paste one into one Codex task on one account. Re-read the code before acting:
line numbers drift.

**Who owns which files.** No two tasks edit the same file, except the shared records every PR touches (the suite
registry in `scripts/verify.js`, `docs/SHELL-MAP.md`), which are merged as `AGENTS.md` says.

| Task | Original scope | Original start condition |
|---|---|---|
| CX-1 Heart texture: bake the finish, then hero and inspect levels (DESIGN-PLAN H1, H2) | `scripts/medical-asset.js`; the medical-heart lines of `scripts/build-pwa.js` and `scripts/assemble-app.js`; `src/ui/medical-viewer.mjs`; `src/ui/medicalheart.js`; `tests/verify-heroheart-pure.js`; `tests/_medical-heart.js`; new `tests/verify-heartasset-pure.js` | Now |
| CX-2 Public host, code side (PUBLIC-APP step 4) | `scripts/build-public.js`; new `app/legal/`; the About/link block of `src/app/settings.js`; `tests/verify-public-pure.js`; `docs/PUBLIC-APP.md` step 4 | Now |
| CX-3 A budget for the code-only shell (PUBLIC-APP step 7, last item) | new `tests/verify-publicbudget-pure.js` only | Now |
| CX-4 Android TWA scaffold (PUBLIC-APP step 5) | new `android/`; new `scripts/assetlinks.js`; a call in `scripts/build-public.js`; `docs/PUBLIC-APP.md` step 5 | After CX-2 merges |

Not for Codex: S8's views (modelling, a Claude Fable session), H3 (Blender), F2's measurement (needs the private export),
B5's and E5's iPad sessions, the private build, the deploy, and every owner decision.

**Codex environment setup script** (the same for all four):

```sh
npm ci
npx playwright install --with-deps chromium webkit
npm run hooks
npm run doctor
```

---

## CX-1: Heart texture, bake the finish at build time, then hero and inspect levels of detail

```text
Repository: drfahadkhan477-lab/drnerd, branch from master. Read AGENTS.md first and follow it exactly; read
tasks/lessons.md. Then read docs/DESIGN-PLAN.md sections B and F (rows H1 and H2), docs/DESIGN-PLAN.md, "3D heart handoff",
scripts/medical-asset.js, src/ui/medical-viewer.mjs (finishFromColour, embeddedImages, the loader and the Inspect
viewer), src/ui/medicalheart.js (HERO_MEDICAL_ASSET), the medical-heart lines of scripts/build-pwa.js (search
"medicalAsset") and scripts/assemble-app.js (search "loadMedicalAsset"), scripts/heart-bake.js and scripts/prep-glb.js
(reuse what they already do), tests/verify-heroheart-pure.js and tests/_medical-heart.js.

Facts measured on fc14923: assets/medical-heart/heart.glb (CC BY 4.0, may be read and rewritten) is one mesh, one
material with only a baseColorTexture (a 2048x2048 JPEG), metallicFactor 0, roughnessFactor 0.5. At every mount the
viewer draws that colour into a 1024 px canvas and runs finishFromColour over every pixel to make a
metal-roughness map (G = roughness, B = metalness). The hero and the Inspect viewer both load the same 2048 px colour.

Two PRs, in this order, both yours. Open each as a draft early with the handoff block in ROADMAP.md; alias "codex-cx1".

PR 1 (H1), branch codex/heart-bake-finish: bake the finish at build time.
- At build time (loadMedicalAsset, which both the single-file and split builds call), write the metal-roughness map
  into the GLB as the material's pbrMetallicRoughness.metallicRoughnessTexture (1024 px, PNG or JPEG, flipY false
  semantics as now), with metallicFactor 1 and roughnessFactor 1, exactly as the viewer sets them today.
- Make it from the same arithmetic as finishFromColour. The surest way to the same pixels is to run that function's
  arithmetic in Playwright's Chromium (already a devDependency) on the decoded colour at 1024 px; a pure-Node decoder is
  acceptable only as a pinned devDependency and only if its output matches within the tolerance below. No new runtime
  dependency in the app.
- Delete the runtime loop: the viewer must not call getImageData or build a CanvasTexture finish. Keep a model that has
  no metallicRoughnessTexture (an R2 master someone passes in SYSTOLE_HERO_GLB) rendering: bake it in the same build
  step, so the viewer never needs the loop.
- Keep the 3 MiB and 90,000-triangle budgets in medical-asset.js; the baked GLB must fit them. If it does not, stop and
  report the measured sizes: never raise a budget.
- Checks (new tests/verify-heartasset-pure.js, registered in scripts/verify.js and in PENDING_RECORD; never edit
  tests/test-stats.json): (a) the built GLB's material has a metallicRoughnessTexture of 1024x1024 and factors 1 and 1;
  (b) its pixels equal finishFromColour's output computed in the browser from the same colour, mean absolute
  difference per channel at most 1/255 and no pixel off by more than 3/255 (state the measured values in the PR);
  (c) medical-viewer.mjs, read through tests/_source.js with comments blanked, contains no getImageData.
  For each, inject the defect (skip the bake; change one coefficient of the arithmetic, e.g. .34 to .30; put a
  getImageData call back), watch that check's own FAIL line, restore, and paste the evidence in the PR. Use the
  seen-to-fail subagent if your harness has it.
- Visual: render the hero before and after in Chromium (scripts/heart-shots.js or tools/design-shots.js) in Daylight,
  Midnight and Foundry; attach the pairs to the PR. They must look the same.

PR 2 (H2), branch codex/heart-lod, after PR 1 merges: hero and Inspect levels of detail.
- The hero takes a 1024 px colour texture; only Inspect the engine (opened from Settings' Home heart) loads the 2048 px
  one. Produce both at build time from the one source; the hero's GLB must not carry the 2048 px image.
- The hero must not fetch or inline the 2048 px asset until Inspect is opened. In the single-file build both are
  inlined, so measure the single-file size and say so; in the split build the large one is its own file under content/.
- Record the per-level byte and pixel budgets as constants in scripts/medical-asset.js and assert them in
  verify-heartasset-pure. Measure, then set each budget to the measured value plus at most 5%, and write the measured
  values in the PR; if the shell budget in tests/verify-pwa.js (340 KiB, the owner's) would be exceeded, stop and report.
- Checks, each seen to fail: hero GLB colour is 1024x1024; Inspect's is 2048x2048; a browser check (extend the suite
  that already opens Inspect, found by searching tests/ for "Inspect") that the hero page made no request for and holds
  no inline copy of the large asset before Inspect opens, and did after.

Both PRs: npm run test:pure, node tools/shell-map.js --check, node tests/verify-stats.js and npm run leak-guard before
every push; iterate in Chromium with the affected suites only (verify-homepager, verify-heroheart-pure, the Inspect
suite); run SYSTOLE_ENGINE=webkit on the affected browser suites once at the end. Report "N measured now, M reused"
as printed. Do not touch scripts/build-public.js, app/legal/, android/ or any file other than those listed above and
the shared records. End with AGENTS.md's five-line handoff and update DESIGN-PLAN.md's H1/H2 rows with a "Done" line in
the style of the others (no unguarded counts).
```

---

## CX-2: Public host, code side (PUBLIC-APP step 4)

```text
Repository: drfahadkhan477-lab/drnerd, branch codex/public-host from master. Read AGENTS.md first and follow it
exactly; read tasks/lessons.md, docs/PUBLIC-APP.md (whole), scripts/build-public.js (whole), the --public paths of
scripts/build-pwa.js (read only; do not edit that file), scripts/csp.js and tests/verify-public-pure.js. Open a draft PR
early with the handoff block in ROADMAP.md; alias "codex-cx2".

Goal: everything step 4 needs except what only the owner can do (create the Cloudflare project, deploy, decide the
byline). After this PR, `npm run build:public` produces a folder the owner can upload to a new Pages project with no
Access and no secrets.

1. Legal pages, as static HTML under app/legal/ (privacy.html, terms.html, disclaimer.html), styled by a small
   stylesheet of their own that uses the app's tokens' light and dark values (pair every dark rule with its Auto twin,
   AGENTS.md). Plain, short, true statements only:
   - Privacy: the app collects nothing and has no server of its own; study data stays in the browser's storage on the
     device; Apex requests go from the device directly to the AI provider whose key the user entered, under that
     provider's terms; a backup file goes only where the user saves it. Read src/ for anything that contradicts a
     sentence before writing it (fetch( calls, analytics, error reporting); if something does, write what it does.
   - Terms: provided as is, no warranty; the user is responsible for the rights to any bank they import.
   - Disclaimer: for medical education only; not clinical advice; not a substitute for guidelines, prescribing
     information or a clinician's judgement; AI answers can be wrong.
   Mark the effective date and leave a clearly marked placeholder for a contact address; do not invent one.
2. scripts/build-public.js copies app/legal/ into build/public/dist/legal/ and refuses the build (exit 1, saying which)
   if any of the three pages is missing from the output.
3. Links: the public app's Settings (or wherever its About sits; search src/app/settings.js) shows links to the three
   pages only when window.SYSTOLE_PUBLIC is set; the private build is byte-identical apart from nothing. If that needs
   a change in src/app/settings.js, keep it to the link block.
4. Byline: add an option to build-public.js, `--byline keep|hide` (default keep, today's behaviour), that hides the
   header's owner name and credentials in the public build when hide. Do not choose for the owner.
5. The policy: the legal pages must load under the public build's _headers CSP with no violation; they carry no
   inline script.
6. A wrangler/Pages note: add to docs/PUBLIC-APP.md step 4 the exact owner commands (a new Pages project name of the
   owner's choosing, e.g. systole-public; `npx wrangler pages deploy build/public/dist --project-name <name>`), and
   state that no Access policy and no secret is to be attached. Do not run any deploy.

Checks, in tests/verify-public-pure.js (owned by you) and the browser suite that already loads the public build
(search tests/ for "SYSTOLE_PUBLIC"): build output contains the three pages; build refuses with one removed; the links
show in the public build and are absent in the private synthetic build; --byline hide removes the name from the header
and keep leaves it; each legal page loads with zero CSP violations. Inject each defect, watch the check's own FAIL
line, restore, paste the evidence in the PR. New suites go in scripts/verify.js and PENDING_RECORD; never edit
tests/test-stats.json.

Before every push: npm run test:pure, node tools/shell-map.js --check (write it again if you touched the shell),
node tests/verify-stats.js, npm run leak-guard. Chromium while iterating; WebKit once at the end on the suites you
touched. Do not touch scripts/build-pwa.js, scripts/medical-asset.js, src/ui/, android/, or
tests/verify-publicbudget-pure.js. End with AGENTS.md's five-line handoff and mark step 4's code side done in
docs/PUBLIC-APP.md, listing what remains for the owner.
```

---

## CX-3: A budget for the code-only shell (PUBLIC-APP step 7, last item)

```text
Repository: drfahadkhan477-lab/drnerd, branch codex/public-budget from master. Read AGENTS.md first and follow it
exactly; read tasks/lessons.md, docs/PUBLIC-APP.md step 7, tests/verify-pwa.js (the 340 KiB shell budget and the long
comment above it on why the budget is measured the way it is), scripts/build-public.js (read only) and
scripts/test-public.js. Open a draft PR early; alias "codex-cx3".

Problem: verify-pwa holds the split build's shell to the owner's 340 KiB, measured the way that comment explains. The
code-only build that `npm run build:public` makes is larger (it also carries the zip reader, the bank store and the
importer), and nothing checks it against any budget.

Do:
1. A new pure suite, tests/verify-publicbudget-pure.js, that runs (or reuses, if the suite cache allows it; read
   docs/BUILD.md "Reusing a pass") `npm run build:public` into its own temporary folder, then measures the code-only
   shell exactly as verify-pwa measures its shell (same file, same unit, same compression setting; import or share
   the measuring function rather than copying it, so the two cannot drift).
2. The budget: measure on current master first. If the code-only shell is at or under 340 KiB, the budget is 340 KiB
   (the owner's existing allowance) and the suite asserts it. If it is over, do not invent a raise: the suite prints the
   measured size, the PR states it, and the budget stays a named constant set to null with a comment saying it awaits
   the owner's number; the suite then fails only on a null-free regression you can define (e.g. the build failing to
   produce the file). Say which case you are in, with the measured bytes, at the top of the PR.
3. Also report, without asserting, the code-only shell's size broken down by its largest inlined parts, so the owner
   can decide.
4. Register the suite in scripts/verify.js (description in the house style: what it holds, not how) and in
   PENDING_RECORD; add it to the workflow's pure list the way other pure suites are added (read
   .github/workflows/verify.yml; never rename a job's name:). Never edit tests/test-stats.json.

Seen to fail: lower the constant to one byte under the measured size (in a scratch edit only), watch the suite's own
FAIL line, restore; and make the build step write no shell, watch it FAIL, restore. Paste both in the PR. Never move
the threshold to turn the suite green.

Before every push: npm run test:pure, node tools/shell-map.js --check, node tests/verify-stats.js, npm run leak-guard.
Touch only the new suite, its registry line and the workflow line. Do not edit scripts/build-public.js,
scripts/build-pwa.js or tests/verify-pwa.js. End with AGENTS.md's five-line handoff and one line under step 7 in
docs/PUBLIC-APP.md saying the budget is checked (or awaits the owner's number).
```

---

## CX-4: Android Trusted Web Activity scaffold (PUBLIC-APP step 5); start only after CX-2 has merged

```text
Repository: drfahadkhan477-lab/drnerd, branch codex/android-twa from master (which must already contain CX-2's public
host work; check docs/PUBLIC-APP.md step 4 says its code side is done, otherwise stop). Read AGENTS.md first and follow
it exactly; read tasks/lessons.md, docs/PUBLIC-APP.md steps 4 to 6, scripts/build-public.js and the public build's
manifest (search scripts/build-pwa.js for "manifest", read only). Open a draft PR early; alias "codex-cx4".

Goal: everything for a Trusted Web Activity that can be committed without the owner's keys, so the owner only has to
run Bubblewrap and sign.

1. android/twa-manifest.json: a Bubblewrap manifest template generated from the public build's web manifest (name,
   short name, theme and background colours, icons, start URL, display, orientation as the manifest has them),
   package id `com.systole.app` as a placeholder the owner may change, host read from an env var
   SYSTOLE_PUBLIC_HOST with no default (the script refuses without it). No signing key, keystore, password or
   fingerprint is committed; .gitignore android/*.keystore, android/*.jks, android/build/ and *.aab.
2. scripts/assetlinks.js: given SYSTOLE_ANDROID_SHA256 (one or more colon-separated SHA-256 fingerprints, validated
   for format) and the package id, writes .well-known/assetlinks.json in Google's Digital Asset Links format.
   build-public.js calls it when that env var is set and writes build/public/dist/.well-known/assetlinks.json; without
   it, it writes nothing and says so. The public _headers must serve that file as application/json (check the CSP and
   headers do not block it).
3. docs/PUBLIC-APP.md step 5: the owner's exact steps (install Bubblewrap, `bubblewrap init --manifest
   https://<host>/manifest.webmanifest` or from android/twa-manifest.json, keep the upload key outside the repo, enrol
   in Play App Signing, take the app-signing key's SHA-256 from Play Console, rebuild the public site with
   SYSTOLE_ANDROID_SHA256 set, deploy, verify with Google's Digital Asset Links tester, `bubblewrap build` for the AAB).
   Check each command against Bubblewrap's current documentation before writing it; do not invent flags.

Checks, pure (new tests/verify-assetlinks-pure.js, registered in scripts/verify.js and PENDING_RECORD; never edit
tests/test-stats.json): the JSON for a known fingerprint equals a literal written in the test; a malformed fingerprint
is refused; without the env var the public build has no .well-known/assetlinks.json; with it, the file is there and
parses; the twa manifest's colours and icons equal the web manifest's. Inject each defect, watch the check's own
FAIL line, restore, paste the evidence in the PR.

Before every push: npm run test:pure, node tools/shell-map.js --check, node tests/verify-stats.js, npm run leak-guard.
Touch only android/, scripts/assetlinks.js, the one call in build-public.js, .gitignore, the new suite and its
registry line, and docs/PUBLIC-APP.md step 5. End with AGENTS.md's five-line handoff.
```
