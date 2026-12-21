# The public app

Systole for anyone, on the open web and then on Google Play. The owner's
decisions (9 December 2026):

- **Questions: import only.** The public app ships no questions. A user
  imports a bank they have the right to use. The licensed ACCSAP bank is
  never part of it, and the owner's private build and deploy are unchanged.
- **Apex: bring your own key.** No relay and no key of the owner's. A user
  types their own key, which is sent only to that provider. It is kept in the
  tab's sessionStorage unless they tick Remember, which keeps it on the
  device (`src/core/aikeys.js`, roadmap T05). A browser that restores the tab
  may restore that key too, so closing is not a guaranteed deletion
  (docs/IPAD.md, "Hosted providers").
- **Google Play first**, as a Trusted Web Activity around the public site.
  The App Store comes later and needs a Mac.

## Keeping study records separate

Back up your work before changing banks. Keep the original bank file too.
A study backup contains your records and a bank identifier, so you still
need the bank itself. Store the backup privately, preferably encrypted.

When you open a bank, Systole compares a sample of its questions with
fingerprints saved on this device. Renaming a file alone does not change
a match. A small correction can still match under the same bank ID.
Sampling helps prevent accidental mix-ups but cannot prove that every
question is identical.

- Choose **Start fresh** to keep old progress, chat, notes, ink, review
  history and exam sessions separate. To get them back, reopen the original
  bank on this device and confirm the return to its saved records.
- To reuse records after a larger revision, decline the fresh start and
  confirm adoption only if you know these are the same questions. Systole
  records that choice as an adoption. Cancel both prompts to stop.
- Older records and backups may have no bank identity. Confirm their origin
  before adopting them. Restore a backup with a different identity in the
  original bank.

The reference library and Apex memories remain shared. Separate records
consume space on the same device. Clearing site data can remove them all,
including the local index used to find records set aside earlier.

## Recovering an interrupted restore

Keep the original backup until the restore succeeds. If Systole reports an
incomplete restore, reopen the same bank, import the original file again
and review the replacement preview. For an encrypted backup, enter the
passphrase again. You can still download an emergency copy while recovery
is pending. Systole will not count that copy as a confirmed backup.

New reference images stay on this device while the app saves the records
that cite them. A retry reuses matching images and finishes the interrupted
work. Systole keeps pending images out of automatic cleanup, so they can
occupy space until you retry. Existing images remain available to other
notes. Avoid clearing site data during recovery.

## Building it

```sh
npm run build:public      # → build/public/dist, and build/public/public-sample-content.zip
node scripts/serve.js 8080 build/public/dist   # not npm run serve, which serves dist/
```

Use the normal build for release. It checks each legal page for a contact
email and refuses missing icons. The preview flag `--allow-placeholders`
is for local previews only.

`scripts/build-public.js` needs no export. It builds around an invented bank
(`scripts/synthetic-export.js`) only because the build's inputs need a bank;
`build-pwa.js --no-content` takes the bank out of the upload. Every step
writes under `build/public/`, so on the owner's laptop it cannot replace
`content/`, `dist/`, `build/systole.html` or `source/`'s package.

`build-pwa.js --public` (which needs `--no-content`, `--content` and `--out`)
differs from the owner's code-only build in four ways:

| | Owner's build | Public build |
|---|---|---|
| `_worker.js` (Apex relay, Access check) | ships | not shipped |
| Header policy | set by the Worker | `_headers` |
| Apex | hosted Gemini or Claude, or a typed key | a typed Gemini key only (`ApexWire.noRelay`) |
| Import screen | names `tools/pack-content.js` | addressed to anyone |

`build-public.js` then reads back what it wrote and refuses the build if it
finds a bank, figures, notes, a `_worker.js`, missing legal pages or stylesheet,
a legal page still reading "[owner to add contact address]", an icon that the
manifest or the iOS link names and the build does not hold, a model other than
the bundled heart's two levels, no `_headers`, or a flag that did not reach the
app or loader. It also runs every step without `SYSTOLE_HERO_GLB`, so a model
named on the laptop for the owner's build cannot reach the public one.
`tests/verify-public-pure.js` holds those refusals and `build-pwa.js`'s guards; `verify-apexwire-pure` and
`verify-apexsetup-pure` hold what the flag does to Apex.

`public-sample-content.zip` is the invented bank, packed for import. It holds
placeholder text, not medicine. Use it to test the app and give it to a
store reviewer.

## Check the public target

Use this alongside the [private host checklist](IPAD.md#check-every-host-before-a-private-release).
Keep public, private and preview origins distinct so browser storage and
service workers cannot cross between them.

| Target | Required check |
|---|---|
| Public production (`learn.example.invalid`) and each public preview or alias | Confirm the selected project, its domains and upload root `build/public/dist`. Require public and code-only flags, the intended header policy, legal pages and only approved public files. Review the actual inventory, including hidden files and links. |
| Signed-out browser | On a synthetic build, check GET and HEAD for the public shell. No private bank or figure may be returned. Verify the import screen, a local synthetic import and offline reopening. Check response types because a missing file can return a fallback page. |
| Identity and API | No `_worker.js`, hosted identity, provider proxy, provider secrets, Access bypass or private D1 binding. A fallback page at an API path does not establish that a relay exists. Check the project configuration as well. |
| Private origin | Never point a public name at the private project or reuse an origin that held a licensed installation. Confirm the separate owner-only policy. |

The split builder declares the assets it intends to ship and hashes the
bundled model bytes in memory. The public builder checks that list against
the files on disk, rejects links and saves SHA-256 digests beside the upload
in `build/public/public-inventory.json`. Keep this file and the sample ZIP
outside `dist`. Treat the inventory as a local build record. Anyone who can
replace both the files and the record can defeat this comparison.

Set `SYSTOLE_PUBLIC_PROJECT` independently to the reviewed public project
name in the release environment. Run `--check-target` with the exact name
and path you intend to pass to Wrangler. It rechecks the inventory and
public build rules locally and rejects a target mismatch. It cannot check
the signed-in Cloudflare account. A direct Wrangler command skips this step.

Stop if any host, file, binding or right to distribute is unaccounted for.
Record only the revision, date, target class and pass or hold decision.
These are release checks. A local build cannot verify live routing.

## What is left, in order

1. **Done: the public build** (this document's first PR).
2. **Done: a user's own bank, imported in the app.** The import screen
   takes a CSV, TSV or JSON file, or a .zip of one with a `figures/` folder,
   as well as a package. `src/core/bankimport.js` is
   `scripts/import-bank.js`'s reader, moved so that the app runs it too; the
   app turns the file into a package and checks it with `BankPack.validate`
   like any other. The bank is named after the file. A file with no chapter
   column puts every question in a chapter of that name. The columns are
   listed at the head of `scripts/import-bank.js`.
   `verify-bankimport-pure` and `verify-bankstore` hold this.
3. **Done: Home with a bank that has no notes.** An imported bank has no
   reference notes, so Home has no pearl. On an iPad on its side the
   question and the introduction ran under the hero, and upright they
   filled only the left half. Two CSS rules lost on specificity;
   `verify-homepager` now measures Home with no pearl at four iPad sizes.
4. **Public host — code complete.** The upload includes privacy, terms and
   medical disclaimer pages. The public Settings footer links to them.
   The pages in `app/legal/` carry the approved contact email and retain
   their original effective date. The default keeps the name and credentials.
   To omit them from the header, use
   `npm run build:public -- --byline hide` instead of the build command below.
   The Settings copyright stays in place.

   On the owner's machine, choose a fresh project name (replace
   `systole-public` throughout). Sign in and create a Direct Upload
   project separate from the private `systole` project. Attach **no Access
   policy and no secrets**. Run the deployment from `master` after merge.

   ```sh
   npx wrangler login
   npx wrangler pages project create systole-public --production-branch master
   project=systole-public
   folder=build/public/dist
   npm run build:public -- --byline keep &&
     node scripts/build-public.js --check-target "$project" "$folder" &&
     npx wrangler pages deploy "$folder" --project-name "$project"
   ```

5. **Android.** Use the public HTTPS site from step 4. Choose your permanent Android
   application ID before the first Play upload. Replace the placeholder
   `com.systole.app` in `android/twa-manifest.json` if needed. The public build
   reads that file's `packageId` for Digital Asset Links. Use that same ID in
   Bubblewrap and Play Console.

   From the repository root install the [Bubblewrap CLI](https://github.com/GoogleChromeLabs/bubblewrap/tree/main/packages/cli)
   (commands checked with 1.28.1). Set the DNS name only, without a scheme,
   path or trailing slash. Replace the example with your deployed host.

   ```sh
   npm i -g @bubblewrap/cli@1.28.1
   export SYSTOLE_PUBLIC_HOST='replace-with-your-public-host.example'
   ```

   On the Windows laptop, in PowerShell, `export` does not exist: set the
   variable for that window with `$env:`. Every command below that reads
   `${SYSTOLE_PUBLIC_HOST}` reads `$env:SYSTOLE_PUBLIC_HOST` there.

   ```powershell
   npm i -g @bubblewrap/cli@1.28.1
   $env:SYSTOLE_PUBLIC_HOST = 'replace-with-your-public-host.example'
   ```

   Choose **one** starting point. On first use, follow Bubblewrap's JDK and
   Android SDK prompts. Keep the upload keystore and a secure backup outside
   the checkout. Enter passwords at the prompts only.

   * **New upload key or hosted manifest.** In a new directory outside the
     repository run the following. Confirm the package ID, host and start
     path. When asked, give the absolute path to your external upload
     keystore and its alias. Bubblewrap can create the key for you.

     ```sh
     bubblewrap init --manifest "https://${SYSTOLE_PUBLIC_HOST}/manifest.webmanifest"
     ```

     ```powershell
     bubblewrap init --manifest "https://$env:SYSTOLE_PUBLIC_HOST/manifest.webmanifest"
     ```

   * **Existing upload key and local template.** From the repository root,
     generate a fresh local copy from the public build. The generator refuses
     a missing host and will not overwrite your local manifest. The tracked
     template can be refreshed after web manifest changes with
     `node scripts/assetlinks.js --template`.

     ```sh
     npm run build:public
     node scripts/assetlinks.js
     cd android/build
     ```

     Add a top-level `"signingKey": {"path": "/absolute/path/to/upload.jks", "alias": "your-alias"}`
     **only** in that ignored copy of `twa-manifest.json`. Run
     `bubblewrap update --skipVersionUpgrade` there to generate the project.

   In the generated project run `bubblewrap build`. Accept the Android build
   tools licences if prompted. Keep `app-release-bundle.aab` for upload.
   In Play Console create the app, enrol in [Play App Signing](https://developer.android.com/studio/publish/app-signing#app-signing-google-play)
   and upload the signed bundle to an internal test release. Under **App integrity
   → App signing**, copy the **SHA-256 certificate fingerprint of the app signing
   key**. The upload key signs the bundle sent to Play. Play signs the app
   installed on users' devices with the app signing key.

   Back in the repository root set the fingerprint to the colon-separated
   hex bytes from Play Console. For key rotation separate trusted fingerprints
   with commas. Replace the project name and use the same byline choice as in
   step 4. Set the variable for every public deployment that should verify the app.
   An unset variable omits the file, and an invalid value stops the build.

   ```sh
   export SYSTOLE_ANDROID_SHA256='paste-the-Play-app-signing-SHA-256-here'
   project=systole-public
   folder=build/public/dist
   npm run build:public -- --byline keep &&
     node scripts/build-public.js --check-target "$project" "$folder" &&
     npx wrangler pages deploy "$folder" --project-name "$project"
   curl -i "https://${SYSTOLE_PUBLIC_HOST}/.well-known/assetlinks.json"
   ```

   In PowerShell, `curl` is an alias of `Invoke-WebRequest`, which takes no
   `-i`: name the program, `curl.exe`, which Windows ships.

   ```powershell
   $env:SYSTOLE_ANDROID_SHA256 = 'paste-the-Play-app-signing-SHA-256-here'
   npm.cmd run build:public -- --byline keep
   if ($LASTEXITCODE -ne 0) { throw "Public build failed" }
   $project = 'systole-public'
   $folder = 'build/public/dist'
   node.exe scripts/build-public.js --check-target $project $folder
   if ($LASTEXITCODE -ne 0) { throw "Public target or inventory mismatch" }
   npx.cmd wrangler pages deploy $folder --project-name $project
   if ($LASTEXITCODE -ne 0) { throw "Pages deployment failed" }
   curl.exe -i "https://$env:SYSTOLE_PUBLIC_HOST/.well-known/assetlinks.json"
   ```

   Neither PowerShell block has been run: this repository's checks run on
   Linux, and no check reads these code blocks.

   Check for HTTP 200 directly, JSON content type and the chosen package ID.
   In Google's [Digital Asset Links tester](https://developers.google.com/digital-asset-links/tools/generator)
   enter the HTTPS origin, package ID and app signing fingerprint. Test
   `delegate_permission/common.handle_all_urls`. Install from the Play test
   track and confirm the verified origin opens without a browser toolbar.

6. **Google Play.** A developer account ($25 once). The store listing,
   screenshots, data-safety form, content rating, and a closed test.
   Google requires new personal accounts to run a closed test with a
   minimum number of testers for a minimum period before production; read
   the current numbers in Play Console when the account is made.
7. **Later.** A Claude key as well as a Gemini key in the public build
   (today only hosted Claude exists). The App Store via Capacitor, built on a
   Mac.
   The owner chose reporting only for the public shell. Run
   `node tests/verify-publicbudget-pure.js` for its current transfer size.
   This decision leaves the private split build's limit unchanged.

## Rules that stay

- Nothing licensed enters the public build, its sample, its host or its
  store listing. The leak guard and `publicProblems()` are the checks.
- The public host holds no secret. A key in the public app is always the
  user's own, on their device.
- The owner's private build and deploy (`npm run build`, `npm run pwa`, the
  `systole` Pages project) do not change.
