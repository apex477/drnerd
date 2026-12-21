---
name: systole-ipad-review
description: Review Systole iPad Safari, offline PWA, canvas and WebGL regressions. Use for Home, touch, heart, service worker, memory or battery questions.
---
# Review iPad behavior

Start in drnerd. Read AGENTS.md, check Git status and run npm run doctor. Read docs/IPAD.md and only the affected source and tests. Use a dedicated synthetic browser profile. Never inspect a real study profile, expose a private build, send traces outside the machine or unregister a user's service worker. Keep local recordings and heap snapshots out of Git.

1. State the observed symptom and choose a matching path. For CSS read tests/css-floor-table.json and run `node tests/verify-floor-css-pure.js`. Check touch hover guards, explicit dark and automatic dark, and fallbacks. For service worker updates run `node tests/verify-swupdate-pure.js`. For drawing run `node tests/verify-framemeter-pure.js`.
2. Use `npm run test:plan` to inspect coverage. Confirm the browser suite's target in scripts/verify.js. Use the pinned project browsers and synthetic workflow in scripts/test-public.js. Check verify-floor and verify-taps for UI, verify-frames and verify-heartreuse for rendering, verify-pwa for the split build over HTTP. Iterate on the affected suite in Chromium. Follow AGENTS.md for the public run and final `SYSTOLE_ENGINE=webkit npm test`. Record unavailable engines and cache reuse.
3. For memory issues, start from a synthetic Home screen, warm up once, then repeat the exact Home → viewer → close → Home sequence five times. Wait for transitions to finish. Compare retained objects after collection across two equal batches. Inspect retaining paths for detached nodes and listeners. Check disposal in src/ui/medical-viewer.mjs. A JS heap alone cannot measure GPU memory. If the Chrome DevTools MCP comparison tools are absent, report that limit. Do not change MCP settings automatically.
4. For offline changes, load the synthetic split app over HTTP, wait for service worker control, disconnect and relaunch, then reconnect and check the update path. Verify synthetic progress survives. Use an isolated test origin throughout.
5. Distinguish Chromium, desktop WebKit and physical iPad findings. For battery evidence use the trial sheet in docs/IPAD.md. Record device, OS, build, brightness, duration, screens, starting and ending charge and visible frame counts for 30+ minutes with #frames and a comparable run without it. Leave unmeasured fields blank. Never infer device battery or Safari storage eviction from desktop results.

Report symptom, reproducible steps, measured versus reused checks, unresolved device evidence and the next smallest test.
