# Systole development dashboard

[Interactive roadmap](https://systole-roadmap.drfahadkhan477.workers.dev/) · [Handoff rules](ROADMAP.md#claim-and-hand-off-work) · [New issue](https://github.com/drfahadkhan477-lab/drnerd/issues/new/choose)

These links query GitHub each time you open them.

| Queue | What to do |
| --- | --- |
| [Open bugs](https://github.com/drfahadkhan477-lab/drnerd/issues?q=is%3Aissue+is%3Aopen+label%3Abug) | Reproduce with a synthetic fixture and define a regression check. |
| [Teaching reviews and questions](https://github.com/drfahadkhan477-lab/drnerd/issues?q=is%3Aissue+is%3Aopen+label%3Aquestion) | Compare the claim with a primary source. Record exceptions. |
| [All open PRs](https://github.com/drfahadkhan477-lab/drnerd/pulls?q=is%3Apr+is%3Aopen) | Check active work, including PRs with pending or missing status checks. |
| [Draft PRs](https://github.com/drfahadkhan477-lab/drnerd/pulls?q=is%3Apr+is%3Aopen+draft%3Atrue) | Check who owns the change before starting overlapping work. |
| [Failing PRs](https://github.com/drfahadkhan477-lab/drnerd/pulls?q=is%3Apr+is%3Aopen+status%3Afailure) | Find the first failing job and compare its result with master. |
| [Green PRs](https://github.com/drfahadkhan477-lab/drnerd/pulls?q=is%3Apr+is%3Aopen+draft%3Afalse+status%3Asuccess) | Review the diff, dependencies and any missing device evidence before merging. |
| [Recent merges](https://github.com/drfahadkhan477-lab/drnerd/pulls?q=is%3Apr+is%3Amerged+sort%3Aupdated-desc) | Check [master CI](https://github.com/drfahadkhan477-lab/drnerd/actions?query=branch%3Amaster) and update the roadmap when needed. |

For an iPad change, record device measurements on the [trial sheet](IPAD.md#ipad-trial-run-sheet). For a private release follow the [release gate](RELEASE-GATE.md). A successful public run covers synthetic data only.
