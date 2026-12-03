# SKILLmama

Choose libraries, SDKs, and tools that fit your project. SKILLmama works inside your AI agent to compare options and explain the trade-offs. It also provides a terminal tool for inspecting your stack and checking packages.

## Start here

| What do you want to do? | Start with |
| --- | --- |
| Ask “Which tool should I use?” and get ranked recommendations | [Install the agent skill](#install-the-agent-skill), then [ask your first question](#ask-your-first-question) |
| Scan a project or check a package from your terminal | [Install the npm CLI](#use-the-npm-cli) · requires Node.js 20+ |

Pick the option that fits your task. Each works on its own.

## See it in action

[![SKILLmama demo: choose the agent skill, compare recommendations, then install the npm CLI](assets/skillmama-demo.gif)](assets/skillmama-antigravity-demo.mp4)

**[Watch the 30-second demo (MP4)](assets/skillmama-antigravity-demo.mp4)**

See the agent skill in Antigravity, followed by the npm install command:

1. **Ask for a capability.** Select SKILLmama and ask for a vector database for a Python project.
2. **Set constraints.** The agent asks what matters; this run replies `none` to search broadly.
3. **Compare the options.** Follow the searches, scoring table, recommendations, source links, and install commands.

The agent recording is a historical example. Recommendations, scores, and security findings can change.

Prefer a written walkthrough? [Read a separate FastAPI + PostgreSQL example](REFERENCE.md#end-to-end-example), including ranked picks and security findings.

## Install the agent skill

Use this option for recommendations like the demo. A skill is a set of instructions your AI agent follows. Choose your agent below and click to expand its steps. The terminal commands use macOS/Linux syntax.

<details>
<summary><strong>Claude Code</strong></summary>

Run this in your terminal, then open Claude Code in your project.

```bash
npx skills add Magithar/SKILLmama -a claude-code -g
```

</details>

<details>
<summary><strong>OpenAI Codex</strong></summary>

Copy the skill into your global skills directory, then open a Codex chat in your project.

```bash
mkdir -p ~/.codex/skills/skillmama
curl -fsSL https://raw.githubusercontent.com/Magithar/SKILLmama/main/skillmama/SKILL.md -o ~/.codex/skills/skillmama/SKILL.md
```

</details>

<details>
<summary><strong>Antigravity</strong></summary>

Copy the skill into your global skills directory.

```bash
mkdir -p ~/.gemini/config/skills/skillmama
curl -fsSL https://raw.githubusercontent.com/Magithar/SKILLmama/main/skillmama/SKILL.md -o ~/.gemini/config/skills/skillmama/SKILL.md
```

Fully restart Antigravity. Type `/` in your project and select **SKILLmama**.

</details>

<details>
<summary><strong>Claude.ai (web or desktop)</strong></summary>

Download or clone this repository. From its root, run the command below, then upload `skillmama.zip` under **Customize → Skills → +**. In your chat, describe your stack or attach the relevant project files.

```bash
zip -r skillmama.zip skillmama/
```

</details>

## Ask your first question

1. Open the project you want advice for in your agent. In Claude.ai, describe your stack or attach the relevant project files.
2. Select SKILLmama from your agent's skill picker, or name it explicitly in your message.
3. Send a decision you need to make, including any constraint that would rule out a candidate:

```text
SKILLmama: Find a job queue for my Next.js app. We already run Postgres
and want to avoid adding another service.
```

If you leave out constraints, the skill asks one question before searching; reply with your requirements or `none`.

You should receive up to three ranked picks, each with an explanation of how it fits your project, trade-offs, source links, and install commands. If a check could not run, it is marked **unverified**. Review the options before choosing what to install.

To start with an open-ended project scan, invoke `/skillmama` on its own. If the skill does not appear, see [installation details and troubleshooting](REFERENCE.md#install).

## Use the npm CLI

The CLI is a command you run in your terminal. It scans project files and checks package evidence. Requires **Node.js 20 or later** and npm.

**1. Install once.** Run this in your terminal:

```bash
npm install -g skillmama
```

**2. Scan your project.** Open a terminal in your project's folder, then run:

```bash
skillmama scan .
```

The `.` means the current folder. The result lists the stack found in your dependency and deployment files.

**3. Check a package version.** Replace the example name and version with the package you want to check:

```bash
skillmama check lodash --version 4.17.15
```

This reports version-specific advisory findings and available package evidence. The version above is an example to check.

Prefer to try it without installing globally?

<details>
<summary>Run with npx</summary>

```bash
npx skillmama scan .
npx skillmama check lodash --version 4.17.15
```

</details>

For ranked recommendations, use the [agent skill](#install-the-agent-skill). [More CLI commands and sample output](packages/core/README.md).

## Explore further

- [How candidates are scored](REFERENCE.md#ranking-formula) and [what the security checks cover](REFERENCE.md#security--quality-gate)
- [Installation details and troubleshooting](REFERENCE.md#install)
- [Compare a run with and without the skill](evals/skill-on-vs-skill-off-comparison.md)
- [Demo script and rebuild instructions](assets/demo/SCRIPT.md)
- [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Report a security issue](SECURITY.md)

## Stickers

Click a sticker to open it, then download the image to print it, use it as a custom emoji, or add it to a post. From a terminal, `npx skillmama stickers` opens this section. With the Claude Code plugin installed, so does `/skillmama:stickers`.

| [<img src="assets/stickers/skillmama-logo.png" alt="SKILLmama logo sticker" width="150">](assets/stickers/skillmama-logo.png) | [<img src="assets/stickers/thumbs-up.png" alt="Thumbs-up sticker" width="150">](assets/stickers/thumbs-up.png) | [<img src="assets/stickers/celebrate.png" alt="Celebration sticker" width="150">](assets/stickers/celebrate.png) | [<img src="assets/stickers/coffee.png" alt="Coffee mug sticker" width="150">](assets/stickers/coffee.png) | [<img src="assets/stickers/sleepy-cat.png" alt="Sleeping cat sticker" width="150">](assets/stickers/sleepy-cat.png) |
|:--:|:--:|:--:|:--:|:--:|
| Logo | Thumbs-up | Celebrate | Coffee | Sleepy cat |

Free to print and share, just don't sell them. The stickers are separate from the code's Apache 2.0 license.
