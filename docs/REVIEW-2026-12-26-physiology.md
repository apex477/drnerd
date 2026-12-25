# Physiology source check, 26 December 2026

Master at `b5ddc7a2`. The cardiac-cycle files `src/core/physio.js` and
`src/core/circulation.js` are the same files measured in this review. The
findings are observations of that commit, not maintained claims. No model
threshold, preset, or teaching sentence was changed.

A later reading on this branch remeasured the same modules and reread the
sources. Where that reading changed a figure, the figure below is the later
one.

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
The Rhythm Lab clock and the axis label also follow sinus rhythm at 68 a
minute, so the axis ends at 0.88 s. After the engine loads, the lab draws
`Circulation.cycle`, whose own beat is 0.80 s, 75 a minute. Before the
engine loads, the lab falls back to `physio.js`. Printed second-sound splits
from a solved cycle use that cycle’s 0.80 s beat. The first-sound split is
printed only while the drawn cycle is `physio.js`.

`Circulation.measure` is meant to read end-diastolic pressure at the R wave,
the first sample where ventricular activation is above zero. On this commit
that activation curve leaves a residue of about \(2 \times 10^{-7}\) at the
start of 7 of the 10 kept beats. On those beats the pressure is read at
atrial onset, about 4.1 mmHg, rather than at the R wave. The suite average
for the normal breathing run is 4.23 mmHg. The breath-held loop reads
8.80 mmHg at the R wave. Figures below that say “suite” are that average.
Figures that say “R wave” ignore the residue and read the sample just before
activation passes \(10^{-3}\).

Sources used, as published ranges or equations, not as copied curves:

- Braunwald, Brockenbrough, Frahm and Ross, left-heart catheterization,
  *Circulation* 1961, PMID 17533672, doi:10.1161/01.cir.24.2.267. The indexed
  full text of the results says left-ventricular end-diastolic pressure
  ranged from 5 to 12 mmHg, mean 8.7, and mean left atrial pressure ranged
  from 2 to 12 mmHg, mean 7.9. The 18 subjects were aged 5 to 49 and were
  sedated. The publisher PDF returned 403 from the machine that wrote this
  note.
- Weissler, Harris and Schoenfeld, *Circulation* 1968, PMID 5640345: male
  ejection time 413 − 1.7 × heart rate, SD 10 ms; isovolumic contraction
  38 ± 10 ms in men and 39 ± 9 ms in women. Ejection time was read from the
  carotid pulse, from the upstroke to the incisura.
- Klein and colleagues, Mayo Doppler series, PMID 8133658: isovolumic
  relaxation 76 ± 11 ms under age 50.
- Aygen and Braunwald, *Circulation* 1962, PMID 13863497: expiratory A2–P2
  in 51 normal subjects ranged from 0 to 40 ms, mean 10.6 ms.
- Brooks, Leech and Leatham, *British Heart Journal* 1979, PMID 534587: in
  67 normal subjects, mitral closure preceded tricuspid closure by a mean of
  34 ms, SD 10 ms.
- Waider and Craige, PMID 1114992: in subjects chosen for audible splitting,
  Q to M1 averaged 60 ms and Q to T1 averaged 90 ms.
- Hammermeister and Warbasse, PMID 4817711: in the normal group the atrial
  volume increment was 20 ± 9 cc, 21% of stroke volume, and about 16% of
  stroke volume after passive filling in the same interval.
- 2020 ACC/AHA valvular guideline, PMID 33342586, Table 16: severe mitral
  stenosis is a valve area of 1.5 cm² or less. Stages C and D list pulmonary
  artery systolic pressure above 50 mmHg as a hemodynamic consequence. The
  mean gradient is described as usually above 5 to 10 mmHg and is not a
  severity criterion.
- 2022 ESC/ERS pulmonary-hypertension guideline, doi:10.1093/eurheartj/ehac237:
  pulmonary hypertension is a mean pulmonary artery pressure above 20 mmHg
  at rest.
- 2022 AHA/ACC/HFSA heart-failure guideline, PMID 35363499.
- 2015 ESC pericardial guideline, PMID 26320112: Kussmaul’s sign is a
  paradoxical rise in jugular venous pressure on inspiration. End-diastolic
  pressures equalize, typically within 5 mmHg.
- Nixon and colleagues, PMID 7060247: in 12 young men, head-down tilt raised
  stroke volume from 67 to 87 mL. Systolic pressure did not change
  significantly.
- Parker, PMID 376177: in resting supine man the ventricular function curve
  is at its peak at a left-ventricular end-diastolic pressure of about
  10 mmHg.

## Resting cycle

The drawn resting figures sit with the catheter series: LV end-diastolic
pressure 9 mmHg, left atrial mean 8.3 mmHg, aorta about 121/78. The solved
normal beat ejects for 290 ms at 75 a minute, against Weissler’s male
prediction of 286 ms. Isovolumic contraction is 46 ms on the drawn cycle at
68 a minute and 44 ms on the solved cycle, within one standard deviation of
Weissler’s mean. Left coronary flow is mainly diastolic in both models.

The breath-held solved loop reads 8.80 mmHg at the R wave, with the mean of
Braunwald’s series. End-expiratory beats, with the activation residue
ignored, read 9.46 mmHg. The breathing average with the residue ignored is
7.01 mmHg, inside the 5 to 12 mmHg range and below the mean. Left atrial
mean pressure is 5.76 mmHg on the breath-held run and 4.30 mmHg on the
breathing average, both inside Braunwald’s left atrial range and below the
mean of 7.9. The app’s left-atrial window starts at 4 mmHg, and its comment
says wedge 6 to 12. The circulation suite still passes, because it checks
the suite average of 4.23 mmHg against a floor of 4 mmHg.

These resting findings do not match the cited sources closely:

- Home’s drawn loop ejects for 234 ms at 68 a minute. Weissler’s male
  equation predicts 297 ms. The drawn timing is a fixed fraction of the
  cycle. At 75 a minute the same fraction is 212 ms, against 286 ms.
- Isovolumic relaxation is 52 ms on the drawn cycle at 68 a minute and
  51 ms on the solved cycle. The Mayo series found 76 ± 11 ms under age 50.
  Age is not a model input. The Doppler interval and the model’s valve
  events are the same two landmarks, read by different methods. The
  validation window starts at 40 ms; its comment says 50 to 100 ms.
- The solved second-sound split is 34 ms, and the drawn split is 26 ms at
  68 a minute. Both sit inside Aygen’s expiratory range of 0 to 40 ms and
  above the mean of 10.6 ms. The suite allows 10 to 60 ms.
- The first-sound split is 17 ms on the drawn cycle at 68 a minute, the
  rate Home and the Rhythm Lab clock use, and 11 ms on the solved cycle.
  Brooks found a mean of 34 ± 10 ms. After the engine loads, the right-heart
  view does not print the solved first-sound split.
- The atrial kick is 26% of stroke volume on the drawn cycle and 25% on the
  solved cycle. Hammermeister found 21% of stroke volume, and about 16%
  after passive filling. The drawn phase text says 15 to 25%.

## Lesion presets

Aortic stenosis, aortic regurgitation, acute mitral regurgitation, both
heart-failure presets, tamponade, and hard breathing in the normal heart
meet the defining criteria cited above. The heart-failure guideline text was
not reread in the later measurement pass. The numeric cutoffs still hold:
solved systolic-failure ejection fraction is 22%, and solved diastolic
failure keeps ejection fraction at 64% with suite filling pressure
18 mmHg.

Three lesion beats need a closer reading:

- Mitral stenosis is severe by valve area. The preset area is 0.85 cm² and
  the mean gradient is 17 mmHg. Pulmonary artery pressure is 38/24 mmHg on
  the suite measure, and mean pulmonary artery pressure on the breath-held
  cycle is 32 mmHg. Left atrial mean pressure is 19 mmHg. The 2020
  guideline’s stages C and D list pulmonary artery systolic pressure above
  50 mmHg. The systolic pressure stays below that stage line. The mean
  pressure is above the 2022 pulmonary-hypertension definition of 20 mmHg.
  Pulmonary vascular resistance was not measured, so the pre-capillary and
  post-capillary split is open. The app’s own check asks for pulmonary
  artery systolic pressure of 35 mmHg or more.
- Chronic mitral regurgitation meets the regurgitation and dilation
  criteria: regurgitant fraction 58%, end-diastolic volume 233 mL. Left
  atrial mean pressure is 13 mmHg. Aortic pressure is 163/104 mmHg and
  right atrial mean pressure is 21 mmHg. The suite left-ventricular
  end-diastolic pressure is 12.8 mmHg. With the activation residue ignored,
  the breathing average is 25.1 mmHg.
- Constriction equalizes end-diastolic pressures. The suite gap between left
  and right end-diastolic pressure is 1.6 mmHg. With the residue ignored,
  the gap is 2.8 mmHg, still inside 5 mmHg. Mitral E variation is 25.9%,
  the inspiratory right-atrial change is +0.07 mmHg, and the early-filling
  share is 76.1%. Each of the last three clears the app’s cutoff narrowly.
  A rise of 0.07 mmHg meets the app’s “does not fall” check. It is too
  small to see as a Kussmaul sign.

## Pressure–volume interventions

Raising preload raises stroke volume in both models. On the solved suite
measure, stroke volume goes from 83 to 97 mL and aortic pressure from
126/84 to 169/121 mmHg. The breath-held loop’s filling pressure goes from
8.8 to 18.2 mmHg. The suite filling-pressure average goes from 4.2 to
18.1 mmHg. Nixon found that head-down tilt raised stroke volume, and
systolic pressure did not change significantly. Parker found the resting
supine ventricle already near the top of its function curve around a
filling pressure of 10 mmHg. The two papers are different experiments.

Raising afterload raises end-systolic volume and lowers stroke volume and
ejection fraction in both models. On the solved suite measure, ejection
fraction falls from 62% to 52%, and end-diastolic volume rises from 133 to
142 mL. The drawn loop holds end-diastolic volume at 120 mL. The
isolated-ventricle experiment holds preload fixed; this circulation does
not.

Raising contractility lowers end-systolic volume and raises ejection
fraction in both models. On the breath-held loop, filling pressure falls
from 8.8 to 6.7 mmHg. The suite average falls from 4.2 to 1.9 mmHg.

Systolic failure meets ejection fraction at or below 40% on both loops.
Diastolic failure keeps ejection fraction at or above 50% with filling
pressure raised.

## Echo Studio

Echo Studio draws its own recipes at 75 beats a minute. Those recipes are
not the Rhythm Lab presets, so the figures above are not the studio’s
figures. The studio’s own reading is in
[ECHO-RESEARCH.md](ECHO-RESEARCH.md), “Source check of the live picture”.
On the normal studio heart, ejection time is 290 ms and isovolumic
relaxation is 56 ms. Left-ventricular pressure at the R wave is 12.3 mmHg.
The studio’s mitral-regurgitation recipe has a regurgitant fraction of 47%.

## Checks run on this commit

The later reading, on `9f697098`, measured:

- `node tests/verify-physio-pure.js`: 23 passed, 0 failed.
- `node tests/verify-circulation-pure.js`: 161 passed, 0 failed.
- `node tests/verify-ecg12-pure.js`: 66 passed, 0 failed.

Those passes show the ranges already written in the repository. They do
not close the source gaps above, and the end-diastolic rows use the suite
average described above. The later reading also ran `npm run test:pure`:
173 pure suites passed. The 86 browser suites were not run. WebKit and
the private build were not run for this review. `tools/shell-map.js
--check` found the shell map current. `tests/verify-stats.js` passed 51.
The leak guard checked 693 tracked files and found nothing licensed.

## What this review does not decide

Whether any gap should become a failing check, or a change to a teaching
sentence or a model threshold, is left for the owner. A later change needs
a discriminating regression, and the physiology review rule still applies:
do not move a threshold merely to match a sentence.

A check that is meant to read end-diastolic pressure at the R wave would
need to ignore an activation residue of this size. That check is not in
this review.
