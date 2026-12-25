# Development skills

Open the trusted repository root in Codex or Claude Code with Node 24 and npm on PATH. Start a fresh session after changing the configuration. Both clients discover skills by description. Use the skill name in a request to select it explicitly.

| Skill | Try this request |
| --- | --- |
| systole-apex-review | Check whether the conflicting-notes case could pass with an unsupported citation. Stay offline. |
| systole-ipad-review | Check a new CSS selector against the iPad floor and identify the fallback test. |
| systole-physiology-review | Compare one circulation finding against normal and identify the evidence for its expected range. |
| systole-design-review | Critique Home against DESIGN.md named rules. Do not redesign. |
| memory-leak-debugging | Inspect retained objects after closing the heart viewer on a synthetic build. |
| pwa-review | Audit the public build at `http://localhost:8080/` after `npm run build:public`. |
| ponytail | Make the smallest change that fully solves this task. |
| ponytail-review | Review this change: correct, safe, tested, and no extra lines. |

The skill folders live under `.agents/skills/`. Codex reads that directory. Each skill folder under `.claude/skills/` is a symlink to the same folder, so Claude Code loads the same tree. Edit `.agents/skills/`. A Windows checkout needs Git symlinks. The memory skill and its reference come from [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp/tree/main/skills/memory-leak-debugging) version 1.17.0, with a local data-handling instruction and the upstream license alongside. `.claude/skills/README.md` records the vendored commits and the public-build-only rule.

Three subagents in `.claude/agents/` take the repetitive parts: `ci-triage` reads a red check's log, `seen-to-fail` proves a check fails on its defect, `merge-refresh` brings master into a PR branch.

## Connections

Use `codex mcp list` in the trusted project or `/mcp` in Claude Code to check the servers. Both clients may ask for project trust or approval. The two local servers use npx and need registry access on first launch. No server is a build or CI dependency.

- Chrome DevTools uses an isolated profile with memory tools enabled, usage statistics off and CrUX lookups off. Debug only synthetic builds. Keep traces and snapshots outside the checkout.
- Browser Compat reads local compatibility data. Check the specific Safari iOS version, then verify against the project's CSS floor tests. Codex starts it through `node scripts/browser-compat-mcp.js`, the same launcher `.mcp.json` uses.
- Context7 looks up public library documentation. Request the version pinned by the project and verify any mismatch.

Send only generic API queries or independently written public research questions to remote servers. Keep study records, notes, bank text, figures, private URLs, credentials and raw logs local. Authentication belongs in the client's account store. No keys belong in either project config.
