# SKILLmama reference

The details behind the [README](README.md).

- [Install](#install)
- [Core Workflow](#core-workflow)
- [4-Tier Search Hierarchy](#4-tier-search-hierarchy)
- [Security & Quality Gate](#security--quality-gate)
- [Ranking Formula](#ranking-formula)
- [Output Format](#output-format)
- [End-to-End Example](#end-to-end-example)
- [Packages](#packages)
- [Project Structure](#project-structure)
- [Evals](#evals)
- [Demos](#demos)
- [Build-in-public series](#build-in-public-series)
- [Related](#related)

---

## Install

One file, [skillmama/SKILL.md](skillmama/SKILL.md), runs on every platform. Only the place you put it differs.

The skill runs the `skillmama` CLI for its security check, which needs Node.js 20 or newer. Without it,
the skill still looks up known advisories, and reports publisher history as not checked.

| Agent | How |
|-------|-----|
| Claude Code | `npx skills add Magithar/SKILLmama -a claude-code -g` |
| Claude.ai | Zip `skillmama/` and upload it under Customize → Skills ([steps](#claudeai-web--desktop)) |
| OpenAI Codex | Copy one file into `~/.codex/skills/` ([steps](#openai-codex)) |
| Antigravity | Copy one file into `~/.gemini/config/skills/` ([steps](#antigravity)) |
| OpenCode | Use the Claude Code install, or copy one file into `~/.config/opencode/skills/` ([steps](#opencode)) |

For a single project instead of a global install, use `.claude/skills/` for Claude Code,
`.agents/skills/` for Codex and Antigravity, and `.opencode/skills/` for OpenCode.

### Claude Code

```bash
npx skills add Magithar/SKILLmama -a claude-code -g
```

Installs to `~/.claude/skills/skillmama/`. Keep `-a claude-code`: without it the CLI guesses the
agent from the environment, and from inside another agent's shell it installs to that agent instead.

Then type `/skillmama` in any Claude Code session.

### Claude.ai (Web / Desktop)

1. Clone or download this repo
2. Zip the `skillmama/` folder:
   ```bash
   zip -r skillmama.zip skillmama/
   ```
3. Go to **Customize → Skills → +** and upload `skillmama.zip`
4. Type `/skillmama` in any Claude.ai conversation

### OpenAI Codex

```bash
mkdir -p ~/.codex/skills/skillmama
curl -sL https://raw.githubusercontent.com/Magithar/SKILLmama/main/skillmama/SKILL.md \
  -o ~/.codex/skills/skillmama/SKILL.md
```

Then ask naturally: `codex "find me the best job queue for this project"`.

<details>
<summary>Testing notes</summary>

Codex was live-tested on 2026-09-27 with an explicit `/skillmama` invocation.
The run scanned this repository, asked for constraints, searched all four tiers
plus companion skills, produced scored results, and reported unavailable
security evidence as unverified rather than claiming a pass.

</details>

### Antigravity

1. Copy the file:

   ```bash
   mkdir -p ~/.gemini/config/skills/skillmama
   curl -sL https://raw.githubusercontent.com/Magithar/SKILLmama/main/skillmama/SKILL.md \
     -o ~/.gemini/config/skills/skillmama/SKILL.md
   ```

2. **Fully restart Antigravity** (skills load at startup), then ask **"Which skills are installed?"**
   to confirm. SKILLmama should appear in the list and in the `/` command picker.

3. **Invoke it explicitly.** Type `/` and select **SKILLmama** from the picker (or type `SKILLmama`
   before your request), then your question:

   ```
   SKILLmama find me the best vector database for a Python project
   ```

This folder is shared by all three Antigravity surfaces (2.0, the IDE and the `agy` CLI). Don't use
`npx skills add -a antigravity`: it reports success but writes to a folder Antigravity never reads
([why](#why-codex-and-antigravity-need-a-manual-copy)).

<details>
<summary>Testing notes</summary>

The folder was confirmed by live testing here and independently in
[#1470](https://github.com/vercel-labs/skills/issues/1470), including extraction
from the `agy` binary's own embedded docs.

Explicit invocation was confirmed in live testing: it triggered the real pipeline, starting with a
Phase 1.5 constraint question rather than a generic answer. Plain prompts that don't name
`SKILLmama` were not confirmed to trigger the skill.

Per [Antigravity's official Agent Skills docs](https://antigravity.google/docs/skills), the agent
should also pick relevant skills from context alone, based on the skill's `description:`
frontmatter. Only explicit invocation was tested here, so treat that as unconfirmed.

The `npx skills add -a antigravity` problem still reproduced on `skills@1.7.6` (2026-11-06).

</details>

### OpenCode

OpenCode also reads skills from Claude Code's folder. If you already ran the
[Claude Code install](#claude-code), there is nothing else to do: OpenCode picks up
`~/.claude/skills/skillmama/` on its own.

Without Claude Code, copy the file into OpenCode's own global skills folder:

```bash
mkdir -p ~/.config/opencode/skills/skillmama
curl -sL https://raw.githubusercontent.com/Magithar/SKILLmama/main/skillmama/SKILL.md \
  -o ~/.config/opencode/skills/skillmama/SKILL.md
```

Then ask which library or tool to use. OpenCode loads the skill through its skill tool.

<details>
<summary>Testing notes</summary>

OpenCode was live-tested on 2026-12-06 with the skill loaded from `~/.claude/skills/`. The run
scanned this repository read-only and asked for constraints, and changed no files. The search,
security check and ranked results were not part of that test, and neither was the
`~/.config/opencode/skills/` path.

</details>

### Optional: install and verify in one command

[`skill-land`](https://github.com/Magithar/skill-land) ([npm](https://www.npmjs.com/package/skill-land))
installs to several agents in one command and **exits non-zero if the file didn't land**:

```bash
npx skill-land Magithar/SKILLmama --for claude-code,codex,antigravity
npx skill-land Magithar/SKILLmama --for codex --verify
```

Not required. The copy commands above work on their own.

### Why Codex and Antigravity need a manual copy

For Codex and Antigravity, `npx skills add ... -g` prints `Done!` but writes to `~/.agents/skills/`,
a folder neither agent reads. The copy commands above put the file where each agent looks.

<details>
<summary>Details of the upstream bug</summary>

Re-verified on `skills@1.7.6`, the latest release, on 2026-11-06 (first seen on `skills@1.5.22`,
2026-08-08).

The root cause is
[`isUniversalAgent()`](https://github.com/vercel-labs/skills/blob/main/src/installer.ts): agents
whose *project* dir is `.agents/skills` get misclassified, and their `globalSkillsDir` is discarded.
13 agents are affected.

Tracked in [#1060](https://github.com/vercel-labs/skills/issues/1060) and
[#1470](https://github.com/vercel-labs/skills/issues/1470). Two proposed fixes,
[PR #1483](https://github.com/vercel-labs/skills/pull/1483) and
[PR #2028](https://github.com/vercel-labs/skills/pull/2028), were closed without merging
(checked 2026-11-06).

The `skills` CLI also only discovers files named `SKILL.md`, so repos that ship per-platform
variants under other names are invisible to it.

</details>

---

## Core Workflow

<p align="center"><img src="assets/core-workflow.png" alt="SKILLmama core workflow: the request splits into Flow A (capability search) or Flow B (project scanner), then both run search term derivation, the 4-tier search, security gates, companion skills search, scoring and results" width="800"/></p>

---

## 4-Tier Search Hierarchy

<p align="center"><img src="assets/four-tier-search.png" alt="SKILLmama 4-tier search: GitHub, then the MCP ecosystem, then npm, PyPI and pkg.go.dev, then curated templates, stopping once there are 8 or more candidates; companion skills are a separate, unscored pass" width="800"/></p>

Sources linked from the diagram: [Smithery](https://smithery.ai) for MCP servers, and [skills.sh](https://skills.sh), [TerminalSkills.io](https://terminalskills.io) and [SkillsMP](https://skillsmp.com) for companion skills.

---

## Security & Quality Gate

Before scoring, every candidate passes through the gate (Phase 3.5). The first two layers query live data rather than relying on the model's recall:

| Layer | What it checks | Action |
| ----- | -------------- | ------ |
| Advisories | Live [OSV.dev](https://osv.dev) lookup for the exact version, across npm, PyPI, Go, and crates.io | 🚫 BLOCKED if CRITICAL/HIGH with no fix, or reported malware<br/>⚠️ WARN if a fix exists, or MODERATE/LOW/unrated |
| Publisher continuity | Whether npm or crates.io publish rights changed hands between releases | ⚠️ WARN, never an automatic discard |
| Hard Gate | Data exfiltration, no-disclosure destructive ops, jailbreak instructions | 🚫 BLOCKED or ⚠️ WARN (user confirms) |
| SQP-1 | Vague trigger phrases with no exclusion conditions | Flag in result |
| SQP-2 | Destructive/sensitive ops with no user-visible warning | Flag in result |
| SQP-3 | Hardcoded language/locale without user opt-in | Flag in result |

The skill runs the first two through the CLI, on every candidate it is about to score:

```bash
npx -y skillmama@0.8.0 check <pkg>@<version> --json
```

If the CLI can't run, the skill queries OSV itself and reports publisher history as not checked.

A few details behind those rows:

- **Advisories:** when OSV states the advisory's trigger condition (a specific mode, flag, or
  endpoint), it is quoted verbatim so you can judge whether your own usage is exposed. A WARN for
  a fixable advisory names the fixed version.
- **Publisher continuity** targets the
  [event-stream](https://blog.npmjs.org/post/180565383195/details-about-the-event-stream-incident)
  failure mode that advisory scanning misses. The warning names both publishers and the date.
  CI/trusted-publishing releases are not counted as a handoff.

### Known limits

Stated plainly, because a gate that oversells what it checks is worse than no gate:

- **Publisher continuity covers npm and crates.io.** Those are the two registries that expose a real per-release publisher identity. PyPI and Go don't, so candidates on those registries report `N/A (unsupported ecosystem)` rather than implying the check ran.
- **It catches handoffs, not account takeovers.** In the ua-parser-js, rc, and coa compromises the attacker published under the real maintainer's name, so this check reads clean. Only the advisory lookup catches those, and only after disclosure.
- **Only recent handoffs are reported** (under 12 months, most recent only). Measured across 98 popular npm packages: 51% carry a stale handoff somewhere in their history, so reporting all of them would fire on more than half of npm and train you to ignore the warning. With the recency filter, 7%.
- **Advisory lookup covers the direct package,** not the full transitive dependency tree.
- **Unreachable service means `N/A (unverified)`,** never a silent pass.

### Deeper static analysis

SQP rules are inspired by [NVIDIA/SkillSpector](https://github.com/NVIDIA/SkillSpector) (Apache 2.0). For deeper static analysis with 64 vulnerability patterns, run SkillSpector directly:

```bash
uv tool install git+https://github.com/NVIDIA/skillspector.git
skillspector scan <repo-url>
```

> Earlier versions of these docs said `pip install skillspector`. That package does not exist on
> PyPI (404); SkillSpector installs from git via `uv`. Corrected 2026-08-08.

[`skill-land`](https://github.com/Magithar/skill-land) runs this scan
before writing a skill to disk and reports the findings. It does **not** block on them: measured
against 18 known-good installed skills, SkillSpector's static mode returns `DO_NOT_INSTALL` for
44% of them. Pass `--strict` if you want it to refuse.

### How SKILLmama itself scores

After a rewording in August 2026, this skill scored `7 / LOW / SAFE`. It has not been re-scored since
v1.16.0. Before the rewording it scored `100 / CRITICAL / DO_NOT_INSTALL`, because
its own Phase 3.7 DISCARD criteria contained phrases like *"instructions to bypass safety checks"*
and the static matcher read the checklist as the attack. Four criteria were reworded to say the
same thing in different words. No rule was weakened, and adding a user-consent section was tested
and made the score **worse**, not better: describing a safeguard trips the same patterns as
describing the danger.

The [skills.sh](https://skills.sh/Magithar/SKILLmama) audits are separate. [ROADMAP.md](ROADMAP.md) tracks their current state.

---

## Ranking Formula

Every candidate that passes the gate is scored 1–10 on four dimensions:

| Factor        | Weight | Signals                                                  |
| ------------- | ------ | -------------------------------------------------------- |
| Compatibility | 40%    | Language/framework fit, official SDK, integration effort |
| Popularity    | 30%    | GitHub stars, npm/PyPI/go weekly downloads               |
| Maintenance   | 15%    | Days since last commit, release cadence                  |
| Simplicity    | 15%    | Setup effort, documentation quality                      |

`Total = (Compat × 0.40) + (Pop × 0.30) + (Maint × 0.15) + (Simp × 0.15)`

A value you create while installing, such as a generated secret or your app's own URL, never lowers
Compatibility. Needing something the project doesn't have, such as a service it doesn't run, does.

---

## Output Format

The answer comes first, and then the skill stops:

- **Use [name]**, with one sentence on why it fits your project
- **Checked:** the result, the version, the date, and links to check it yourself
- **Install:** a command pinned to the version that was checked
- **First:** anything you need before it works
- **Why not [name]:** only if you mentioned another option

Say "why" for the details: the scoring table, the reasons behind the #1 score, the runners-up, blocked
candidates, and add-ons such as MCP servers and companion skills. They come from the same run, so the
search isn't repeated.

Every Popularity, Maintenance, and Security value in the details links to the page it was read from, so
you can check any number yourself. A value that can't be linked is reported as `N/A (unverified)`, with
whether the source was unavailable or the check wasn't run.

---

## End-to-End Example

A real run from 2026-12-29 against a small sample project: FastAPI, SQLAlchemy, psycopg and openai in
`pyproject.toml`, a Postgres 16 service with a volume in `docker-compose.yml`, and `DATABASE_URL` and
`OPENAI_API_KEY` in `.env.example`. The numbers will have changed by the time you read this.

**Asked:**

```
/skillmama find me a vector database for my FastAPI project, open source and self-hosted. I was thinking of Chroma
```

The request already stated constraints, so the skill skipped its question.

**Answered:**

> **Use [pgvector](https://github.com/pgvector/pgvector-python).** You already run Postgres 16 with SQLAlchemy, so vectors sit beside your data with no new service.
>
> - **Checked:** no known security issues in the Python package; publisher history isn't available on PyPI (0.5.1, 2026-12-29 · [OSV](https://osv.dev/list?ecosystem=PyPI&q=pgvector)). Code not reviewed.
> - **Install:** `pip install pgvector==0.5.1`
> - **First:** change `postgres:16` to `pgvector/pgvector:1.0.0-pg16` in `docker-compose.yml`, then run `CREATE EXTENSION vector;`
> - **Why not Chroma:** 1.5.9, the latest, has an [unfixed critical flaw](https://osv.dev/vulnerability/GHSA-f4j7-r4q5-qw2c): unauthenticated code injection through its server's collections endpoint, using a malicious model repository with `trust_remote_code` set to true.
>
> Beat Qdrant, which is solid but adds a second database to run. Say **"why"** for scores and sources, or **"set it up"** and I'll do it.

**Then asked:** `why`

<details>
<summary><b>Show the details</b></summary>

```markdown
### Scores

| Candidate | Compat 40% | Pop 30% | Maint 15% | Simple 15% | **Score** |
|---|---|---|---|---|---|
| pgvector | 9 | 10 | 10 | 9 | **9.5** |
| Qdrant | 6 | 10 | 10 | 6 | **7.8** |
| Chroma | | | | | **BLOCKED** |

**Why pgvector scored this way**
- **Compatibility:** you already have Postgres 16, SQLAlchemy, psycopg and a persistent `pgdata` volume. It loses a point for the image swap.
- **Popularity:** [1,559 stars](https://github.com/pgvector/pgvector-python) on the Python package and [9.4M downloads last week](https://pypistats.org/packages/pgvector).
- **Maintenance:** [last push 2026-12-17](https://github.com/pgvector/pgvector-python); the extension [released 1.0.0 on 2026-12-08](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md).
- **Simplicity:** one package, one image change and one SQL statement.

### Runner-up

**#2 Qdrant · 7.8**: pick it if vector search outgrows Postgres or you want it scaled separately.
- [36,226 stars](https://github.com/qdrant/qdrant), [4.3M client downloads last week](https://pypistats.org/packages/qdrant-client), last push 2026-12-29.
- ⚠️ You don't run a Qdrant server, so you'd have to add one with its own storage volume.
- **Security:** PASS for the Python client; publisher history N/A on PyPI; server not checked. Checked 1.21.0, 2026-12-29 10:50 UTC · [OSV](https://osv.dev/list?ecosystem=PyPI&q=qdrant-client)
- **Install:** `pip install qdrant-client==1.21.0`

### Chroma
Version 1.5.9, checked 2026-12-29 10:50 UTC, has four advisories with no fix listed:
- **Critical:** [code injection without logging in](https://osv.dev/vulnerability/GHSA-f4j7-r4q5-qw2c)
- **Critical:** [a second code injection flaw](https://osv.dev/vulnerability/GHSA-36p7-vc44-83pf)
- **High:** [any logged-in user can read or change other tenants' data](https://osv.dev/vulnerability/GHSA-2wm9-hf6c-p5cr)
- **High:** [permissions aren't checked per tenant, database or collection](https://osv.dev/vulnerability/GHSA-xph7-9rjv-w5fr)

### Before you switch the image
- If `pgdata` already holds data, back it up first. Keep the same Debian base (`1.0.0-pg16-bookworm` or `1.0.0-pg16-trixie`) to avoid collation mismatches.
- From my background knowledge, not checked today: indexes on the `vector` type stop at 2,000 dimensions. OpenAI's `text-embedding-3-small` (1,536) fits; for `-large` (3,072), use `halfvec` or request fewer dimensions.

### Search details
FastAPI, SQLAlchemy, Postgres 16, OpenAI · open source, self-hosted · searched the web for GitHub, MCP servers, PyPI, templates and skills. I didn't score Milvus or Weaviate, or run separate per-candidate skill searches for Qdrant and Chroma. I didn't vet any MCP server or companion skill, so I'm not recommending one.
```

</details>

---

## Packages

SKILLmama is a capability discovery system. `SKILL.md` is the agent-native
implementation and the specification. The `skillmama` npm package provides a
CLI and a programmatic runtime for the deterministic parts of that system. The skill
runs the CLI's `check` command on its finalists. The
shared deterministic rules are checked against SKILL.md by conformance tests.

`packages/` is a separate, additive layer: it extracts the slices of the pipeline
that are *genuinely* deterministic into code that can be unit-tested, and refuses
to fake the rest.

| Package | Name | State |
| --- | --- | --- |
| [`packages/core`](packages/core) | [`skillmama`](https://www.npmjs.com/package/skillmama) | published, `0.8.0` |

```bash
npm ci
npm test
npx skillmama scan .           # structured project scan
npx skillmama check lodash@4.17.15   # live OSV + factor checks
```

### One package, one public surface

There is one package. `packages/core` is a folder name, not a second identity:
it carries the `skillmama` bin and the programmatic API in a single publishable
unit, so nothing has to explain a `core`/`cli` split to a user who just wants
the command. `src/cli/` holds the binary, and `package.json`'s `exports` maps
`.` only. The detector and parser registries, the query builders, the hit
normalizers, and the HTTP payload normalizers stay internal and cannot be
deep-imported. The supported surface is exactly what `src/index.ts` names, and
`test/index.test.js` fails if that list drifts in either direction.

### What the CLI does

The CLI is the package's real consumer: `scan` runs `analyzeProject()`, and
`check` runs the live-data half of the pipeline (OSV advisories, npm publisher
continuity, and the Popularity/Maintenance band lookups) against a published
package. It has no LLM, so it cannot produce Phase 3.5's content findings. Every
result lists what was not checked, and a clean one reads "no known problems",
never "safe". Add `--verbose` for every advisory, score band and source.

### Implemented in core

<details>
<summary><b>Show what each function does</b></summary>

- **`analyzeProject()`**: structured project scan. Parses seven dependency manifests
  and five deployment configs from a directory's top level. Sorted, deduplicated,
  fixture-pinned output.
- **`scoreCandidate()`**: the 40/30/15/15 arithmetic, with `"N/A"` factors excluded
  and the surviving weights renormalized rather than silently deflating the total.
- **`gatherSecurityEvidence()`**: Phase 3.5 Stage 1: the OSV.dev advisory query and
  the npm publisher-continuity check. Evidence only; no verdict.
- **`resolveSecurityVerdict()` / `verifyCandidate()`**: Phase 3.5 Stage 2's decision
  table: OSV CRITICAL/HIGH with no fix blocks, with a fix warns, MODERATE/LOW warn,
  a recent publisher handoff warns, an unreachable check floors the verdict at WARN
  ("never read as passed") while an unsupported ecosystem is reported without changing it, DISCARD-weight findings block outright over WARN/FLAG,
  and FLAG rules surface independently as `sqpFlags`.
- **`gatherFactorEvidence()` / `mapPopularityBand()` / `mapMaintenanceBand()`**:
  Phase 4's two live-data factors, split like Phase 3.5: one GitHub request for
  stars and last-push date plus one request for weekly downloads (npm, or
  pypistats.org for PyPI), then
  SKILL.md's band tables as a lookup. Unverified sources stay unverified rather
  than becoming a low score, and one thing gets reported instead of guessed:
  the Maintenance 10 band also requires "active releases", which a push date
  cannot establish. Picking a point inside a band stays judgment.
- **`normalizeSearchHits()`**: Phase 3 Stage C: TierResult[] → deduplicated
  `Candidate[]` with tier provenance. Names are extracted structurally from
  GitHub/npm/PyPI URL shapes (title as fallback), duplicates resolve to the
  earlier tier deterministically.
- **`discoverCapabilities()`**: Phases 2-5 composed. Owns the sequencing rules
  SKILL.md states as prohibitions: ALREADY PRESENT candidates are dropped before
  scoring, BLOCKED ones never rank (but are still returned), the required
  companion search cannot be skipped by accident, and ranking is total and
  reproducible. Its strongest guarantee is that an injected judge may pick a
  point *inside* a verified band and nothing else: Popularity 10 on evidence
  that says 7-9 throws rather than scores.
- **`findCandidates()` / `findCompanionSkills()`**: the two tool-backed phases,
  fully orchestrated: SKILL.md's tier recipes and the four fixed companion
  searches are mechanically filled templates, every tier/source is structurally
  guaranteed to run in canonical order, normalization goes through the tested
  pure path, and the Phase 3.7 gate applies its decision table (rating and
  DISCARD auto-block, WARN/FLAG surface as notes/`sqpFlags`). What stays
  injected, never faked: choosing search terms (Stage A), executing searches
  and judging hits (Stage B), and reading a skill's content for the 3.7 gate.

</details>

### Guards

Two guards keep `packages/` honest about SKILL.md:

- `scripts/check-skill-untouched.sh` asserts `skillmama/SKILL.md` is unchanged and
  byte-identical to its `.claude/skills/` install copy. Copy drift caused two past
  bugs, so the invariant is checked mechanically instead of in review.
- `packages/core/test/skill-conformance.test.js` parses SKILL.md at test time and
  asserts the code agrees with what it says: the weights, both band tables, the
  literal bot-publisher list, the tier headings and query recipes, and the four
  fixed companion searches. Mutation-tested against ten separate SKILL.md edits.
  SKILL.md stays the source of truth; a failure means the code needs updating.

---

## Project Structure

```
SKILLmama/
├── skillmama/
│   └── SKILL.md               # the skill: one file, runs on every platform
├── .claude/
│   └── skills/skillmama/
│       └── SKILL.md           # symlink → ../../../skillmama/SKILL.md
├── .claude-plugin/
│   └── plugin.json            # makes the repo installable as a Claude Code plugin
├── commands/
│   └── stickers.md            # plugin slash command: /skillmama:stickers
├── packages/
│   └── core/                  # deterministic slices of the pipeline, as tested code
├── scripts/
│   └── check-skill-untouched.sh  # guard: SKILL.md and its install copy stay in sync
├── evals/
│   ├── skillmama-ablation.md  # manual trigger/pipeline eval + result log
│   └── skill-on-vs-skill-off-comparison.md  # raw ablation transcript
├── ROADMAP.md                 # what is implemented and what is left
├── CHANGELOG.md
├── REFERENCE.md               # this file
└── README.md
```

**One source of truth.** Until v1.4.7 this repo carried four hand-maintained copies
(`codex/AGENTS.md`, `antigravity/PROMPT.md`, `.claude/commands/skillmama.md`) which had
[quietly drifted apart](CHANGELOG.md) more than once. Every platform reads a plain `SKILL.md`,
so the copies were removed and the Claude Code entry is a symlink. Drift is now impossible
rather than merely discouraged.

> Note for Windows contributors: git needs `core.symlinks=true` (and Developer Mode) to check
> out `.claude/skills/skillmama/SKILL.md` as a real symlink. Without it you'll get a text file
> containing the target path. It only affects the repo-local slash command, not installs.

---

## Evals

SKILLmama ships a manual eval harness at [`evals/skillmama-ablation.md`](evals/skillmama-ablation.md):
5 prompts that should trigger the skill, 5 that shouldn't, run skill-on vs. skill-off. Re-run it
after changing the Trigger rules or the core phases.

The log has already caught and fixed three real bugs:

- A silent empty scan when the working directory didn't match the stated stack.
- Maintenance scores presented as verified when they were actually estimated.
- A deployment-persistence blind spot: recommending an in-process store without checking whether
  the hosting platform's disk survives a restart. This one was found by a real paired
  skill-off/skill-on ablation run, not just inference.

See [`evals/skill-on-vs-skill-off-comparison.md`](evals/skill-on-vs-skill-off-comparison.md) for the full unedited transcript of that ablation run: the same question asked with and without SKILLmama, side by side.

Inspired by [Philipp Schmid](https://github.com/philschmid)'s (Google DeepMind) talk "Don't Ship Skills Without Evals," and the paired skill-on/skill-off ablation methodology from [SkillsBench](https://arxiv.org/abs/2602.12670) (Li et al.), also live at [skillsbench.ai](https://www.skillsbench.ai/).

---

## Demos

**In 30 seconds.** The scores and security results in this overview are examples, not a real run.

![SKILLmama in 30 seconds: your AI suggests a library, SKILLmama checks fit and safety, then ranks the top 3](assets/skillmama-explainer.gif)

**In Antigravity**

![SKILLmama running inside Antigravity](assets/skillmama-antigravity-demo.gif)

---

## Build-in-public series

Ten posts on Dev.to about how SKILLmama was built.

| Part | Topic |
| ---- | ----- |
| [1](https://dev.to/magithar/stop-guessing-which-library-to-use-i-built-an-ai-capability-discovery-engine-3p7p) | Scoring formula, 5-tier search, end-to-end example |
| [2](https://dev.to/magithar/a-high-score-means-nothing-if-the-tool-is-dangerous-so-i-added-a-security-gate-3hpc) | Security gate, SQP rules, companion skills |
| [3](https://dev.to/magithar/i-got-tired-of-asking-what-am-i-missing-so-i-made-my-ai-ask-first-g8) | Project scanner, Flow B, gap analysis |
| [4](https://dev.to/magithar/a-reader-pointed-out-my-ask-first-principle-only-covered-half-my-tool-so-i-fixed-it-345c) | Phase 1.5, constraint confirmation in Flow A |
| [5](https://dev.to/magithar/the-bug-was-in-my-own-instructions-not-my-code-255p) | Tested my own install instructions, found they were wrong |
| [6](https://dev.to/magithar/i-watched-a-talk-called-dont-ship-skills-without-evals-then-checked-if-mine-had-any-1k0e) | Eval harness, trigger-classification tests, bugs found by testing instead of assuming |
| [7](https://dev.to/magithar/i-asked-the-same-question-with-and-without-my-own-skill-the-version-without-it-won-on-one-thing-5gjn) | Paired skill-on/skill-off ablation, the deployment persistence check it exposed, and the live CVE it later caught |
| [8](https://dev.to/magithar/a-reader-asked-what-my-security-check-actually-verifies-the-honest-answer-sent-me-back-to-the-1fif) | Building the live OSV.dev and npm publisher-continuity checks, and the real CVE that proved them |
| [9](https://dev.to/magithar/i-wrote-code-for-a-skill-thats-supposed-to-require-judgment-heres-where-i-drew-the-line-4j81) | The mechanical/judgment boundary, the conformance test, and the crates.io extension |
| [10](https://dev.to/magithar/building-verifiable-security-checks-source-linked-scores-and-honest-verdicts-in-skillmama-511c) | Version and timestamp on every verdict, source links on every score, PyPI downloads, and the skills.sh audit fix |

---

## Related

- [skill-land](https://github.com/Magithar/skill-land): install a skill to the directory the agent
  actually reads, then prove it landed. Works for SKILLmama on Codex and Antigravity, where
  `npx skills add -g` writes somewhere they never look.
- [Magithar/skills](https://github.com/Magithar/skills): more agent skills, in a Claude Code
  marketplace that also lists SKILLmama.
