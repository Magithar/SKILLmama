import {
  gatherFactorEvidence,
  gatherSecurityEvidence,
  mapMaintenanceBand,
  mapPopularityBand,
  type BandOutcome,
  type MaintenanceEvidence,
  type OsvAdvisory,
  type OsvEcosystem,
  type PopularityEvidence,
  type SecurityEvidence,
  type SecurityCheckResult,
} from "../index.js";
import { verifyCandidate } from "../index.js";

/**
 * `skillmama check` — the deterministic half of SKILLmama's per-candidate
 * work, run against live registries.
 *
 * This is deliberately NOT the whole pipeline. `discoverCapabilities()`
 * composes Phases 2-5, but four of its stages are injected judgment
 * (choosing search terms, judging hits, reading a package's docs and code,
 * scoring Compatibility/Simplicity) and a CLI has no LLM to supply them.
 * Rather than stub them with something that looks like an answer, this
 * command runs exactly the parts that need no judgment — the OSV query,
 * the npm publisher-continuity check, stars, npm or PyPI downloads,
 * last-push, and the
 * band lookups — and says plainly which half did not run.
 *
 * The omission is load-bearing, not a caveat: Phase 3.5's verdict is
 * evidence AND content findings, and this passes an empty finding list
 * because nobody read the code. A PASS here means "the live-data checks
 * found nothing", never "this package is safe".
 */

export interface CheckTarget {
  name: string;
  ecosystem: OsvEcosystem;
  version: string;
  repo?: string;
  npmPackage?: string;
  pypiPackage?: string;
}

export interface CheckResult {
  target: CheckTarget;
  /** When the check ran, as an ISO timestamp in UTC. */
  checkedAt: string;
  security: SecurityCheckResult;
  popularity: { evidence: PopularityEvidence[]; band: BandOutcome };
  maintenance: { evidence: MaintenanceEvidence[]; band: BandOutcome };
  /** Always present. The content-inspection half of Phase 3.5 cannot run
   *  here, and every consumer of this result must be told so. */
  notRun: string[];
  /** Set when the registry could not say whether this version exists. */
  releaseUnconfirmed?: true;
  /** Looked up only when the checked version has advisories. */
  newest?: NewestRelease;
}

/**
 * The registry's newest release, as a possible replacement:
 *   same       the checked version already is the newest
 *   clean      OSV lists no advisories for it
 *   affected   OSV lists `advisories` of them
 *   unverified OSV did not answer, so it can't be recommended
 */
export interface NewestRelease {
  version: string;
  status: "same" | "clean" | "affected" | "unverified";
  advisories: number;
}

const CONTENT_INSPECTION_NOTE =
  "Phase 3.5 content inspection did not run: no docs or code were read, so guardrail-circumvention, exfiltration and SQP findings were not looked for. A PASS below means the live-data checks found nothing, not that the package is safe.";

export interface RunCheckOptions {
  fetchImpl?: typeof fetch;
  githubToken?: string;
  today?: string;
}

/** The registry answered, and it has no such package or version. */
export class ReleaseNotFoundError extends Error {
  constructor(name: string, ecosystem: OsvEcosystem, version?: string) {
    super(
      `${name}${version ? `@${version}` : ""} was not found on the public ${ecosystem} registry. ` +
        "The name or version may be misspelled, made up by an AI, private, or unpublished. Don't install it until you know which."
    );
    this.name = "ReleaseNotFoundError";
  }
}

export type ReleaseLookup =
  | { status: "found"; version: string }
  | { status: "missing" }
  | { status: "unknown" };

/**
 * Ask the registry whether this exact release exists. OSV answers "no
 * advisories" for names and versions it has never heard of, so without this
 * a made-up package reads as a PASS.
 *
 * Only a 404/410 means missing. Anything else that isn't a success is
 * "unknown", because an outage says nothing about the package.
 */
export async function lookUpRelease(
  name: string,
  ecosystem: OsvEcosystem,
  version: string,
  fetchImpl: typeof fetch = fetch
): Promise<ReleaseLookup> {
  // OSV's names for the Go standard library and toolchain, which are not
  // modules on the proxy.
  if (ecosystem === "Go" && (name === "stdlib" || name === "toolchain")) {
    return { status: "unknown" };
  }
  try {
    const response = await fetchImpl(releaseUrl(name, ecosystem, version), {
      headers: REGISTRY_HEADERS,
    });
    if (response.status === 404 || response.status === 410) return { status: "missing" };
    if (!response.ok) return { status: "unknown" };
    if (ecosystem !== "npm") return { status: "found", version };
    // npm also accepts tags like "latest" here. OSV does not, so carry on
    // with the version the tag points to.
    const doc = (await response.json()) as { version?: unknown } | null;
    return {
      status: "found",
      version: typeof doc?.version === "string" ? doc.version : version,
    };
  } catch {
    return { status: "unknown" };
  }
}

const REGISTRY_HEADERS = {
  accept: "application/json",
  // crates.io refuses requests without a descriptive User-Agent.
  "user-agent": "skillmama (https://github.com/Magithar/SKILLmama)",
};

/** The Go proxy writes capitals as "!" plus the lowercase letter. */
function escapeGo(text: string): string {
  return text.replace(/[A-Z]/g, (c) => `!${c.toLowerCase()}`);
}

function releaseUrl(name: string, ecosystem: OsvEcosystem, version: string): string {
  const pkg = encodeURIComponent(name);
  const v = encodeURIComponent(version);
  switch (ecosystem) {
    case "npm":
      return `https://registry.npmjs.org/${pkg}/${v}`;
    case "PyPI":
      return `https://pypi.org/pypi/${pkg}/${v}/json`;
    case "crates.io":
      return `https://crates.io/api/v1/crates/${pkg}/${v}`;
    case "Go": {
      const tag = version.startsWith("v") ? version : `v${version}`;
      return `https://proxy.golang.org/${escapeGo(name)}/@v/${escapeGo(tag)}.info`;
    }
  }
}

/** The registry's newest stable version, or undefined if it can't be read. */
async function newestVersion(
  name: string,
  ecosystem: OsvEcosystem,
  fetchImpl: typeof fetch
): Promise<string | undefined> {
  const pkg = encodeURIComponent(name);
  const url = {
    npm: `https://registry.npmjs.org/${pkg}/latest`,
    PyPI: `https://pypi.org/pypi/${pkg}/json`,
    "crates.io": `https://crates.io/api/v1/crates/${pkg}`,
    Go: `https://proxy.golang.org/${escapeGo(name)}/@latest`,
  }[ecosystem];
  try {
    const response = await fetchImpl(url, { headers: REGISTRY_HEADERS });
    if (!response.ok) return undefined;
    const doc = (await response.json()) as {
      version?: unknown;
      Version?: unknown;
      info?: { version?: unknown };
      crate?: { max_stable_version?: unknown };
    } | null;
    const version = {
      npm: doc?.version,
      PyPI: doc?.info?.version,
      "crates.io": doc?.crate?.max_stable_version,
      Go: doc?.Version,
    }[ecosystem];
    // It ends up in an install command, so accept nothing but a version.
    return typeof version === "string" && /^[\w.+!-]+$/.test(version) ? version : undefined;
  } catch {
    return undefined;
  }
}

async function checkNewest(
  target: CheckTarget,
  options: RunCheckOptions
): Promise<NewestRelease | undefined> {
  const version = await newestVersion(target.name, target.ecosystem, options.fetchImpl ?? fetch);
  if (!version) return undefined;
  const bare = (v: string) => (target.ecosystem === "Go" ? v.replace(/^v/, "") : v);
  if (bare(version) === bare(target.version)) return { version, status: "same", advisories: 0 };
  const evidence = await gatherSecurityEvidence(
    { name: target.name, ecosystem: target.ecosystem, version: bare(version) },
    {
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.today ? { today: options.today } : {}),
    }
  );
  const found = advisoriesIn(evidence);
  if (!found) return { version, status: "unverified", advisories: 0 };
  return { version, status: found.length > 0 ? "affected" : "clean", advisories: found.length };
}

/** Undefined when OSV did not answer, which is not the same as none. */
export function advisoriesIn(evidence: SecurityEvidence[]): OsvAdvisory[] | undefined {
  for (const record of evidence) {
    if (record.source === "osv" && record.status === "ok") return record.advisories;
  }
  return undefined;
}

/** OSV files known malware under MAL- ids, usually with no severity. */
export function isMalware(advisory: OsvAdvisory): boolean {
  return [advisory.id, ...advisory.aliases].some((id) => id.startsWith("MAL-"));
}

/** Split "lodash@4.17.15" or "@types/node@22.0.0"; a leading @ is a scope. */
export function splitPackageSpec(spec: string): { name: string; version?: string } {
  const at = spec.lastIndexOf("@");
  return at > 0 ? { name: spec.slice(0, at), version: spec.slice(at + 1) } : { name: spec };
}

/** @throws ReleaseNotFoundError when the registry has no such release. */
export async function runCheck(
  requested: CheckTarget,
  options: RunCheckOptions = {}
): Promise<CheckResult> {
  const release = await lookUpRelease(
    requested.name,
    requested.ecosystem,
    requested.version,
    options.fetchImpl
  );
  if (release.status === "missing") {
    throw new ReleaseNotFoundError(requested.name, requested.ecosystem, requested.version);
  }
  const target =
    release.status === "found" ? { ...requested, version: release.version } : requested;

  const candidate = {
    name: target.name,
    tier: "package-registry" as const,
    url: registryUrl(target),
  };

  const [securityEvidence, factorEvidence] = await Promise.all([
    gatherSecurityEvidence(
      { name: target.name, ecosystem: target.ecosystem, version: target.version },
      {
        ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
        ...(options.today ? { today: options.today } : {}),
      }
    ),
    gatherFactorEvidence(
      {
        ...(target.repo ? { repo: target.repo } : {}),
        ...(target.npmPackage ? { npmPackage: target.npmPackage } : {}),
        ...(target.pypiPackage ? { pypiPackage: target.pypiPackage } : {}),
      },
      {
        ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
        ...(options.githubToken ? { githubToken: options.githubToken } : {}),
      }
    ),
  ]);

  const security = verifyCandidate(candidate, securityEvidence satisfies SecurityEvidence[], []);
  const notRun = [CONTENT_INSPECTION_NOTE];
  if (target.version !== requested.version) {
    notRun.unshift(`"${requested.version}" was resolved to ${target.version}, which is what was checked.`);
  }
  if (release.status === "unknown") {
    const note = `Could not confirm that ${target.name}@${target.version} exists on the ${target.ecosystem} registry.`;
    notRun.push(note);
    // An unverified release must never read as passed.
    if (security.verdict === "PASS") security.verdict = "WARN";
    security.notes = [...(security.notes ?? []), note];
  }
  if (!target.repo) {
    notRun.push(
      "No GitHub repository was resolved, so stars and last-commit date could not be checked."
    );
  }


  // The gate's severity rules skip advisories that carry no severity. A
  // version OSV lists must not PASS, and reported malware is never a maybe.
  const advisories = advisoriesIn(securityEvidence) ?? [];
  const unrated = advisories.filter((a) => a.severity === "UNKNOWN");
  if (unrated.length > 0) {
    if (security.verdict === "PASS") security.verdict = "WARN";
    security.notes = [
      ...(security.notes ?? []),
      `OSV advisories with no severity: ${unrated
        .map((a) => `${a.id}${a.summary ? `: ${a.summary}` : ""} (https://osv.dev/vulnerability/${a.id})`)
        .join("; ")}`,
    ];
  }
  if (advisories.some(isMalware)) security.verdict = "BLOCKED";

  const newest = advisories.length > 0 ? await checkNewest(target, options) : undefined;

  return {
    target,
    checkedAt: new Date().toISOString(),
    security,
    popularity: {
      evidence: factorEvidence.popularity,
      band: mapPopularityBand(factorEvidence.popularity),
    },
    maintenance: {
      evidence: factorEvidence.maintenance,
      band: mapMaintenanceBand(factorEvidence.maintenance, options.today ?? isoToday()),
    },
    notRun,
    ...(release.status === "unknown" ? { releaseUnconfirmed: true as const } : {}),
    ...(newest ? { newest } : {}),
  };
}

function registryUrl(target: CheckTarget): string {
  switch (target.ecosystem) {
    case "npm":
      return `https://www.npmjs.com/package/${target.name}`;
    case "PyPI":
      return `https://pypi.org/project/${target.name}/`;
    case "crates.io":
      return `https://crates.io/crates/${target.name}`;
    case "Go":
      return `https://pkg.go.dev/${target.name}`;
  }
}

function isoToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Read the latest version and `owner/name` off the npm packument, for
 * filling in what the user did not supply. npm-only: every other
 * ecosystem must be told its version explicitly rather than have one
 * guessed for it.
 *
 * Reports only what it FOUND, never what was used. Deciding that is the
 * caller's, and announcing a substitution that did not happen is its own
 * kind of lie — an earlier version pushed the "queried latest" note
 * whenever it ran, including when the user had passed --version and only
 * the repo was being filled in.
 */
export async function resolveNpmDefaults(
  name: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ version?: string; repo?: string }> {
  let payload: unknown = null;
  try {
    const response = await fetchImpl(
      `https://registry.npmjs.org/${encodeURIComponent(name)}`,
      { headers: { accept: "application/json" } }
    );
    if (response.ok) payload = await response.json();
  } catch {
    payload = null;
  }
  if (!payload || typeof payload !== "object") return {};

  const doc = payload as Record<string, unknown>;
  const distTags = doc["dist-tags"];
  const latest =
    distTags && typeof distTags === "object"
      ? (distTags as Record<string, unknown>).latest
      : undefined;

  const result: { version?: string; repo?: string } = {};
  if (typeof latest === "string" && latest !== "") result.version = latest;
  const repo = extractRepo(doc);
  if (repo) result.repo = repo;
  return result;
}

/** "git+https://github.com/owner/name.git" and friends -> "owner/name". */
function extractRepo(doc: Record<string, unknown>): string | undefined {
  const repository = doc.repository;
  const raw =
    typeof repository === "string"
      ? repository
      : repository && typeof repository === "object"
        ? (repository as Record<string, unknown>).url
        : undefined;
  if (typeof raw !== "string") return undefined;
  const match = /github\.com[/:]([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:[/#?].*)?$/.exec(raw);
  return match ? `${match[1]}/${match[2]}` : undefined;
}
