# iPad trial run sheet

A page to work through with the iPad in your hand: an order of work and a place
to write results. It follows the run sheet in the Memorizer repository
(`memorizer/IPAD-RUNSHEET.md`). The detail lives elsewhere and is not repeated
here: installing and Access in [IPAD.md](IPAD.md) ("Deploying it"), the battery
reading in [IPAD.md](IPAD.md) ("Measuring battery: the #frames line"), the
on-device checks in [BUILD.md](BUILD.md) ("Checking a build on the device
itself"), and the build and deploy in [UI-REVAMP.md](UI-REVAMP.md) (T5.7).

Every result starts **not run**, and stays that way until you have done the step
and written down what you saw. A step you skipped is not run, not passed.
Linux WebKit in CI shares an engine with Safari; it is not an iPad. What CI and
the cloud sessions measured before a trial is in
[DEVICE-PREFLIGHT.md](DEVICE-PREFLIGHT.md).

## Before you leave the desk

- [ ] The build is the one T5.7 deployed: write down its commit and the release
      report's `dist` root (`build/release-report.md`).
- [ ] Export an encrypted backup from Progress and keep the file off the iPad's
      app (Files, or the laptop). Nothing below restores over your progress;
      the export is there in case something else does.
- [ ] Charge the iPad, close other apps, and note which. Note the battery
      percentage and the time.
- [ ] Note the iPad model and the iPadOS version (Settings, General, About).

## On the iPad, in this order

Time each step from the tap to the app saying it is done.

| # | Step | What to write down | Result |
| --- | --- | --- | --- |
| 1 | Signed out of Access, open the deployed address in Safari. | It stops at the Access login (yes / no) | not run |
| 2 | Sign in; open the Home Screen app (add it if it is not there). | Seconds to the home screen; anything that flashed or jumped | not run |
| 3 | Press **Download the rest** if it is offered. | Seconds; any error | not run |
| 4 | Add `#selftest` to the address, in portrait, then rotate and press **Run again**. | Each row's verdict, both orientations | not run |
| 5 | Move between Home, Brain, Labs, a chapter and back, by the capsule and by the screens' own buttons. | Anything that missed a tap, overlapped, or showed the capsule where it should not | not run |
| 6 | Set text size to its largest in Settings; read a question and its explanation; set it back. | Anything cut off or overlapping | not run |
| 7 | Study for the session [IPAD.md](IPAD.md) describes, opened with `#frames`. | Battery % and time after; the screens used; any canvas the line showed drawing every frame | not run |
| 8 | Answer the discovery doc's questions ([ux-discovery/2026-10-27-systole-discovery.md](ux-discovery/2026-10-27-systole-discovery.md)). | Your answers, item 3 above all: what you ignored | not run |
| 9 | Turn on Airplane Mode; close the app from the app switcher; reopen it. | It opens; a question, a figure and your notes are there | not run |
| 10 | Still offline, answer a question and write a note; turn the network back on; close and reopen. | The answer and the note are still there | not run |
| 11 | Open Apex and ask one question about the open item. | An answer, or the error message as shown | not run |
| 12 | In a review, choose **Certain**, then a wrong option. | Only **Again** is offered with the line that it comes back; the question returns at the end of the review and asks for no rating | not run |
| 13 | Another day: one more session without `#frames`, the same length. | Battery % and time before and after | not run |

## When to stop

Stop and write it down, rather than push on, if the app reloads by itself, a
screen stays blank, something you saved is missing after a reopen, or Access
lets you in without signing in. One session surviving once does not show the
next will.

## Afterwards

- Copy the filled table into [ROADMAP-NOTES.md](ROADMAP-NOTES.md), under E5 for
  the battery readings and under the UI revamp for the rest, with the commit and
  the `dist` root from the desk. Counts, percentages and verdicts only; never a
  question's words.
- A row that failed becomes an issue or a task with the step number, what you
  saw, and the orientation and text size it happened at.
