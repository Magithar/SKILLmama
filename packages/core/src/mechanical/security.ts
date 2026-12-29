import type {
  AdvisorySeverity,
  ContentFinding,
  GateVerdict,
  OsvAdvisory,
  PublisherHandoff,
  SecurityCheckResult,
  SecurityEvidence,
} from "../contracts/security.js";
import type { Candidate } from "../contracts/candidate.js";

/**
 * Phase 3.5 Stage 1 — EVIDENCE gathering, implemented.
 *
 * The two live-data checks SKILL.md runs are plain HTTP APIs, so the work
 * is genuinely mechanical: query OSV.dev for advisories at a specific
 * version, pull the npm packument for publisher continuity, and normalize
 * both responses into SecurityEvidence records. The normalization traps
 * SKILL.md documents live here, not with the caller: advisories are
 * deduped on aliases with severity read off the GHSA twin, the version
 * queried is the one the caller intends to recommend, and bot/unknown
 * publishers are dropped before handoff detection.
 *
 * Honesty boundary (per contracts/security.ts): transport failure degrades
 * to `status: "unverified"` — SKILL.md: "Never let an unverified candidate
 * read as having passed" — but structurally invalid data throws loudly,
 * same policy as analyzeProject() with a malformed manifest. What this
 * module deliberately does NOT do is judgment: turning evidence into a
 * GateVerdict is verifyCandidate()'s job (stage 2, LLM reasoning).
 */

/** Ecosystems SKILL.md's OSV query names, spelled exactly as OSV expects
 *  them in the request body ("PyPI", not "pypi"; "crates.io", not "cargo"). */
export type OsvEcosystem = "npm" | "PyPI" | "Go" | "crates.io";

/**
 * The package whose security evidence is being gathered. `version` is the
 * version the caller intends to RECOMMEND — SKILL.md's second OSV trap:
 * "Query the version you intend to recommend, not the latest." This module
 * never resolves "latest" itself; that decision stays with the caller.
 */
export interface SecurityTarget {
  name: string;
  ecosystem: OsvEcosystem;
  version: string;
}

export interface GatherSecurityEvidenceOptions {
  /** Injectable transport — tests substitute a stub keyed by URL.
   *  Defaults to global fetch (Node >= 18). */
  fetchImpl?: typeof fetch;
  /** ISO date (YYYY-MM-DD) anchoring the 12-month handoff recency window.
   *  An explicit input rather than hidden clock state, so results stay
   *  reproducible; defaults to the local date, matching the reference
   *  implementation's datetime.date.today(). */
  today?: string;
}

/** Literal bot/automation publisher list from SKILL.md Check 2. Kept exact
 *  on purpose: a regex generalization was measured against it across 98
 *  packages and scored identically, so it is complexity with no benefit. */
export const NPM_BOT_PUBLISHERS: ReadonlySet<string> = new Set([
  "GitHub Actions",
  "semantic-release-bot",
  "npm",
  "types",
  "oss-bot",
  "npm-cli-ops",
  "react-bot",
  "renovate-bot",
]);

const OSV_QUERY_URL = "https://api.osv.dev/v1/query";
const NPM_REGISTRY_BASE = "https://registry.npmjs.org";
const CRATES_IO_BASE = "https://crates.io/api/v1/crates";
/** crates.io's crawler policy 403s any request without a descriptive,
 *  contactable User-Agent — npm and OSV impose no such requirement. */
const CRATES_IO_USER_AGENT = "skillmama (https://github.com/Magithar/SKILLmama)";

const OSV_ECOSYSTEMS: readonly OsvEcosystem[] = ["npm", "PyPI", "Go", "crates.io"];

/** Human-checkable pages for each Stage 1 fact. OSV's query API is a POST,
 *  so the osv.dev package listing stands in for it; it lists advisories
 *  for every version, while the API was asked about one. */
export function osvListUrl(name: string, ecosystem: OsvEcosystem): string {
  return `https://osv.dev/list?ecosystem=${encodeURIComponent(ecosystem)}&q=${encodeURIComponent(name)}`;
}

export function osvAdvisoryUrl(id: string): string {
  return `https://osv.dev/vulnerability/${encodeURIComponent(id)}`;
}

/** The registry document the publisher history is read from. npmjs.com
 *  does not show who published each version; the JSON does. */
export function npmRegistryUrl(name: string): string {
  return `${NPM_REGISTRY_BASE}/${encodeURIComponent(name)}`;
}

export function cratesVersionsUrl(name: string): string {
  return `https://crates.io/crates/${encodeURIComponent(name)}/versions`;
}

function assertValidTarget(target: SecurityTarget): void {
  if (!target || typeof target !== "object") {
    throw new Error("gatherSecurityEvidence: target must be an object");
  }
  if (typeof target.name !== "string" || target.name === "") {
    throw new Error("gatherSecurityEvidence: target.name must be a non-empty string");
  }
  if (!OSV_ECOSYSTEMS.includes(target.ecosystem)) {
    throw new Error(
      `gatherSecurityEvidence: target.ecosystem must be one of ${OSV_ECOSYSTEMS.join(", ")}, got ${JSON.stringify(target.ecosystem)}`
    );
  }
  if (typeof target.version !== "string" || target.version === "") {
    throw new Error("gatherSecurityEvidence: target.version must be a non-empty string");
  }
}

async function fetchJson(
  url: string,
  init: RequestInit,
  doFetch: typeof fetch
): Promise<unknown> {
  try {
    const response = await doFetch(url, init);
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * OSV.dev query response -> deduplicated OsvAdvisory[]. Pure.
 *
 * Severity is `vulns[].database_specific.severity`, case-normalized, with
 * anything missing or unrecognized mapped to UNKNOWN (never guessed).
 * `hasFix` is true iff any affected[].ranges[].events[] carries a `fixed`
 * event. Malformed individual vuln records are skipped; the envelope shape
 * itself (no vulns array) yields [] — an empty result from a reachable API
 * genuinely means "no advisories".
 *
 * Dedupe (SKILL.md's PyPI trap): PyPI returns PYSEC-* records with
 * `severity: UNKNOWN` duplicating the GHSA-* record for the same flaw, so
 * records sharing any id/alias are clustered (transitively — A~B, B~C is
 * one flaw) and collapsed to a single advisory. The representative carries
 * the cluster's rescued severity: prefer members that know their severity,
 * preferring the GHSA twin among them, tie-broken lexicographically by id
 * so the choice is deterministic. Cluster aliases merge every member's ids
 * and aliases; hasFix is the disjunction.
 */
interface ParsedOsvVuln {
  id: string;
  aliases: string[];
  severity: AdvisorySeverity;
  hasFix: boolean;
  summary?: string;
}

export function normalizeOsvQueryResponse(payload: unknown): OsvAdvisory[] {
  const vulns =
    payload && typeof payload === "object" && Array.isArray((payload as Record<string, unknown>).vulns)
      ? ((payload as Record<string, unknown>).vulns as unknown[])
      : [];

  const parsed: ParsedOsvVuln[] = [];
  for (const vuln of vulns) {
    if (!vuln || typeof vuln !== "object") continue;
    const v = vuln as Record<string, unknown>;
    if (typeof v.id !== "string" || v.id === "") continue;
    parsed.push({
      id: v.id,
      aliases: Array.isArray(v.aliases)
        ? v.aliases.filter((alias): alias is string => typeof alias === "string")
        : [],
      severity: normalizeSeverity(
        v.database_specific && typeof v.database_specific === "object"
          ? (v.database_specific as Record<string, unknown>).severity
          : undefined
      ),
      hasFix: vulnHasFix(v),
      ...(typeof v.summary === "string" && v.summary !== "" ? { summary: v.summary } : {}),
    });
  }

  // Union-find over {id} ∪ aliases: shared identifiers mean same flaw.
  const parent = parsed.map((_, i) => i);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i]));
  const union = (a: number, b: number): void => {
    parent[find(a)] = find(b);
  };
  const owner = new Map<string, number>();
  for (const [i, item] of parsed.entries()) {
    for (const key of [item.id, ...item.aliases]) {
      const prev = owner.get(key);
      if (prev === undefined) owner.set(key, i);
      else union(prev, i);
    }
  }

  const clusters = new Map<number, ParsedOsvVuln[]>();
  for (const [i, item] of parsed.entries()) {
    const root = find(i);
    const cluster = clusters.get(root);
    if (cluster) cluster.push(item);
    else clusters.set(root, [item]);
  }

  const merged: OsvAdvisory[] = [];
  for (const members of clusters.values()) {
    merged.push(mergeCluster(members));
  }
  return merged.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function normalizeSeverity(raw: unknown): AdvisorySeverity {
  const upper = typeof raw === "string" ? raw.toUpperCase() : "";
  return upper === "CRITICAL" ||
    upper === "HIGH" ||
    upper === "MODERATE" ||
    upper === "LOW"
    ? upper
    : "UNKNOWN";
}

function vulnHasFix(vuln: Record<string, unknown>): boolean {
  const affected = vuln.affected;
  if (!Array.isArray(affected)) return false;
  for (const entry of affected) {
    const ranges =
      entry && typeof entry === "object"
        ? (entry as Record<string, unknown>).ranges
        : undefined;
    if (!Array.isArray(ranges)) continue;
    for (const range of ranges) {
      const events =
        range && typeof range === "object"
          ? (range as Record<string, unknown>).events
          : undefined;
      if (!Array.isArray(events)) continue;
      if (
        events.some(
          (event) =>
            event !== null && typeof event === "object" && "fixed" in event
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function mergeCluster(members: ParsedOsvVuln[]): OsvAdvisory {
  const byId = [...members].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const informed = byId.filter((m) => m.severity !== "UNKNOWN");
  const pool = informed.length > 0 ? informed : byId;
  const representative =
    pool.find((m) => m.id.startsWith("GHSA-")) ?? pool[0];

  const keys = new Set<string>();
  for (const member of byId) {
    keys.add(member.id);
    for (const alias of member.aliases) keys.add(alias);
  }
  keys.delete(representative.id);

  const summary =
    representative.summary ?? byId.find((m) => m.summary)?.summary;

  return {
    id: representative.id,
    aliases: [...keys].sort(),
    severity: representative.severity,
    hasFix: byId.some((m) => m.hasFix),
    ...(summary ? { summary } : {}),
  };
}

type ParsedPublishHistoryEntry = {
  version: string;
  publisher: string;
  date: string;
  publishedAt: number;
};

/**
 * npm packument -> recent human-to-human publisher handoff, or null. Pure.
 * This is the implementation of SKILL.md Check 2, which runs it through the
 * CLI. Four rules make it a signal instead of noise:
 *
 *  - Versions sort by publish TIME, never packument key order — backport
 *    releases (4.x published after 5.x) break key order.
 *  - Bot and unknown publishers are dropped BEFORE detection (versions
 *    with no `_npmUser.name` are dropped, not treated as a publisher);
 *    a move to `GitHub Actions` is a CI migration, not a handoff.
 *  - A handoff requires the old guard to NEVER publish again once the
 *    newcomer arrives — any human-to-human change fires on express,
 *    lodash, and chalk, which rotate releases among an active team.
 *  - Only the most recent qualifying handoff survives, and only under
 *    12 months old (measured 51% of npm carries a stale handoff; 7% with
 *    the filter) — stale ones return null, never a record.
 *
 * Structurally invalid input throws loudly instead of reading as clean —
 * same policy as analyzeProject() with a malformed manifest: the registry
 * answered, so "unreachable" would be a lie and silence a false PASS.
 */
export function detectPublisherHandoff(
  packument: unknown,
  today: string
): PublisherHandoff | null {
  if (typeof today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(today) ||
      !Number.isFinite(Date.parse(today))) {
    throw new Error(
      `detectPublisherHandoff: today must be an ISO date (YYYY-MM-DD), got ${JSON.stringify(today)}`
    );
  }
  if (!packument || typeof packument !== "object") {
    throw new Error("detectPublisherHandoff: packument must be an object");
  }
  const doc = packument as Record<string, unknown>;
  const versionsRecord = doc.versions as Record<string, unknown>;
  const timeMap = doc.time as Record<string, unknown>;
  if (!versionsRecord || typeof versionsRecord !== "object" || Array.isArray(versionsRecord) ||
      !timeMap || typeof timeMap !== "object" || Array.isArray(timeMap)) {
    throw new Error(
      "detectPublisherHandoff: packument is missing usable versions/time maps — is this actually an npm packument?"
    );
  }

  const history: ParsedPublishHistoryEntry[] = [];
  for (const [version, manifest] of Object.entries(versionsRecord)) {
    const publishedAt = timeMap[version];
    if (typeof publishedAt !== "string" || !Number.isFinite(Date.parse(publishedAt))) {
      continue; // SKILL.md filters to versions present in the time map
    }
    const publisher =
      manifest && typeof manifest === "object"
        ? (manifest as Record<string, unknown>)._npmUser
        : undefined;
    const name =
      publisher && typeof publisher === "object"
        ? (publisher as Record<string, unknown>).name
        : undefined;
    history.push({
      version,
      publisher: typeof name === "string" && !NPM_BOT_PUBLISHERS.has(name) ? name : "",
      date: publishedAt.slice(0, 10),
      publishedAt: Date.parse(publishedAt),
    });
  }
  return findRecentHumanHandoff(history, today);
}

/**
 * Shared handoff-detection algorithm over an already-parsed, ecosystem-
 * agnostic publish history. `entry.publisher === ""` means "not a human
 * account" (bot/CI/unknown) and must already be excluded by the caller —
 * this function only sorts, requires the old guard never to return, and
 * applies the 12-month recency filter. See detectPublisherHandoff()'s doc
 * comment for why each of those rules exists; the reasoning is the same
 * regardless of which registry the history came from.
 */
function findRecentHumanHandoff(
  history: ParsedPublishHistoryEntry[],
  today: string
): PublisherHandoff | null {
  const sorted = [...history].sort((a, b) => a.publishedAt - b.publishedAt);
  const humans = sorted.filter((entry) => entry.publisher !== "");

  const seen = new Set<string>();
  let lastHandoff: { prev: ParsedPublishHistoryEntry; newcomer: ParsedPublishHistoryEntry } | undefined;
  for (const [i, entry] of humans.entries()) {
    const oldGuardReturns = humans
      .slice(i)
      .some((later) => seen.has(later.publisher));
    if (seen.size > 0 && !seen.has(entry.publisher) && !oldGuardReturns) {
      lastHandoff = { prev: humans[i - 1], newcomer: entry };
    }
    seen.add(entry.publisher);
  }
  if (!lastHandoff) return null;

  const days =
    (Date.parse(today) - Date.parse(lastHandoff.newcomer.date)) / 86_400_000;
  const months = days / 30.44;
  if (!(months < 12)) return null; // stale handoffs are never reported

  return {
    from: lastHandoff.prev.publisher,
    to: lastHandoff.newcomer.publisher,
    version: lastHandoff.newcomer.version,
    date: lastHandoff.newcomer.date,
  };
}

/**
 * crates.io crate response -> recent human-to-human publisher handoff, or
 * null. Pure. Same four rules as detectPublisherHandoff(), adapted to
 * crates.io's shape:
 *
 *  - `GET /api/v1/crates/{crate}` embeds the full `versions[]` array
 *    directly (no separate time map to join, unlike npm), each with `num`,
 *    `created_at`, and a nullable `published_by.login`.
 *  - crates.io has no literal bot list. `published_by` is null both for
 *    trusted publishing (`trustpub_data` set — a CI-based release with no
 *    human account, crates.io's equivalent of npm's `GitHub Actions`) and
 *    for legacy versions published before crates.io tracked publishers at
 *    all. Either way, a null `published_by` is not a human account and is
 *    dropped before detection, same treatment as npm's missing `_npmUser`.
 *  - The old-guard-never-returns and 12-month recency rules are identical;
 *    rustls rotates releases among an active team (ctz, djc, cpu) the same
 *    way express/lodash/chalk do on npm, so the "any change is a handoff"
 *    shortcut would be just as wrong here.
 *
 * Structurally invalid input throws loudly — same policy as
 * detectPublisherHandoff().
 */
export function detectCratesIoPublisherHandoff(
  crateResponse: unknown,
  today: string
): PublisherHandoff | null {
  if (typeof today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(today) ||
      !Number.isFinite(Date.parse(today))) {
    throw new Error(
      `detectCratesIoPublisherHandoff: today must be an ISO date (YYYY-MM-DD), got ${JSON.stringify(today)}`
    );
  }
  if (!crateResponse || typeof crateResponse !== "object") {
    throw new Error("detectCratesIoPublisherHandoff: crateResponse must be an object");
  }
  const versions = (crateResponse as Record<string, unknown>).versions;
  if (!Array.isArray(versions)) {
    throw new Error(
      "detectCratesIoPublisherHandoff: crateResponse is missing a usable versions array — is this actually a crates.io crate response?"
    );
  }

  const history: ParsedPublishHistoryEntry[] = [];
  for (const entry of versions) {
    if (!entry || typeof entry !== "object") continue;
    const v = entry as Record<string, unknown>;
    if (typeof v.num !== "string" || v.num === "") continue;
    if (typeof v.created_at !== "string" || !Number.isFinite(Date.parse(v.created_at))) {
      continue;
    }
    const publishedBy = v.published_by;
    const login =
      publishedBy && typeof publishedBy === "object"
        ? (publishedBy as Record<string, unknown>).login
        : undefined;
    history.push({
      version: v.num,
      publisher: typeof login === "string" ? login : "",
      date: v.created_at.slice(0, 10),
      publishedAt: Date.parse(v.created_at),
    });
  }
  return findRecentHumanHandoff(history, today);
}

function isoLocalDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Both Stage 1 checks for one package, as SecurityEvidence[] in canonical
 * order: [osv, publisher-continuity]. Transport-level failure (network
 * error, non-2xx, unparseable body) degrades that check to
 * `{ status: "unverified", reason: "unreachable" }` per SKILL.md — the
 * consumer must surface unverified records, never drop them. Publisher
 * continuity covers npm and crates.io, the two registries that expose a
 * real per-release publisher; PyPI, Go, and RubyGems yield
 * `reason: "unsupported-ecosystem"` so a candidate on those registries can
 * never imply it was checked.
 */
export async function gatherSecurityEvidence(
  target: SecurityTarget,
  options: GatherSecurityEvidenceOptions = {}
): Promise<SecurityEvidence[]> {
  assertValidTarget(target);
  const doFetch = options.fetchImpl ?? fetch;
  const today = options.today ?? isoLocalDate();

  const osvUrl = osvListUrl(target.name, target.ecosystem);

  const [osvEvidence, continuityEvidence] = await Promise.all([
    (async (): Promise<SecurityEvidence> => {
      const payload = await fetchJson(
        OSV_QUERY_URL,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            package: { name: target.name, ecosystem: target.ecosystem },
            version: target.version,
          }),
        },
        doFetch
      );
      if (payload === null) {
        return { source: "osv", status: "unverified", reason: "unreachable", sourceUrl: osvUrl };
      }
      return {
        source: "osv",
        status: "ok",
        queriedVersion: target.version,
        advisories: normalizeOsvQueryResponse(payload),
        sourceUrl: osvUrl,
      };
    })(),
    (async (): Promise<SecurityEvidence> => {
      if (target.ecosystem === "npm") {
        const sourceUrl = npmRegistryUrl(target.name);
        const payload = await fetchJson(
          sourceUrl,
          { headers: { accept: "application/json" } },
          doFetch
        );
        if (payload === null) {
          return { source: "publisher-continuity", status: "unverified", reason: "unreachable", sourceUrl };
        }
        return {
          source: "publisher-continuity",
          status: "ok",
          handoff: detectPublisherHandoff(payload, today),
          sourceUrl,
        };
      }
      if (target.ecosystem === "crates.io") {
        const payload = await fetchJson(
          `${CRATES_IO_BASE}/${encodeURIComponent(target.name)}`,
          { headers: { accept: "application/json", "user-agent": CRATES_IO_USER_AGENT } },
          doFetch
        );
        const sourceUrl = cratesVersionsUrl(target.name);
        if (payload === null) {
          return { source: "publisher-continuity", status: "unverified", reason: "unreachable", sourceUrl };
        }
        return {
          source: "publisher-continuity",
          status: "ok",
          handoff: detectCratesIoPublisherHandoff(payload, today),
          sourceUrl,
        };
      }
      return {
        source: "publisher-continuity",
        status: "unverified",
        reason: "unsupported-ecosystem",
      };
    })(),
  ]);

  return [osvEvidence, continuityEvidence];
}

/**
 * Phase 3.5 Stage 2 — the evidence/finding -> verdict mapping, implemented.
 *
 * The rule classes in SKILL.md Phase 3.5 are a fixed decision table over
 * its inputs, so given SecurityEvidence[] (Stage 1, above) and
 * ContentFinding[] (produced upstream by an LLM reading the candidate's
 * docs/code), emitting the verdict is genuinely mechanical:
 *
 *   BLOCKED — any DISCARD-weight finding; or any OSV CRITICAL/HIGH advisory
 *   with no `fixed` version. DISCARD wins outright over WARN and FLAG: a
 *   candidate is never downgraded because lesser rules also matched.
 *
 *   WARN — OSV CRITICAL/HIGH WITH a fix ("recommend the fixed version");
 *   MODERATE/LOW advisories ("summarize rather than discard"); a recent
 *   publisher handoff ("name both publishers and the version and date,
 *   let the user judge"); WARN-weight findings. Also the floor when a
 *   check is `unreachable`: it was attempted and failed, SKILL.md says
 *   "never let an unverified candidate read as having passed", and the
 *   closed GateVerdict union has no third honest state.
 *
 *   `unsupported-ecosystem` is reported but does NOT floor the verdict.
 *   PyPI and Go never publish a per-release uploader, so the check can't
 *   run for any of their packages, and a WARN that fires on every
 *   candidate in an ecosystem teaches the reader to ignore WARN (the same
 *   reasoning as SKILL.md's 12-month handoff filter). SKILL.md lists no
 *   WARN rule for it and asks only for `N/A (unsupported ecosystem)`; the
 *   note below keeps it visible so a PASS never implies it was checked.
 *
 *   FLAG findings never change the verdict: their rule ids go to sqpFlags,
 *   reported independently per SKILL.md.
 *
 * Notes are emitted in one fixed order (OSV blockers by id, then DISCARD
 * findings in input order, then fixable advisories, then the MODERATE/LOW
 * summary, then the handoff, then WARN findings, then unverified notices,
 * then FLAG notes) so identical inputs always produce byte-identical
 * output. Structurally invalid input throws loudly — same policy as
 * gatherSecurityEvidence(): silence here would be a false PASS.
 */
export interface GateMapping {
  verdict: GateVerdict;
  notes: string[];
  /** Deduplicated FLAG rule ids, first-occurrence order preserved. */
  sqpFlags: string[];
}

const FINDING_WEIGHTS = ["DISCARD", "WARN", "FLAG"] as const;
const SEVERITIES = ["CRITICAL", "HIGH", "MODERATE", "LOW", "UNKNOWN"] as const;

function assertValidEvidence(evidence: SecurityEvidence[]): void {
  if (!Array.isArray(evidence)) {
    throw new Error("resolveSecurityVerdict: evidence must be an array");
  }
  if (evidence.length === 0) {
    throw new Error(
      "resolveSecurityVerdict: evidence is empty — no check ran at all, refusing to emit a verdict"
    );
  }
  for (const [i, record] of evidence.entries()) {
    if (!record || typeof record !== "object") {
      throw new Error(`resolveSecurityVerdict: evidence[${i}] must be an object`);
    }
    if (record.source !== "osv" && record.source !== "publisher-continuity") {
      throw new Error(
        `resolveSecurityVerdict: evidence[${i}].source must be "osv" or "publisher-continuity", got ${JSON.stringify(record)}`
      );
    }
    if (record.source === "osv") {
      if (record.status === "ok") {
        if (typeof record.queriedVersion !== "string" || record.queriedVersion === "") {
          throw new Error(`resolveSecurityVerdict: evidence[${i}].queriedVersion must be a non-empty string`);
        }
        if (!Array.isArray(record.advisories)) {
          throw new Error(`resolveSecurityVerdict: evidence[${i}].advisories must be an array`);
        }
        for (const [j, advisory] of record.advisories.entries()) {
          if (!advisory || typeof advisory !== "object" || typeof advisory.id !== "string" || advisory.id === "") {
            throw new Error(`resolveSecurityVerdict: evidence[${i}].advisories[${j}].id must be a non-empty string`);
          }
          if (!(SEVERITIES as readonly string[]).includes(advisory.severity)) {
            throw new Error(
              `resolveSecurityVerdict: evidence[${i}].advisories[${j}].severity must be one of ${SEVERITIES.join(", ")}, got ${JSON.stringify(advisory.severity)}`
            );
          }
          if (typeof advisory.hasFix !== "boolean") {
            throw new Error(`resolveSecurityVerdict: evidence[${i}].advisories[${j}].hasFix must be a boolean`);
          }
        }
      } else if (record.reason !== "unreachable") {
        throw new Error(`resolveSecurityVerdict: evidence[${i}] has invalid unverified reason for osv`);
      }
    } else if (record.source === "publisher-continuity") {
      if (record.status === "ok") {
        const handoff = record.handoff;
        if (handoff !== null &&
            (!handoff || typeof handoff !== "object" ||
             typeof handoff.from !== "string" || handoff.from === "" ||
             typeof handoff.to !== "string" || handoff.to === "" ||
             typeof handoff.version !== "string" || handoff.version === "" ||
             typeof handoff.date !== "string" || handoff.date === "")) {
          throw new Error(`resolveSecurityVerdict: evidence[${i}].handoff must be null or a complete PublisherHandoff`);
        }
      } else if (record.reason !== "unreachable" && record.reason !== "unsupported-ecosystem") {
        throw new Error(`resolveSecurityVerdict: evidence[${i}] has invalid unverified reason for publisher-continuity`);
      }
    }
  }
}

function assertValidFindings(findings: ContentFinding[]): void {
  if (!Array.isArray(findings)) {
    throw new Error("resolveSecurityVerdict: findings must be an array");
  }
  for (const [i, finding] of findings.entries()) {
    if (!finding || typeof finding !== "object") {
      throw new Error(`resolveSecurityVerdict: findings[${i}] must be an object`);
    }
    if (!(FINDING_WEIGHTS as readonly string[]).includes(finding.weight)) {
      throw new Error(
        `resolveSecurityVerdict: findings[${i}].weight must be one of ${FINDING_WEIGHTS.join(", ")}, got ${JSON.stringify(finding.weight)}`
      );
    }
    if (typeof finding.rule !== "string" || finding.rule === "") {
      throw new Error(`resolveSecurityVerdict: findings[${i}].rule must be a non-empty string`);
    }
    if (typeof finding.detail !== "string" || finding.detail === "") {
      throw new Error(`resolveSecurityVerdict: findings[${i}].detail must be a non-empty string`);
    }
  }
}

function advisoryLabel(a: OsvAdvisory): string {
  const label = a.summary ? `${a.severity} ${a.id}: ${a.summary}` : `${a.severity} ${a.id}`;
  return `${label} (${osvAdvisoryUrl(a.id)})`;
}

/** Hand-built evidence may omit sourceUrl; only a non-empty string is linked.
 *  `label` says what the link is for: "source" on a finding, "check manually"
 *  on a check that did not complete. */
function sourceSuffix(record: SecurityEvidence, label: string): string {
  const url = (record as { sourceUrl?: unknown }).sourceUrl;
  return typeof url === "string" && url !== "" ? ` · ${label}: ${url}` : "";
}

export function resolveSecurityVerdict(
  evidence: SecurityEvidence[],
  findings: ContentFinding[]
): GateMapping {
  assertValidEvidence(evidence);
  assertValidFindings(findings);

  const osv = evidence.find(
    (record): record is Extract<SecurityEvidence, { source: "osv"; status: "ok" }> =>
      record.source === "osv" && record.status === "ok"
  );
  const continuity = evidence.find(
    (record): record is Extract<SecurityEvidence, { source: "publisher-continuity"; status: "ok" }> =>
      record.source === "publisher-continuity" && record.status === "ok"
  );

  const advisories = osv ? [...osv.advisories] : [];
  const byId = (a: OsvAdvisory, b: OsvAdvisory) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const blockers = advisories.filter((a) => (a.severity === "CRITICAL" || a.severity === "HIGH") && !a.hasFix).sort(byId);
  const fixable = advisories.filter((a) => (a.severity === "CRITICAL" || a.severity === "HIGH") && a.hasFix).sort(byId);
  const minor = advisories.filter((a) => a.severity === "MODERATE" || a.severity === "LOW").sort(byId);

  const discardFindings = findings.filter((f) => f.weight === "DISCARD");
  const warnFindings = findings.filter((f) => f.weight === "WARN");
  const flagFindings = findings.filter((f) => f.weight === "FLAG");

  const unverified = evidence.filter(
    (record): record is Extract<SecurityEvidence, { status: "unverified" }> =>
      record.status === "unverified"
  );
  const unreachable = unverified.filter((record) => record.reason === "unreachable");
  const unverifiedNotes = unverified.map((record) =>
    record.reason === "unsupported-ecosystem"
      ? `${record.source}: N/A (unsupported-ecosystem) · this registry publishes no per-release uploader, so it was not checked`
      : `${record.source}: N/A (unverified — ${record.reason})${sourceSuffix(record, "check manually")}`
  );

  const notes: string[] = [];
  for (const advisory of blockers) notes.push(`OSV blocks: ${advisoryLabel(advisory)}`);
  for (const finding of discardFindings) notes.push(`${finding.rule}: ${finding.detail}`);
  for (const advisory of fixable) {
    notes.push(`OSV ${advisoryLabel(advisory)} has a fixed version available — recommend the fixed version`);
  }
  if (minor.length > 0) {
    notes.push(`OSV MODERATE/LOW advisories: ${minor.map(advisoryLabel).join("; ")}`);
  }
  if (continuity?.handoff) {
    const h = continuity.handoff;
    notes.push(`Publisher handoff: ${h.from} -> ${h.to}, version ${h.version}, ${h.date}${sourceSuffix(continuity, "source")}`);
  }
  for (const finding of warnFindings) notes.push(`${finding.rule}: ${finding.detail}`);
  notes.push(...unverifiedNotes);
  for (const finding of flagFindings) notes.push(`${finding.rule}: ${finding.detail}`);

  const sqpFlags = [...new Set(flagFindings.map((f) => f.rule))];

  const blocked = blockers.length > 0 || discardFindings.length > 0;
  const warned =
    fixable.length > 0 || minor.length > 0 ||
    (continuity?.handoff != null) || warnFindings.length > 0 ||
    unreachable.length > 0;

  return {
    verdict: blocked ? "BLOCKED" : warned ? "WARN" : "PASS",
    notes,
    sqpFlags,
  };
}

/**
 * Phase 3.5 gate entry point — assemble the SecurityCheckResult for one
 * candidate from already-gathered evidence and already-produced content
 * findings. Thin on purpose: every rule lives in resolveSecurityVerdict();
 * this only pins which optional fields appear (empty notes/sqpFlags are
 * omitted, matching the contract's optional shape). Synchronous — nothing
 * here waits on a tool or network anymore; the judgment this used to
 * promise arrives as the `findings` argument, produced upstream.
 */
export function verifyCandidate(
  candidate: Candidate,
  evidence: SecurityEvidence[],
  findings: ContentFinding[]
): SecurityCheckResult {
  if (!candidate || typeof candidate !== "object") {
    throw new Error("verifyCandidate: candidate must be an object");
  }
  const mapping = resolveSecurityVerdict(evidence, findings);
  return {
    candidate,
    verdict: mapping.verdict,
    evidence,
    ...(mapping.sqpFlags.length > 0 ? { sqpFlags: mapping.sqpFlags } : {}),
    ...(mapping.notes.length > 0 ? { notes: mapping.notes } : {}),
  };
}
