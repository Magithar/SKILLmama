import type { BandOutcome, StackProfile } from "../index.js";
import { advisoriesIn, isMalware, type CheckResult, type CheckTarget } from "./check.js";

/**
 * Pure rendering of a StackProfile for terminal output. No I/O here —
 * main.ts owns process concerns; this module stays unit-testable.
 */

const CATEGORY_LABELS: Record<string, string> = {
  languages: "Languages",
  frameworks: "Frameworks",
  databases: "Databases",
  aiTools: "AI tools",
  authSystems: "Auth systems",
  caching: "Caching",
  queues: "Queues",
  search: "Search",
  storage: "Storage",
  email: "Email",
  payments: "Payments",
  observability: "Observability",
  testing: "Testing",
};

const LABEL_WIDTH = Math.max(
  ...[...Object.values(CATEGORY_LABELS), "Deployment"].map((l) => l.length)
) + 1;

function line(label: string, value: string): string {
  return `${label.padEnd(LABEL_WIDTH)}${value}`;
}

export function renderProfileText(profile: StackProfile): string {
  const rows: string[] = [];
  for (const [key, label] of Object.entries(CATEGORY_LABELS)) {
    const values = profile[key as keyof StackProfile];
    if (Array.isArray(values) && values.length > 0) {
      rows.push(line(label, values.join(", ")));
    }
  }
  if (profile.deploymentTarget) {
    const { value, source } = profile.deploymentTarget;
    rows.push(line("Deployment", `${value} (${source})`));
  }

  const sections: string[] = [];
  if (rows.length === 0) {
    sections.push("No known technologies detected.");
  } else {
    sections.push(rows.join("\n"));
  }

  const matched = Object.entries(profile.matchedDependencies);
  if (matched.length > 0) {
    sections.push(
      "Dependency evidence:\n" +
        matched
          .map(([canonical, names]) => `  ${canonical}: ${names.join(", ")}`)
          .join("\n")
    );
  }
  return sections.join("\n\n");
}

export function renderProfileJson(profile: StackProfile): string {
  return JSON.stringify(profile, null, 2);
}

/**
 * What `skillmama check` prints: the answer, what to do about it, and one line
 * on what was not checked. Everything behind it is in renderCheckText().
 *
 * It never says "safe". Nobody read the code, so the best it can report is
 * that nothing is known against the package.
 */
export function renderCheckSummary(
  result: CheckResult,
  paint: (verdict: string, text: string) => string = (_verdict, text) => text
): string {
  const { target, security, newest } = result;
  const { verdict, evidence } = security;
  const advisories = advisoriesIn(evidence);
  const known = advisories ?? [];
  const malware = known.some(isMalware);
  const severe = known.some((a) => a.severity === "CRITICAL" || a.severity === "HIGH");
  const handoff = evidence.flatMap((r) =>
    r.source === "publisher-continuity" && r.status === "ok" && r.handoff ? [r.handoff] : []
  )[0];

  let headline: string;
  if (verdict === "PASS") headline = "NO KNOWN PROBLEMS";
  else if (malware || (verdict === "BLOCKED" && newest?.status !== "clean")) headline = "DON'T INSTALL";
  else if (verdict === "BLOCKED" || severe) headline = "DON'T USE THIS VERSION";
  else if (known.length > 0) headline = "HAS KNOWN ISSUES";
  else if (handoff) headline = "CHECK BEFORE INSTALLING";
  else headline = "COULDN'T FULLY CHECK";

  const why: string[] = [];
  if (malware) why.push("Reported as malware.");
  if (known.length > 0) why.push(describeAdvisories(known));
  if (handoff) {
    why.push(
      `New publisher: ${handoff.from} handed over to ${handoff.to} on ${handoff.date} (version ${handoff.version}).`
    );
  }

  const todo: string[] = [];
  if (malware) {
    todo.push("If you already installed it, remove it and change any passwords or keys on that machine.");
  } else if (known.length > 0) {
    if (newest?.status === "clean") {
      todo.push(`Use instead:  ${installCommand(target, newest.version)}`);
      todo.push(
        isBreakingJump(target.version, newest.version)
          ? "              No known issues, but it's a big jump, so check for breaking changes."
          : "              No known issues."
      );
    } else if (newest?.status === "same") {
      todo.push("This is already the newest version, so there's no fixed release to move to.");
    } else if (newest?.status === "affected") {
      todo.push(
        `The newest version, ${newest.version}, also has ${count(newest.advisories, "known security issue")}.`
      );
    } else {
      todo.push("Couldn't confirm a version without known issues.");
    }
  } else if (verdict === "PASS") {
    todo.push(`Install:      ${installCommand(target, target.version)}`);
  }

  const checked: string[] = [];
  const notChecked = ["the package's code"];
  (advisories ? checked : notChecked).push(
    advisories ? "security advisories" : "security advisories (OSV didn't answer)"
  );
  const history = evidence.find((r) => r.source === "publisher-continuity");
  if (history?.status === "ok") checked.push("publisher history");
  else if (history?.status === "unverified") {
    notChecked.push(
      history.reason === "unsupported-ecosystem"
        ? `publisher history (${target.ecosystem} doesn't publish it)`
        : "publisher history (the registry didn't answer)"
    );
  }
  for (const record of result.popularity.evidence) {
    if (record.status === "ok" || record.reason === "no-npm-package") continue;
    if (record.source !== "github-stars") notChecked.push("download count (no answer)");
    else if (record.reason === "no-repo") notChecked.push("GitHub activity (add --repo owner/name)");
    else notChecked.push("GitHub activity (no answer)");
  }
  if (result.releaseUnconfirmed) notChecked.push("whether this version exists");

  const facts = renderFacts(result);
  return [
    [`${target.name} ${target.version}   ${paint(verdict, headline)}`, ...why].join("\n"),
    todo.join("\n"),
    [
      ...(facts ? [`Usage:        ${facts}`] : []),
      ...(checked.length > 0 ? [`Checked:      ${checked.join(", ")}`] : []),
      `Not checked:  ${notChecked.join(", ")}`,
    ].join("\n"),
  ]
    .filter((section) => section !== "")
    .join("\n\n");
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** "5 known security issues: 3 high, 2 moderate." */
function describeAdvisories(advisories: { severity: string }[]): string {
  const parts = ["CRITICAL", "HIGH", "MODERATE", "LOW", "UNKNOWN"].flatMap((severity) => {
    const n = advisories.filter((a) => a.severity === severity).length;
    return n > 0 ? [`${n} ${severity === "UNKNOWN" ? "unrated" : severity.toLowerCase()}`] : [];
  });
  return `${count(advisories.length, "known security issue")}: ${parts.join(", ")}.`;
}

function installCommand({ name, ecosystem }: CheckTarget, version: string): string {
  switch (ecosystem) {
    case "npm":
      return `npm install ${name}@${version}`;
    case "PyPI":
      return `pip install ${name}==${version}`;
    case "crates.io":
      return `cargo add ${name}@${version}`;
    case "Go":
      return `go get ${name}@${version.startsWith("v") ? version : `v${version}`}`;
  }
}

/** A new major version, or a new minor one while still on 0.x. */
function isBreakingJump(from: string, to: string): boolean {
  const parse = (v: string) => v.replace(/^v/, "").split(".").map((part) => parseInt(part, 10));
  const [a, b] = [parse(from), parse(to)];
  return a[0] !== b[0] || (a[0] === 0 && a[1] !== b[1]);
}

/** The numbers themselves, leaving out whatever could not be read. */
function renderFacts({ popularity, maintenance }: CheckResult): string {
  const facts: string[] = [];
  for (const record of popularity.evidence) {
    if (record.status !== "ok") continue;
    if (record.source === "github-stars") facts.push(`${record.stars.toLocaleString("en-US")} stars`);
    else facts.unshift(`${record.weeklyDownloads.toLocaleString("en-US")} downloads a week`);
  }
  for (const record of maintenance.evidence) {
    if (record.status !== "ok") continue;
    facts.push(`last code push ${record.lastCommitDate}`);
    if (record.archived) facts.push("ARCHIVED, no longer maintained");
  }
  return facts.join(" · ");
}

/**
 * The full report behind `skillmama check --verbose`. Same posture as the
 * profile renderer: pure, no I/O. The ordering is fixed so identical input
 * produces byte-identical output.
 *
 * One rule shapes the whole layout: what did NOT run is printed FIRST,
 * above the verdict. A reader who stops after the first screen must not
 * come away thinking a package was cleared when only half the gate ran.
 */
export function renderCheckText(
  result: CheckResult,
  paintVerdict: (verdict: string) => string = (verdict) => verdict
): string {
  const { target, security, popularity, maintenance } = result;
  const sections: string[] = [];

  sections.push(`${target.name}@${target.version}  (${target.ecosystem})`);

  sections.push(
    "Not checked:\n" + result.notRun.map((note) => `  ! ${note}`).join("\n")
  );

  sections.push(`Verdict  ${paintVerdict(security.verdict)}`);

  if (security.notes && security.notes.length > 0) {
    sections.push(security.notes.map((note) => `  - ${note}`).join("\n"));
  }
  if (security.sqpFlags && security.sqpFlags.length > 0) {
    sections.push(`  Flags: ${security.sqpFlags.join(", ")}`);
  }

  sections.push(
    ["Popularity", "Maintenance"]
      .map((label, i) => {
        const outcome = i === 0 ? popularity.band : maintenance.band;
        return `${label.padEnd(LABEL_WIDTH)}${renderBand(outcome)}`;
      })
      .join("\n") +
      "\n" +
      [...popularity.band.notes, ...maintenance.band.notes]
        .map((note) => `  - ${note}`)
        .join("\n")
  );

  const sources = renderSources(result);
  if (sources) sections.push(sources);

  return sections.join("\n\n");
}

/**
 * One line per evidence record, in the order the checks ran, so every
 * verdict and band above can be traced to the page it came from. Records
 * with nothing to point at (no repo, no npm package, unsupported
 * ecosystem) still get a line, saying so, rather than vanishing.
 */
function renderSources(result: CheckResult): string {
  const records = [
    ...result.security.evidence,
    ...result.popularity.evidence,
    ...result.maintenance.evidence,
  ];
  if (records.length === 0) return "";
  const width = Math.max(...records.map((r) => r.source.length)) + 2;
  return (
    "Sources:\n" +
    records
      .map((record) => {
        const url = (record as { sourceUrl?: unknown }).sourceUrl;
        const where =
          typeof url === "string" && url !== ""
            ? url
            : `none (${record.status === "unverified" ? record.reason : "no link"})`;
        const status = record.status === "ok" ? "ok" : "unverified";
        return `  ${record.source.padEnd(width)}${status.padEnd(12)}${where}`;
      })
      .join("\n")
  );
}

function renderBand(outcome: BandOutcome): string {
  if (outcome.status === "unbanded") {
    return "N/A (unverified)";
  }
  const { low, high } = outcome.band;
  const range = low === high ? `${low}` : `${low}-${high}`;
  return `${range}/10  (pick a point in this band)`;
}

export function renderCheckJson(result: CheckResult): string {
  return JSON.stringify(result, null, 2);
}
