# Vendored agent skills

Third-party skills, copied unchanged so every session (cloud ones included)
loads them from the repository. Each folder keeps its upstream MIT `LICENSE`.

| Skills | Upstream | Commit |
|--------|----------|--------|
| `accessibility`, `best-practices`, `core-web-vitals`, `performance`, `seo`, `web-quality-audit` | https://github.com/addyosmani/web-quality-skills | `afa8da942115f2961fdbfa80807ea0b232ff6c00` |
| `pwa-review` | https://github.com/NexFabric/pwa-review-skill | `ec6b9ef9dc19cc6cc6c4d9520e4fac31fa52a794` |

Upstream test fixtures and example reports were left out. To update, copy a
newer commit over the folder, read the diff, and change the commit here.

## Using them on Systole

- Audit the public build only (`npm run build:public`, served from
  `build/public/`). Never point a skill, Lighthouse, or a hosted scanner at the
  private build, `dist/`, or the deployed Pages site: their reports and
  `pwa-review`'s evidence folder copy the page, question text included.
- Write evidence and reports to the scratchpad, never into the repository.
- A skill's advice does not override `AGENTS.md`: hover rules stay inside
  `@media (hover:hover)`, CSS newer than the floor needs its listed fallback,
  and a finding becomes a fix only with a check seen to fail.
- SEO and indexability findings do not apply: the app is private by design.
