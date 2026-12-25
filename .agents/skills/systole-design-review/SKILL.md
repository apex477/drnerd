---
name: systole-design-review
description: Critique Systole UI against PRODUCT.md and DESIGN.md named rules. Use for a visual review, design critique, or polish check of an existing screen. Does not redesign.
---
# Review Systole design

Read `PRODUCT.md` and `DESIGN.md` before looking at the screen. Read `AGENTS.md`. Use a synthetic build only. Never open the private build, `dist/`, or the deployed site: a screenshot can carry licensed question text.

1. Name the screen and the change under review. Who the app is for, and what wins a trade-off, is in `PRODUCT.md`. The look and its named rules are in `DESIGN.md`. Tokens in `app/css/tokens.css` decide a value `DESIGN.md` quotes.
2. Critique the screen against those named rules and the Do's and Don'ts. At least: the Signal Rule, the Ink Rule, the Brass Rule, the Own Face Rule, the Clear Glass Rule, one primary action, the live heart on Home, and a state said in words as well as colour.
3. Check phone, iPad upright and iPad on its side, in a light theme and a dark theme. Auto on a dark device has no `data-theme`; a dark rule needs that twin (`AGENTS.md`). Hover styles belong only inside `@media (hover:hover)`.
4. The theme, glass, floor, hover and tap suites decide what is correct. A finding becomes a fix only with a check seen to fail.

Stop after the critique. Do not invent a new palette, typeface, or layout. Do not put brass, gears, or metal on the interface. Do not replace the live heart with a picture. Do not add a second primary action. Refinement keeps the incumbent design unless the owner asked for a redesign.

Report each finding as the rule it breaks, where it shows, and the smallest change that would restore the rule. Leave recommendations separate from edits.
