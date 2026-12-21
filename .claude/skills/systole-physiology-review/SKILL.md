---
name: systole-physiology-review
description: Audit Systole ECG, Wiggers, pressure–volume and circulation findings against model invariants and clinical evidence. Use for teaching accuracy or lesion changes.
---
# Review one physiological claim

Read AGENTS.md, check Git status and identify the relevant preset, display, source function and tests in drnerd. Use only public claims and synthetic examples. Never send bank text, figures, personal notes, logs or user data to literature tools.

1. State a falsifiable prediction with units, cardiac phase, population or loading assumptions and a normal comparator. Separate the teaching simplification from the clinical claim. Identify whether the issue arises in the model, sampling, display or explanation.
2. For a lesion inspect src/core/circulation.js and Circulation.VALIDATION. Check steady state, conservation, valve timing, units and the direction of change against normal. Identify one condition where the prediction would fail or need qualification. For timing inspect src/core/physio.js and the relevant ECG calculation. Track event times across plots at the same rate.
3. Run only relevant checks first from the repository root.
   - `node tests/verify-circulation-pure.js`
   - `node tests/verify-physio-pure.js`
   - `node tests/verify-ecg12-pure.js`

   For a change, add a discriminating regression and follow AGENTS.md. A green test verifies encoded expectations. Assess the evidence behind the expectations separately.
4. When external research is requested, use a generic, independently written question. Search PubMed for the mechanism and alternative explanations. For guideline claims verify the society publication, date, section, target population and exceptions in the original source. Check corrections and superseding guidance. Distinguish a full-text finding from an abstract or citation snippet. Do not invent identifiers or infer consensus from counts.
5. Deliver one row per claim with prediction, modeled observation, supporting passage location and DOI or PMID, limitation, and suggested test. Mark unsupported ranges for expert review. Keep recommendations separate from edits. Do not automatically change model thresholds or educational content.
