<p align="center"><img src="assets/logo.png" alt="SKILLmama" width="350"/></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-Apache_2.0-blue.svg" alt="License"/>
  <img src="https://img.shields.io/github/v/release/Magithar/SKILLmama?include_prereleases&label=release" alt="Release"/>
  <a href="https://www.npmjs.com/package/skillmama"><img src="https://img.shields.io/npm/dt/skillmama" alt="npm downloads"/></a>
  <a href="https://skills.sh/Magithar/SKILLmama"><img src="https://skills.sh/b/Magithar/SKILLmama" alt="skills.sh"/></a>
</p>

<h3 align="center">Your AI suggested it. Nobody checked it.</h3>

<p align="center">
  SKILLmama is a skill for your AI coding agent. Ask which library, SDK, MCP server or tool to use,<br/>
  and it reads your project, compares the options, checks them for known security issues,<br/>
  and gives you one pick with a reason.
</p>

<p align="center">
  <code>npx skills add Magithar/SKILLmama -a claude-code -g</code><br/>
  then type <code>/skillmama</code> in Claude Code
</p>

<p align="center">
  Also works with <a href="REFERENCE.md#claudeai-web--desktop">Claude.ai</a>, <a href="REFERENCE.md#openai-codex">OpenAI Codex</a>, <a href="REFERENCE.md#antigravity">Antigravity</a> and <a href="REFERENCE.md#opencode">OpenCode</a>.
</p>

---

<p align="center">
  <a href="#see-it-in-action">Demo</a> • <a href="#what-you-get">Example</a> • <a href="#install">Install</a> • <a href="#usage">Usage</a> • <a href="#what-it-checks">What it checks</a> • <a href="REFERENCE.md#core-workflow">How it works</a> • <a href="REFERENCE.md#security--quality-gate">Security</a>
</p>

---

## See it in action

![SKILLmama in 30 seconds: your AI suggests a library, SKILLmama checks fit and safety, blocks one with an unfixed critical flaw, then gives one pick with the reason](assets/skillmama-explainer.gif)

<details>
<summary><b>Watch a run in Claude Code</b></summary>

![SKILLmama in Claude Code: scan the project, confirm constraints, run security checks, and rank the results](assets/skillmama-demo-short.gif)

Recorded before v1.16.0, when the scores came first. You now get the pick first, and the scores when you ask.

</details>

---

<a name="output-format"></a>

## What you get

A real answer from 2026-12-29. The project was a small FastAPI app that already ran Postgres 16.

```
/skillmama find me a vector database for my FastAPI project, open source and self-hosted. I was thinking of Chroma
```

> **Use [pgvector](https://github.com/pgvector/pgvector-python).** You already run Postgres 16 with SQLAlchemy, so vectors sit beside your data with no new service.
>
> - **Checked:** no known security issues in the Python package; publisher history isn't available on PyPI (0.5.1, 2026-12-29 · [OSV](https://osv.dev/list?ecosystem=PyPI&q=pgvector)). Code not reviewed.
> - **Install:** `pip install pgvector==0.5.1`
> - **First:** change `postgres:16` to `pgvector/pgvector:1.0.0-pg16` in `docker-compose.yml`, then run `CREATE EXTENSION vector;`
> - **Why not Chroma:** 1.5.9, the latest, has an [unfixed critical flaw](https://osv.dev/vulnerability/GHSA-f4j7-r4q5-qw2c): unauthenticated code injection through its server's collections endpoint, using a malicious model repository with `trust_remote_code` set to true.
>
> Beat Qdrant, which is solid but adds a second database to run. Say **"why"** for scores and sources, or **"set it up"** and I'll do it.

Say "why" and you get the scores, the runners-up, and a link to the source of every number.
[See the rest of this run](REFERENCE.md#end-to-end-example).

---

<a name="claude-code"></a><a name="openai-codex"></a><a name="antigravity"></a><a name="opencode"></a>

## Install

| Agent | How |
|-------|-----|
| Claude Code | `npx skills add Magithar/SKILLmama -a claude-code -g` |
| Claude.ai | Zip `skillmama/` and upload it under Customize → Skills ([steps](REFERENCE.md#claudeai-web--desktop)) |
| OpenAI Codex | Copy one file into `~/.codex/skills/` ([steps](REFERENCE.md#openai-codex)) |
| Antigravity | Copy one file into `~/.gemini/config/skills/` ([steps](REFERENCE.md#antigravity)) |
| OpenCode | Use the Claude Code install, or copy one file ([steps](REFERENCE.md#opencode)) |

The full security check needs Node.js 20 or newer. To update, run the install again.

---

## Usage

```
/skillmama                                                      scans your project and asks what to find
/skillmama find me a vector database for my FastAPI project
/skillmama what auth library should I use for my Next.js app?
```

On your first run:

1. **It reads your project** to work out your stack. It changes nothing.
2. **It asks one question** about constraints, such as self-hosted or open source only. Reply `none` to skip it.
3. **It searches, checks and scores.** This takes a minute or more, and your agent may ask you to approve a few commands.
4. **You get one pick.** Say "why" for the evidence, or "set it up" to have it installed.

You can also check a package yourself, without an agent:

```bash
npx skillmama check lodash@4.17.15
```

---

<a name="core-workflow"></a>

## What it checks

- **Fit:** your language, framework, database and where you deploy. This is 40% of the score.
- **Known security issues:** the exact version it recommends, looked up on [OSV.dev](https://osv.dev).
- **New publishers:** whether the right to publish changed hands in the last 12 months (npm and crates.io).
- **Upkeep:** stars, downloads and the last commit, each linked to its source.

**What it doesn't check:** it doesn't audit the package's code or its dependencies, and it can't spot a
hijacked maintainer account before someone reports it. When a check couldn't run, the answer says so.

[How it works, in full](REFERENCE.md#core-workflow) · [Known limits](REFERENCE.md#known-limits)

---

## More

- [REFERENCE.md](REFERENCE.md): every install, the security rules, the scoring formula and the CLI
- [Evals](evals/skill-on-vs-skill-off-comparison.md): the same question answered with and without SKILLmama
- [How it was built](REFERENCE.md#build-in-public-series): ten posts
- [CHANGELOG.md](CHANGELOG.md) · [ROADMAP.md](ROADMAP.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md)

## Stickers

Click a sticker to open it, then download the image to print it, use it as a custom emoji, or add it to a post. From a terminal, `npx skillmama stickers` opens this section. With the Claude Code plugin installed, so does `/skillmama:stickers`.

| [<img src="assets/stickers/skillmama-logo.png" alt="SKILLmama logo sticker" width="150">](assets/stickers/skillmama-logo.png) | [<img src="assets/stickers/thumbs-up.png" alt="Thumbs-up sticker" width="150">](assets/stickers/thumbs-up.png) | [<img src="assets/stickers/celebrate.png" alt="Celebration sticker" width="150">](assets/stickers/celebrate.png) | [<img src="assets/stickers/coffee.png" alt="Coffee mug sticker" width="150">](assets/stickers/coffee.png) | [<img src="assets/stickers/sleepy-cat.png" alt="Sleeping cat sticker" width="150">](assets/stickers/sleepy-cat.png) |
|:--:|:--:|:--:|:--:|:--:|
| Logo | Thumbs-up | Celebrate | Coffee | Sleepy cat |

Free to print and share, just don't sell them. The stickers are separate from the code's Apache 2.0 license.
