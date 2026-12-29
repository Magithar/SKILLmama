#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { analyzeProject, type OsvEcosystem } from "../index.js";
import {
  lookUpRelease,
  ReleaseNotFoundError,
  resolveNpmDefaults,
  runCheck,
  splitPackageSpec,
  type CheckTarget,
} from "./check.js";
import {
  renderCheckJson,
  renderCheckSummary,
  renderCheckText,
  renderProfileJson,
  renderProfileText,
} from "./render.js";
import { openInBrowser, renderStickers, STICKERS_URL } from "./stickers.js";
import { paintVerdict, renderGuide, showWelcomeOnce, terminalPalette } from "./welcome.js";

const USAGE = `skillmama — the deterministic half of SKILLmama's pipeline

Usage:
  skillmama scan [dir]        Scan a project directory (default: current directory)
  skillmama check <package>   Run the live-data checks against a published package
                              (lodash and lodash@4.17.15 both work)
  skillmama stickers          Open the free SKILLmama stickers in your browser

Options:
  --json                      Output as JSON
  --verbose                   check: add every advisory, score band and source
  --ecosystem <name>          check: npm (default), PyPI, Go, crates.io
  --version <v>               check: the version you intend to recommend.
                              Omitted on npm, the registry's latest is queried
                              and the substitution is reported.
  --repo <owner/name>         check: GitHub repo for stars and last commit.
                              Omitted on npm, it is read from the packument.
  -h, --help                  Show this help
  -v, --version               On its own: show skillmama's version

check runs the OSV.dev advisory query, the npm publisher-continuity check, and
the Popularity/Maintenance band lookups. It does NOT read the package's docs or
code, so it cannot produce Phase 3.5's content findings — a PASS means the
live-data checks found nothing, not that the package is safe. The output always
lists what was not checked.

Exit codes:
  0  completed; verdict PASS or WARN
  1  failed (unreadable project files, a check that could not run, or a package
     or version that is not on the registry)
  2  usage error
  3  completed; verdict BLOCKED`;

function fail(message: string, code: number): never {
  console.error(`skillmama: ${message}`);
  console.error(USAGE);
  process.exit(code);
}

const ECOSYSTEMS: OsvEcosystem[] = ["npm", "PyPI", "Go", "crates.io"];

const { version: packageVersion } = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8")
) as { version: string };

// --version takes a value for check, so on its own it needs handling first.
const argv = process.argv.slice(2);
if (argv.length === 1 && (argv[0] === "--version" || argv[0] === "-v")) {
  console.log(packageVersion);
  process.exit(0);
}

function parseCommandLine() {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: "boolean" },
        verbose: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        ecosystem: { type: "string" },
        version: { type: "string" },
        repo: { type: "string" },
      },
    });
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : String(cause), 2);
  }
}

const { values, positionals } = parseCommandLine();
showWelcomeOnce(packageVersion, values.json === true);

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
// Bare `skillmama` is what a newcomer types first: the commands that matter,
// not the whole reference.
if (positionals.length === 0) {
  console.log(renderGuide(terminalPalette()));
  process.exit(0);
}

const command = positionals[0];
if (command !== "scan" && command !== "check" && command !== "stickers") {
  fail(`unknown command "${command}" — expected "scan", "check" or "stickers"`, 2);
}

if (command === "stickers") {
  if (positionals.length > 1) {
    fail("too many arguments — usage: skillmama stickers", 2);
  }
  if (values.json) {
    console.log(JSON.stringify({ url: STICKERS_URL }, null, 2));
  } else {
    console.log(renderStickers());
    // Only a person at a terminal gets a browser tab; piped output and CI don't.
    if (process.stdout.isTTY && !process.env.CI) openInBrowser(STICKERS_URL);
  }
} else if (command === "scan") {
  if (positionals.length > 2) {
    fail("too many arguments — usage: skillmama scan [dir]", 2);
  }
  const dir = positionals[1] ?? ".";
  try {
    const profile = await analyzeProject(dir);
    console.log(values.json ? renderProfileJson(profile) : renderProfileText(profile));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`skillmama: scan failed for "${dir}" — ${message}`);
    process.exit(1);
  }
} else {
  if (positionals.length !== 2) {
    fail("usage: skillmama check <package>", 2);
  }
  const { name, version: specVersion } = splitPackageSpec(positionals[1]);
  if (specVersion === "") {
    fail(`no version after the "@" in "${positionals[1]}"`, 2);
  }
  if (specVersion && values.version && specVersion !== values.version) {
    fail(`two different versions given: ${specVersion} and ${values.version}`, 2);
  }
  const wanted = (values.ecosystem ?? "npm").toLowerCase();
  const ecosystem = ECOSYSTEMS.find((known) => known.toLowerCase() === wanted);
  if (!ecosystem) {
    fail(
      `unknown --ecosystem "${values.ecosystem}" — expected one of ${ECOSYSTEMS.join(", ")}`,
      2
    );
  }

  let version = values.version ?? specVersion;
  let repo = values.repo;
  // Notes describe what was actually SUBSTITUTED, decided here, not what
  // the registry happened to report.
  const resolved: string[] = [];
  if ((!version || !repo) && ecosystem === "npm") {
    const defaults = await resolveNpmDefaults(name);
    if (!version && defaults.version) {
      version = defaults.version;
      resolved.push(
        `No --version given, so the registry's latest (${version}) was queried. SKILL.md says to query the version you intend to recommend; pass --version to do that.`
      );
    }
    if (!repo && defaults.repo) {
      repo = defaults.repo;
      resolved.push(`Repository ${repo} was read from the npm metadata, not supplied.`);
    }
  }
  if (!version && ecosystem === "npm") {
    const { status } = await lookUpRelease(name, ecosystem, "latest");
    console.error(
      `skillmama: ${
        status === "missing"
          ? new ReleaseNotFoundError(name, ecosystem).message
          : `could not read the latest version of ${name} from npm. Try again, or pass --version.`
      }`
    );
    process.exit(1);
  }
  if (!version) {
    fail(
      `--version is required for --ecosystem ${ecosystem}: SKILL.md says to query the version you intend to recommend, and only npm's latest can be resolved here`,
      2
    );
  }

  const target: CheckTarget = {
    name,
    ecosystem,
    version,
    ...(repo ? { repo } : {}),
    ...(ecosystem === "npm" ? { npmPackage: name } : {}),
    ...(ecosystem === "PyPI" ? { pypiPackage: name } : {}),
  };

  try {
    const result = await runCheck(target, {
      ...(process.env.GITHUB_TOKEN ? { githubToken: process.env.GITHUB_TOKEN } : {}),
    });
    // Anything the run substituted for the user belongs with the other
    // "this is not what you asked for" notices, at the top.
    result.notRun.unshift(...resolved);
    const palette = terminalPalette();
    if (values.json) {
      console.log(renderCheckJson(result));
    } else {
      const summary = renderCheckSummary(result, (verdict, text) =>
        paintVerdict(verdict, palette, text)
      );
      console.log(
        values.verbose
          ? `${summary}\n\n--- Details ---\n\n${renderCheckText(result, (verdict) => paintVerdict(verdict, palette))}`
          : `${summary}\nMore detail:  add --verbose`
      );
    }
    if (result.security.verdict === "BLOCKED") process.exit(3);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(
      cause instanceof ReleaseNotFoundError
        ? `skillmama: ${message}`
        : `skillmama: check failed for "${name}" — ${message}`
    );
    process.exit(1);
  }
}
