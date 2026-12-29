# Roadmap: what is left

Status as of 2026-12-29: v1.16.1 is released, and `skillmama@0.8.1` is live on
npm. Lint, typecheck, 258 tests, coverage thresholds, package validation and
the drift guard all pass.

`skillmama/SKILL.md` is the shipped product and the source of truth.
`packages/core` implements the deterministic parts of the same pipeline as the
`skillmama` npm package, which has its own 0.x version. The skill runs its
`check` command on the finalists. When it can't, it looks up advisories itself and
reports publisher history as not checked.

What shipped, and when, is in [CHANGELOG.md](CHANGELOG.md). This file only
tracks open work. Item numbers are stable, so closed items leave gaps.

---

## P1: next

| # | Task | Notes |
| --- | --- | --- |
| 14 | Clear the skills.sh audit labels | Re-audited 2026-12-29: Gen Agent Trust Hub HIGH, Snyk CRITICAL (E004), Socket pass. Snyk objected to a rule that read as hiding the security gate from the user; Gen to the `python3 -c` parsing of registry responses. Both were changed the same day. Needs a new audit to confirm. Snyk W011 may stay, since the skill reads third-party content by design. dep-egress (Snyk W007) is still covered by vercel-labs/skills#2793. |

## P2: hygiene

| # | Task | Notes |
| --- | --- | --- |
| 10 | Recheck the upstream skills-CLI bug on `skills@1.9.0` | Last checked on `skills@1.7.6` (2026-11-06): Codex and Antigravity global installs land only in `~/.agents/skills`. `1.9.0` came out 2026-11-16. Keep the manual-copy guidance until a fix ships. The two Antigravity fix PRs, vercel-labs/skills#1483 and #2028, closed unmerged. |
| 16 | Show the commit a release was built from | Read `gitHead` from the npm packument for the checked version and show it next to the version. Print "commit unknown" when it is missing. Never infer one from the latest tag. |

## P3: optional

| # | Task | Notes |
| --- | --- | --- |
| 17 | Maintainer responsiveness | Issue response time and stale-issue analysis as one check. It costs many GitHub API calls per candidate (60/hour unauthenticated), and stale bots and triage bots distort the numbers. Build it only once it's decided which `mapMaintenanceBand()` band it would change, and report a rate-limited run as `N/A (unverified)`. |
| 18 | Compare against previous evaluations | Needs somewhere to keep history, since the skill has no state today. A local cache file is the simplest option. Depends on item 16, so the diff has stable fields to compare. |
| 12 | `analyzeProject()`'s accepted limits | npm alias, workspace, `file:` and GitHub specifiers are read by key only. `go.mod replace` and `requirements.txt -r` includes are not followed, and there's no recursion below the top level. All deliberate. Revisit only if a real scan gets one wrong. |

---

## Known limits, by design

- **Compatibility and Simplicity have no deterministic producer, and never
  will.** Their bands are written in terms only a reader of the docs can
  assess, so the package can't score a candidate alone. Something with
  judgment sits in the middle.
- **Publisher continuity can't run on PyPI or Go.** Neither registry publishes
  a per-release uploader. It's reported as `N/A (unsupported ecosystem)` and
  doesn't change the verdict.
- **No server or hosted runtime as the foundation.** Optional adapters, such as
  MCP or a Cloudflare Agent runtime, stay parked. If they're ever built, they
  sit on top of core, not underneath it.
