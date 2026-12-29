import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lookUpRelease,
  ReleaseNotFoundError,
  resolveNpmDefaults,
  runCheck,
  splitPackageSpec,
} from "../dist/cli/check.js";
import { renderCheckJson, renderCheckSummary, renderCheckText } from "../dist/cli/render.js";

const TODAY = "2026-08-24";

function stubFetch(routes) {
  return async (url) => {
    const u = String(url);
    for (const [prefix, payload] of Object.entries(routes)) {
      if (u.startsWith(prefix)) {
        if (payload === null) return { ok: false, status: 404, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => payload };
      }
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

const clean = {
  "https://api.osv.dev": { vulns: [] },
  "https://registry.npmjs.org": { versions: {}, time: {} },
  "https://pypi.org": {},
  "https://api.github.com": {
    stargazers_count: 4_200,
    pushed_at: "2026-08-20T00:00:00Z",
    archived: false,
  },
  "https://api.npmjs.org": { downloads: 55_000 },
};

const target = {
  name: "left-pad",
  ecosystem: "npm",
  version: "1.3.0",
  repo: "stevemao/left-pad",
  npmPackage: "left-pad",
};

test("a clean package passes and reports both bands", async () => {
  const result = await runCheck(target, { fetchImpl: stubFetch(clean), today: TODAY });
  assert.equal(result.security.verdict, "PASS");
  assert.deepEqual(result.popularity.band.band, { low: 7, high: 9 });
  assert.deepEqual(result.maintenance.band.band, { low: 10, high: 10 });
});

test("what did not run is always reported, on every result", async () => {
  const result = await runCheck(target, { fetchImpl: stubFetch(clean), today: TODAY });
  assert.ok(
    result.notRun.some((n) => n.includes("content inspection did not run")),
    "the missing half of Phase 3.5 must be stated even on a PASS"
  );
  // And it must reach the reader before the verdict does.
  const text = renderCheckText(result);
  assert.ok(
    text.indexOf("Not checked:") < text.indexOf("Verdict"),
    "a reader who stops early must not see a verdict without its caveat"
  );
});

test("every check in the text output links to the page it was read from", async () => {
  const result = await runCheck(target, { fetchImpl: stubFetch(clean), today: TODAY });
  const text = renderCheckText(result);
  const sources = text.slice(text.indexOf("Sources:"));
  assert.ok(text.indexOf("Sources:") > text.indexOf("Verdict"));
  for (const url of [
    "https://osv.dev/list?ecosystem=npm&q=left-pad",
    "https://registry.npmjs.org/left-pad",
    "https://github.com/stevemao/left-pad",
    "https://www.npmjs.com/package/left-pad",
  ]) {
    assert.ok(sources.includes(url), `missing ${url}`);
  }
  // Five records: osv, publisher-continuity, stars, downloads, last-commit.
  assert.equal(sources.split("\n").length - 1, 5);
});

test("a check with nothing to link says so instead of dropping its line", async () => {
  const result = await runCheck(
    { name: "x", ecosystem: "PyPI", version: "1.0.0" },
    { fetchImpl: stubFetch(clean), today: TODAY }
  );
  const text = renderCheckText(result);
  assert.match(text, /publisher-continuity +unverified +none \(unsupported-ecosystem\)/);
  assert.match(text, /github-stars +unverified +none \(no-repo\)/);
});

test("a PyPI check bands downloads from pypistats and links them", async () => {
  const result = await runCheck(
    { name: "qdrant-client", ecosystem: "PyPI", version: "1.20.0", repo: "qdrant/qdrant-client", pypiPackage: "qdrant-client" },
    {
      fetchImpl: stubFetch({ ...clean, "https://pypistats.org": { data: { last_week: 3_626_345 } } }),
      today: TODAY,
    }
  );
  assert.deepEqual(result.popularity.evidence.map((r) => r.source), ["github-stars", "pypi-downloads"]);
  const text = renderCheckText(result);
  assert.match(text, /pypi-downloads: 3,626,345 last week \(pypistats\) -> 10/);
  assert.match(text, /pypi-downloads +ok +https:\/\/pypistats\.org\/packages\/qdrant-client/);
  assert.ok(!text.includes("npm-downloads"), "a PyPI project must not be reported as missing an npm package");
});

test("a missing repo is reported as not checked, not silently omitted", async () => {
  const result = await runCheck(
    { name: "x", ecosystem: "npm", version: "1.0.0", npmPackage: "x" },
    { fetchImpl: stubFetch(clean), today: TODAY }
  );
  assert.ok(result.notRun.some((n) => n.includes("No GitHub repository was resolved")));
});

test("an unfixed critical advisory blocks", async () => {
  const result = await runCheck(target, {
    fetchImpl: stubFetch({
      ...clean,
      "https://api.osv.dev": {
        vulns: [
          {
            id: "GHSA-bad",
            database_specific: { severity: "CRITICAL" },
            affected: [{ ranges: [{ events: [{ introduced: "0" }] }] }],
            summary: "remote code execution",
          },
        ],
      },
    }),
    today: TODAY,
  });
  assert.equal(result.security.verdict, "BLOCKED");
  assert.ok(renderCheckText(result).includes("remote code execution"));
});

test("a non-npm ecosystem never implies publisher continuity was checked", async () => {
  const result = await runCheck(
    { name: "flask", ecosystem: "PyPI", version: "2.0.0", repo: "pallets/flask" },
    { fetchImpl: stubFetch(clean), today: TODAY }
  );
  // An unsupported ecosystem is a fixed limit of the registry, not a failed
  // check, so a clean OSV result still passes, but the note must say so.
  assert.equal(result.security.verdict, "PASS");
  assert.ok(
    result.security.notes.some((n) => n.includes("unsupported-ecosystem") && n.includes("not checked")),
    "a PASS must still say publisher continuity was not checked"
  );
  assert.match(renderCheckText(result), /N\/A \(unsupported-ecosystem\)/);
});

test("a PyPI package whose registry is unreachable still floors at WARN", async () => {
  const result = await runCheck(
    { name: "flask", ecosystem: "PyPI", version: "2.0.0", repo: "pallets/flask" },
    { fetchImpl: stubFetch({ ...clean, "https://api.osv.dev": null }), today: TODAY }
  );
  assert.equal(result.security.verdict, "WARN");
});

test("181-365 days bands to 3-5, SKILL.md's formerly-unfilled range", async () => {
  const result = await runCheck(target, {
    fetchImpl: stubFetch({
      ...clean,
      "https://api.github.com": {
        stargazers_count: 500,
        pushed_at: "2026-01-01T00:00:00Z", // 235 days before TODAY
        archived: false,
      },
    }),
    today: TODAY,
  });
  assert.equal(result.maintenance.band.status, "banded");
  assert.deepEqual(result.maintenance.band.band, { low: 3, high: 5 });
  assert.match(renderCheckText(result), /Maintenance +3-5/);
});

test("json output round-trips the whole result", async () => {
  const result = await runCheck(target, { fetchImpl: stubFetch(clean), today: TODAY });
  assert.deepEqual(JSON.parse(renderCheckJson(result)), JSON.parse(JSON.stringify(result)));
});

test("resolveNpmDefaults reports what it found and nothing more", async () => {
  const found = await resolveNpmDefaults(
    "express",
    stubFetch({
      "https://registry.npmjs.org": {
        "dist-tags": { latest: "5.2.1" },
        repository: { type: "git", url: "git+https://github.com/expressjs/express.git" },
      },
    })
  );
  assert.deepEqual(found, { version: "5.2.1", repo: "expressjs/express" });

  // No packument, no invention.
  assert.deepEqual(await resolveNpmDefaults("nope", stubFetch({})), {});
  // A non-GitHub repository field yields no repo rather than a bad one.
  assert.deepEqual(
    await resolveNpmDefaults(
      "x",
      stubFetch({ "https://registry.npmjs.org": { repository: "https://gitlab.com/a/b" } })
    ),
    {}
  );
});

test("a package or version the registry doesn't have is an error, never a verdict", async () => {
  // OSV answers "no advisories" for names it has never heard of.
  for (const [ecosystem, registry] of [
    ["npm", "https://registry.npmjs.org"],
    ["PyPI", "https://pypi.org"],
    ["crates.io", "https://crates.io"],
    ["Go", "https://proxy.golang.org"],
  ]) {
    await assert.rejects(
      runCheck(
        { name: "made-up", ecosystem, version: "1.0.0" },
        { fetchImpl: stubFetch({ ...clean, [registry]: null }), today: TODAY }
      ),
      (error) => error instanceof ReleaseNotFoundError && /made-up@1\.0\.0 was not found/.test(error.message),
      ecosystem
    );
  }
});

test("a registry outage is not a missing package, and can't PASS", async () => {
  const down = async (url, init) =>
    String(url).startsWith("https://pypi.org")
      ? { ok: false, status: 503, json: async () => ({}) }
      : stubFetch(clean)(url, init);
  const result = await runCheck(
    { name: "flask", ecosystem: "PyPI", version: "2.0.0" },
    { fetchImpl: down, today: TODAY }
  );
  assert.equal(result.security.verdict, "WARN");
  assert.ok(result.security.notes.some((n) => n.includes("Could not confirm that flask@2.0.0 exists")));
});

test("an npm tag is resolved before OSV is asked about it", async () => {
  let queried;
  const fetchImpl = async (url, init) => {
    if (String(url).startsWith("https://api.osv.dev")) queried = JSON.parse(init.body).version;
    if (String(url) === "https://registry.npmjs.org/left-pad/latest") {
      return { ok: true, status: 200, json: async () => ({ version: "1.3.0" }) };
    }
    return stubFetch(clean)(url, init);
  };
  const result = await runCheck({ ...target, version: "latest" }, { fetchImpl, today: TODAY });
  assert.equal(queried, "1.3.0");
  assert.equal(result.target.version, "1.3.0");
  assert.ok(result.notRun.some((n) => n.includes('"latest" was resolved to 1.3.0')));
});

test("Go lookups escape capitals and add the v prefix", async () => {
  let asked;
  const fetchImpl = async (url) => {
    asked = String(url);
    return { ok: true, status: 200, json: async () => ({}) };
  };
  await lookUpRelease("github.com/BurntSushi/toml", "Go", "1.3.0", fetchImpl);
  assert.equal(asked, "https://proxy.golang.org/github.com/!burnt!sushi/toml/@v/v1.3.0.info");
});

test("package specs split on the version, not the scope", () => {
  assert.deepEqual(splitPackageSpec("lodash"), { name: "lodash" });
  assert.deepEqual(splitPackageSpec("lodash@4.17.15"), { name: "lodash", version: "4.17.15" });
  assert.deepEqual(splitPackageSpec("@types/node"), { name: "@types/node" });
  assert.deepEqual(splitPackageSpec("@types/node@22.0.0"), { name: "@types/node", version: "22.0.0" });
});

// ---------------------------------------------------------------------------
// The short output: answer, fix, and what was not checked.
// ---------------------------------------------------------------------------

function advisory(id, severity, fixed) {
  return {
    id,
    ...(severity ? { database_specific: { severity } } : {}),
    affected: [{ ranges: [{ events: [{ introduced: "0" }, ...(fixed ? [{ fixed }] : [])] }] }],
    summary: `summary of ${id}`,
  };
}

/** OSV answers per version; npm's newest release is `latest`. */
function registry({ vulns = {}, latest = "2.0.0", packument = { versions: {}, time: {} } }) {
  return async (url, init) => {
    const u = String(url);
    const json = (payload) => ({ ok: true, status: 200, json: async () => payload });
    if (u.startsWith("https://api.osv.dev")) {
      return json({ vulns: vulns[JSON.parse(init.body).version] ?? [] });
    }
    if (u === "https://registry.npmjs.org/left-pad/latest") return json({ version: latest });
    if (u === "https://registry.npmjs.org/left-pad") return json(packument);
    return stubFetch(clean)(url, init);
  };
}

const summarize = async (options, overrides = {}) =>
  renderCheckSummary(
    await runCheck({ ...target, ...overrides }, { fetchImpl: registry(options), today: TODAY })
  );

test("a clean package leads with the answer and never says safe", async () => {
  const text = await summarize({});
  assert.equal(text.split("\n")[0], "left-pad 1.3.0   NO KNOWN PROBLEMS");
  assert.match(text, /Install: +npm install left-pad@1\.3\.0/);
  assert.match(text, /55,000 downloads a week · 4,200 stars · last code push 2026-08-20/);
  assert.match(text, /Not checked: +the package's code/);
  assert.doesNotMatch(text, /\bsafe\b|Phase|SQP|packument|band/i);
});

test("a fixable problem names a replacement that was itself checked", async () => {
  const text = await summarize({
    vulns: { "1.3.0": [advisory("GHSA-a", "HIGH", "1.3.1"), advisory("GHSA-b", "LOW", "1.3.1")] },
    latest: "1.4.0",
  });
  assert.match(text, /^left-pad 1\.3\.0   DON'T USE THIS VERSION\n2 known security issues: 1 high, 1 low\./);
  assert.match(text, /Use instead: +npm install left-pad@1\.4\.0\n +No known issues\./);
  assert.doesNotMatch(text, /big jump/);
});

test("a major version jump is flagged", async () => {
  const text = await summarize({ vulns: { "1.3.0": [advisory("GHSA-a", "HIGH", "2.0.0")] } });
  assert.match(text, /left-pad@2\.0\.0\n.*big jump/);
});

test("a newest version with its own issues is never recommended", async () => {
  const text = await summarize({
    vulns: {
      "1.3.0": [advisory("GHSA-a", "HIGH", "2.0.0")],
      "2.0.0": [advisory("GHSA-c", "MODERATE")],
    },
  });
  assert.doesNotMatch(text, /Use instead/);
  assert.match(text, /newest version, 2\.0\.0, also has 1 known security issue\./);
});

test("an unfixed critical in the newest version says don't install", async () => {
  const text = await summarize({
    vulns: { "1.3.0": [advisory("GHSA-a", "CRITICAL")] },
    latest: "1.3.0",
  });
  assert.match(text, /^left-pad 1\.3\.0   DON'T INSTALL\n/);
  assert.match(text, /already the newest version/);
});

test("an advisory with no severity can't PASS", async () => {
  const options = { vulns: { "1.3.0": [advisory("GO-1")] } };
  const result = await runCheck(target, { fetchImpl: registry(options), today: TODAY });
  assert.equal(result.security.verdict, "WARN");
  assert.ok(result.security.notes.some((n) => n.includes("GO-1")));
  assert.match(renderCheckSummary(result), /HAS KNOWN ISSUES\n1 known security issue: 1 unrated\./);
});

test("reported malware is blocked, with no upgrade suggested", async () => {
  const options = { vulns: { "1.3.0": [advisory("MAL-2026-1")] } };
  const result = await runCheck(target, { fetchImpl: registry(options), today: TODAY });
  assert.equal(result.security.verdict, "BLOCKED");
  const text = renderCheckSummary(result);
  assert.match(text, /DON'T INSTALL\nReported as malware\./);
  assert.doesNotMatch(text, /Use instead/);
});

test("a recent publisher change is explained in words", async () => {
  const text = await summarize({
    packument: {
      versions: { "1.0.0": { _npmUser: { name: "alice" } }, "1.3.0": { _npmUser: { name: "bob" } } },
      time: { "1.0.0": "2025-01-01T00:00:00Z", "1.3.0": "2026-07-01T00:00:00Z" },
    },
  });
  assert.match(text, /CHECK BEFORE INSTALLING\nNew publisher: alice handed over to bob on 2026-07-01/);
});

test("checks that got no answer are listed as not checked", async () => {
  const result = await runCheck(target, {
    fetchImpl: stubFetch({ ...clean, "https://api.osv.dev": null, "https://api.github.com": null }),
    today: TODAY,
  });
  const text = renderCheckSummary(result);
  assert.match(text, /COULDN'T FULLY CHECK/);
  assert.match(text, /Not checked: .*security advisories \(OSV didn't answer\).*GitHub activity \(no answer\)/);
});

test("each ecosystem gets its own install command", async () => {
  for (const [ecosystem, version, command] of [
    ["PyPI", "1.0.0", "pip install x==1.0.0"],
    ["crates.io", "1.0.0", "cargo add x@1.0.0"],
    ["Go", "1.0.0", "go get x@v1.0.0"],
  ]) {
    const result = await runCheck(
      { name: "x", ecosystem, version },
      {
        fetchImpl: stubFetch({ ...clean, "https://crates.io": { versions: [] }, "https://proxy.golang.org": {} }),
        today: TODAY,
      }
    );
    assert.ok(renderCheckSummary(result).includes(command), command);
  }
});
