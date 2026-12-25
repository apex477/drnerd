# Agent skills

The skill folders live in `.agents/skills/`. Codex reads that directory.
Each skill folder under `.claude/skills/` is a symlink to the same folder, so
Claude Code loads the same tree. Edit the files under `.agents/skills/`.
A Windows checkout needs Git symlinks (`git config core.symlinks true`);
without them the Claude Code paths are plain files and those skills do not load.

Vendored skills are copied so every session (cloud ones included) loads them
from the repository. Each vendored folder keeps its upstream `LICENSE`.

| Skills | Upstream | Commit |
|--------|----------|--------|
| `pwa-review` | https://github.com/NexFabric/pwa-review-skill | `ec6b9ef9dc19cc6cc6c4d9520e4fac31fa52a794` |
| `ponytail`, `ponytail-review` | https://github.com/DietrichGebert/ponytail | `c01848810e995f356b91dfcf5d1d24fa8c5dda67` |
| `memory-leak-debugging` | https://github.com/ChromeDevTools/chrome-devtools-mcp | 1.17.0 |

`systole-apex-review`, `systole-ipad-review`, `systole-physiology-review` and
`systole-design-review` are written for this repository.

Upstream test fixtures and example reports were left out. From Ponytail only
the skill files came: not its hooks or status band (code on every prompt),
not `ponytail-task-to-pr` (needs `gh api graphql` and `gh pr`, which cloud
sessions refuse, and pushes and posts in loops), `ponytail-help` (documents
the plugin's band and config), `ponytail-gain` (benchmark figures),
`ponytail-debt` (it lists `shortcut:` markers, and the repository has none)
or `ponytail-audit` (the same rubric as `ponytail-review`, applied to a whole
repo). To update a vendored skill, copy a newer commit over the folder under
`.agents/skills/`, read the diff, and change the commit here.

## Using them on Systole

- Audit the public build only: `npm run build:public`, then
  `node scripts/serve.js 8080 build/public/dist` (`docs/PUBLIC-APP.md`), and
  point the audit at `http://localhost:8080/`. `build/public/systole.html` is
  the unsplit shell, without the PWA's manifest and service worker. Never point
  a skill, Lighthouse, or a hosted scanner at the private build, `dist/`, or
  the deployed Pages site: their reports and `pwa-review`'s evidence folder
  copy the page, question text included.
- Write evidence and reports to the scratchpad, never into the repository.
- `pwa-review`'s `--source` mode matches raw text, comments included, and this
  repository's comments quote the patterns they discuss. Treat a source-mode
  signal as a lead, never as a pass, until its `file:line` shows it in code
  (the comment-blind view is `tests/_source.js`).
- A skill's advice does not override `AGENTS.md`: hover rules stay inside
  `@media (hover:hover)`, CSS newer than the floor needs its listed fallback,
  and a finding becomes a fix only with a check seen to fail.
- SEO and indexability findings do not apply: the app is private by design.
- `systole-design-review` reads `PRODUCT.md` and `DESIGN.md`, critiques against
  the named rules, and stops. No redesign, new palette or font unless asked.
  The theme, glass and floor suites decide what is correct.
- `ponytail` makes changes smaller; it does not lower the bar. Its "one small
  test or self-check" means a regression seen to fail, its one-line closing
  note does not replace the handoff note and the measured-versus-reused count,
  and a `shortcut:` comment, if it writes one, follows the repository's
  comment style.
