# Physiology source check, 26 December 2026

Master at `b5ddc7a2`. The cardiac-cycle files `src/core/physio.js` and
`src/core/circulation.js` are the same files measured in this review. The
findings are observations of that commit, not maintained claims. No model
threshold, preset, or teaching sentence was changed.

## What was asked

Whether a public repository named Systole, and any online article beside it,
could supply heart hemodynamic values for this app.

Two repositories share the name and do different jobs.

- [embodied-computation-group/systole](https://github.com/embodied-computation-group/systole)
  is a Python package for ECG and pulse signals. Its paper is Legrand and
  Allen, *Journal of Open Source Software*, 2022,
  [doi:10.21105/joss.03832](https://doi.org/10.21105/joss.03832). It does not
  model chamber pressures or valve gradients.
- [Isalin84/systole](https://github.com/Isalin84/systole) is a browser atlas
  of a beating heart, with a live page at
  [heart.bestpracticeai.ru](https://heart.bestpracticeai.ru/). Its resting
  pressures and volumes are textbook figures, and its own notes say the
  pressure curves are drawn rather than solved. No separate article for that
  atlas was found. The repository has no license, so its code is not a source
  this app can copy.

The useful comparison is the published sources those figures cite, not the
atlas itself. This app already solves a circulation and checks it against
ranges in `Circulation.VALIDATION`.

## How the beats were read

Home draws the pressure–volume loop from `physio.js` at 68 beats a minute.
The Rhythm Lab draws `Circulation.cycle` at 75 beats a minute after the
engine loads, and falls back to `physio.js` before that. Each figure below
was measured from those modules on this commit.

Sources used, as published ranges or equations, not as copied curves:

- Braunwald et al., left-heart catheterization, *Circulation* 1961,
  PMID 17533672: LV end-diastolic pressure 5 to 12 mmHg, mean 8.7.
- Weissler, Harris and Schoenfeld, *Circulation* 1968, PMID 5640345: male
  ejection time 413 − 1.7 × heart rate; isovolumic contraction 38 ± 10 ms
  in men and 39 ± 9 ms in women.
- Klein and colleagues, Mayo Doppler series, PMID 8133658: isovolumic
  relaxation 76 ± 11 ms under age 50.
- 2020 ACC/AHA valvular guideline, PMID 33342586.
- 2022 AHA/ACC/HFSA heart-failure guideline, PMID 35363499.
- 2015 ESC pericardial guideline, PMID 26320112.

## Resting cycle

The drawn resting figures sit with the catheter teaching set: LV
end-diastolic pressure 9 mmHg, left atrial mean 8.3 mmHg, aorta about
121/78. The solved normal beat ejects for 290 ms at 75 a minute, against
Weissler’s male prediction of 286 ms. Isovolumic contraction is about
44 ms in both models, within one standard deviation of Weissler’s mean.
Left coronary flow is mainly diastolic in both models.

These resting findings do not match the cited sources closely:

- The solved normal LV end-diastolic pressure is 4.2 mmHg, below the
  1961 series. Left atrial mean pressure is 4.3 mmHg. The app’s own window
  starts at 4 mmHg, so the circulation suite still passes.
- Home’s drawn loop ejects for 234 ms at 68 a minute. Weissler’s male
  equation predicts 297 ms. The drawn timing is a fixed fraction of the
  cycle.
- Isovolumic relaxation is about 51 ms. The Mayo series found 76 ± 11 ms
  under age 50. Age is not a model input.
- The solved second-sound split is 34 ms. Aygen and Braunwald, PMID
  13863497, found an expiratory mean of 10.6 ms, range 0 to 40 ms.
- The first-sound split is 11 ms solved and 15 ms drawn at 75 a minute.
  Waider and Craige, PMID 1114992, measured Q to M1 at 60 ms and Q to T1
  at 90 ms.
- The atrial kick is 25 to 26% of stroke volume. Hammermeister, PMID
  4817711, found 21% of stroke volume in the normal group. The drawn phase
  text says 15 to 25%.

## Lesion presets

Aortic stenosis, aortic regurgitation, acute mitral regurgitation, both
heart-failure presets, tamponade, and hard breathing in the normal heart
meet the defining criteria cited above.

Three lesion beats need a closer reading:

- Mitral stenosis meets the severe valve-area and gradient criteria. The
  preset area is 0.85 cm² and the mean gradient is 17 mmHg. Pulmonary
  artery systolic pressure is 38 mmHg. The 2020 guideline’s severe-stenosis
  stages list pulmonary artery systolic pressure above 50 mmHg.
- Chronic mitral regurgitation meets the regurgitation and dilation
  criteria. Aortic pressure is 163/104 mmHg and right atrial mean pressure
  is 21 mmHg.
- Constriction equalizes end-diastolic pressures within 1.6 mmHg. Mitral E
  variation is 26%, the inspiratory right-atrial change is +0.07 mmHg, and
  the early-filling share is 76%. Each clears the app’s cutoff narrowly.
  A rise of 0.07 mmHg is not a clear Kussmaul sign.

## Pressure–volume interventions

Raising preload raises stroke volume in both models. On the solved loop,
stroke volume goes from 83 to 97 mL, filling pressure from 4.2 to 18 mmHg,
and aortic systolic pressure from 126 to 169 mmHg. Nixon, PMID 7060247,
found that a large rise in preload raised stroke volume in normal young
men. Parker, PMID 376177, found the resting supine ventricle already near
the top of its function curve around a filling pressure of 10 mmHg.

Raising afterload raises end-systolic volume and lowers stroke volume and
ejection fraction in both models. On the solved loop, ejection fraction
falls from 62% to 52%, and end-diastolic volume rises from 133 to 142 mL.
The isolated-ventricle experiment holds preload fixed; this circulation
does not.

Raising contractility lowers end-systolic volume and raises ejection
fraction in both models. On the solved loop, filling pressure falls from
4.2 to 1.9 mmHg.

Systolic failure meets ejection fraction at or below 40% on both loops.
Diastolic failure keeps ejection fraction at or above 50% with filling
pressure raised.

## Checks run on this commit

- `node tests/verify-physio-pure.js`: 23 passed, 0 failed.
- `node tests/verify-circulation-pure.js`: 161 passed, 0 failed.
- `node tests/verify-ecg12-pure.js`: 66 passed, 0 failed.

Those passes show the ranges already written in the repository. They do
not close the source gaps above. `npm run test:pure` on this branch, after
the pinned dependencies were installed: 173 pure suites passed. The 86
browser suites were not run. WebKit and the private build were not run
for this review.

## What this review does not decide

Whether any gap should become a failing check, or a change to a teaching
sentence or a model threshold, is left for the owner. A later change needs
a discriminating regression, and the physiology review rule still applies:
do not move a threshold merely to match a sentence.
