import { describe, expect, it } from "vitest";
import {
  DEFAULT_EVIDENCE_POLICY,
  fileIsUnchecked,
  applyReviewRoundCap,
  findingMatchesPrior,
  outgoingGate,
  reviewGate,
  shellPublishHint,
  type EvidencePolicy,
  type OutgoingFile,
  type ReviewVerdict,
} from "./gates.js";
import { createEvidenceLedger, type CheckRecord } from "./ledger.js";

let tick = 0;
const rec = (over: Partial<CheckRecord> = {}): CheckRecord => ({
  kind: "typecheck",
  name: "tsc",
  outcome: "pass",
  exitCode: 0,
  findings: [],
  at: ++tick,
  ...over,
});

const POLICY: EvidencePolicy = {
  required: { ".ts": ["diagnostics", "typecheck", "test"], ".md": ["guard"] },
  newSourceNeedsTest: true,
  checkTimeoutMs: 120_000,
};

const file = (absPath: string, over: Partial<OutgoingFile> = {}): OutgoingFile => ({
  absPath,
  hash: "h1",
  isNew: false,
  deleted: false,
  ...over,
});

/** A .ts file with every required check recorded as passing. */
function passingLedger(absPath: string, hash = "h1") {
  const l = createEvidenceLedger();
  for (const kind of ["diagnostics", "typecheck", "test"] as const) {
    l.record(absPath, hash, rec({ kind, name: kind, exitCode: kind === "diagnostics" ? null : 0 }));
  }
  return l;
}

describe("fileIsUnchecked", () => {
  it("is true for files no policy check could ever fail — docs, copy, images, deleted paths", () => {
    expect(fileIsUnchecked({ absPath: "docs/notes.md", isNew: false }, DEFAULT_EVIDENCE_POLICY)).toBe(true);
    expect(fileIsUnchecked({ absPath: "clients/vscode/changelog.md", isNew: true }, DEFAULT_EVIDENCE_POLICY)).toBe(true);
    expect(fileIsUnchecked({ absPath: "media/icon.png", isNew: true }, DEFAULT_EVIDENCE_POLICY)).toBe(true);
    expect(fileIsUnchecked({ absPath: "src/gone.ts", isNew: false, deleted: true }, DEFAULT_EVIDENCE_POLICY)).toBe(true);
    // No extension at all (LICENSE, Makefile) is unchecked too.
    expect(fileIsUnchecked({ absPath: "LICENSE", isNew: false }, DEFAULT_EVIDENCE_POLICY)).toBe(true);
  });

  it("is false for files a check or the new-source test rule can fail", () => {
    expect(fileIsUnchecked({ absPath: "src/a.ts", isNew: false }, DEFAULT_EVIDENCE_POLICY)).toBe(false);
    // A NEW source file needs a test even though its extension maps to no required check.
    expect(fileIsUnchecked({ absPath: "src/a.ts", isNew: true }, { ...DEFAULT_EVIDENCE_POLICY, required: {} })).toBe(false);
    // …but an exempt one (a barrel) stays unchecked.
    expect(fileIsUnchecked({ absPath: "src/index.ts", isNew: true }, { ...DEFAULT_EVIDENCE_POLICY, required: {} })).toBe(true);
  });
});

describe("outgoingGate", () => {
  it("passes when every required check has a passing record for the file's hash", () => {
    const v = outgoingGate([file("packages/a/src/x.ts")], passingLedger("packages/a/src/x.ts"), POLICY);
    expect(v).toEqual({ ok: true, unavailable: [] });
  });

  it("refuses on a failing check and names the file, check and first findings", () => {
    const l = passingLedger("packages/a/src/inbound.ts");
    l.record(
      "packages/a/src/inbound.ts",
      "h1",
      rec({
        kind: "typecheck",
        name: "pnpm --filter a typecheck",
        outcome: "fail",
        exitCode: 2,
        findings: ["inbound.ts:52:9 error TS2345 (ts)", "inbound.ts:61:3 error TS7006 (ts)"],
      }),
    );
    const v = outgoingGate([file("packages/a/src/inbound.ts")], l, POLICY);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.reason).toContain("packages/a/src/inbound.ts");
      expect(v.reason).toContain("typecheck");
      expect(v.reason).toContain("inbound.ts:52:9 error TS2345");
      expect(v.reason).toContain("exit 2");
      expect(v.reason).toContain("push again");
    }
  });

  it("regression: a failing check's carried output tail is QUOTED in the refusal — never a bare exit code", () => {
    // chat: an agent spent ~40 turns guessing why a check "failed" because the record
    // held only an exit code. The tail the host captured rides the refusal.
    const l = passingLedger("packages/a/src/x.ts");
    l.record(
      "packages/a/src/x.ts",
      "h1",
      rec({
        kind: "test",
        name: "vitest run src/a.test.ts",
        outcome: "fail",
        exitCode: 1,
        findings: [],
        outputTail: "No test files found\n unmatched filter: C:\\repo\\pkg\\src\\a.test.ts",
      }),
    );
    const v = outgoingGate([file("packages/a/src/x.ts")], l, POLICY);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("No test files found");
  });

  it("passes-but-reports when a check is unavailable (OD-3), never reported as verified", () => {
    const l = passingLedger("packages/a/src/x.ts");
    l.record("packages/a/src/x.ts", "h1", rec({ kind: "test", name: "vitest", outcome: "unavailable", exitCode: null }));
    const v = outgoingGate([file("packages/a/src/x.ts")], l, POLICY);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.unavailable.join(" ")).toContain("vitest");
      expect(v.unavailable.join(" ")).toContain("packages/a/src/x.ts");
    }
  });

  it("passes-but-reports when the verifier left no record at all for the file (OD-3)", () => {
    const l = createEvidenceLedger();
    l.record("packages/a/src/x.ts", "h1", rec({ kind: "typecheck" }));
    const v = outgoingGate([file("packages/a/src/x.ts")], l, POLICY);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.unavailable).toHaveLength(2); // diagnostics + test unrecorded
  });

  it("refuses on an error-severity diagnostics finding even when the record outcome is pass", () => {
    const l = passingLedger("packages/a/src/x.ts");
    l.record(
      "packages/a/src/x.ts",
      "h1",
      rec({ kind: "diagnostics", name: "lsp", outcome: "pass", exitCode: null, findings: ["x.ts:7:5 error TS2304 (ts)"] }),
    );
    const v = outgoingGate([file("packages/a/src/x.ts")], l, POLICY);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("x.ts:7:5 error TS2304");
  });

  it("a diagnostics warning is not an error and does not fail the gate", () => {
    const l = passingLedger("packages/a/src/x.ts");
    l.record(
      "packages/a/src/x.ts",
      "h1",
      rec({ kind: "diagnostics", name: "lsp", exitCode: null, findings: ["x.ts:7:5 warning TS6133 (ts)"] }),
    );
    expect(outgoingGate([file("packages/a/src/x.ts")], l, POLICY)).toEqual({ ok: true, unavailable: [] });
  });

  it("skips deleted paths — the owning package's typecheck covers what imported them", () => {
    const v = outgoingGate([file("packages/a/src/gone.ts", { deleted: true })], createEvidenceLedger(), POLICY);
    expect(v).toEqual({ ok: true, unavailable: [] });
  });

  it("refuses when the file's bytes changed after the evidence was recorded (hash mismatch)", () => {
    const l = passingLedger("packages/a/src/x.ts", "h1");
    // run_command / the human / a sub-agent rewrote the file before push: h2.
    const v = outgoingGate([file("packages/a/src/x.ts", { hash: "h2" })], l, POLICY);
    expect(v.ok).toBe(true); // no evidence for h2 → every check reports unavailable, never pass
    if (v.ok) expect(v.unavailable.length).toBe(3);
  });

  it("regression: a file changed by run_command is still checked at push", () => {
    // The model edited via a shell script instead of edit_file; the ledger holds no
    // evidence for the current bytes, so the push cannot present them as verified.
    const v = outgoingGate([file("packages/a/src/x.ts", { hash: "h-shell" })], createEvidenceLedger(), POLICY);
    expect(v.ok).toBe(true);
    if (v.ok) {
      const text = v.unavailable.join(" ");
      expect(text).toContain("no record");
      expect(text).not.toMatch(/verified/i);
    }
  });

  it("regression: tsc piped through grep is not evidence", () => {
    // A model's transcript line `npx tsc | grep error | head -20; echo DONE` never
    // reaches this module: no host code parses model output into CheckRecords, and
    // the pipe also hides tsc's real exit code behind head's. Even a forged record is
    // useless — the gate looks evidence up by the hash of the file's real bytes, and
    // the model does not control that hash. Here the ledger is EMPTY and the verdict
    // must not be a clean "verified" pass.
    const transcriptClaim = "npx tsc --noEmit | grep error | head -20; echo DONE";
    expect(transcriptClaim).toMatch(/\|\s*(grep|head)\b/);
    const v = outgoingGate([file("packages/a/src/x.ts")], createEvidenceLedger(), POLICY);
    expect(v.ok).toBe(true); // OD-3: pass-but-report, never a silent verified pass
    if (v.ok) expect(v.unavailable.length).toBeGreaterThan(0);
  });

  it("regression: new source without a test is refused (chat #214)", () => {
    const files = [file("packages/agent-runtime/extensions/a2a/src/inbound.ts", { isNew: true })];
    const v = outgoingGate(files, passingLedger("packages/agent-runtime/extensions/a2a/src/inbound.ts"), POLICY);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.reason).toContain("agent-runtime/extensions/a2a/src/inbound.ts");
      expect(v.reason).toContain("no test in this push");
      expect(v.reason).toContain("inbound.test.ts");
    }
  });

  it("a new x.test.ts in the same push satisfies the new-source test requirement", () => {
    const dir = "packages/agent-runtime/extensions/a2a/src/";
    const files = [file(dir + "inbound.ts", { isNew: true }), file(dir + "inbound.test.ts", { isNew: true })];
    const l = passingLedger(dir + "inbound.ts");
    for (const kind of ["diagnostics", "typecheck", "test"] as const) l.record(dir + "inbound.test.ts", "h1", rec({ kind, name: kind, exitCode: null }));
    expect(outgoingGate(files, l, POLICY)).toEqual({ ok: true, unavailable: [] });
  });

  it("regression: .spec and .test.js files are tests (one isTestPath rule, shared with no_progress)", () => {
    const dir = "packages/a/src/";
    for (const testName of ["foo.spec.ts", "foo.test.js"]) {
      const files = [file(dir + "foo.ts", { isNew: true }), file(dir + testName, { isNew: true })];
      const l = passingLedger(dir + "foo.ts");
      for (const kind of ["diagnostics", "typecheck", "test"] as const) l.record(dir + testName, "h1", rec({ kind, name: kind, exitCode: null }));
      // The test covers the new source, and is not itself refused as an untested new source.
      expect(outgoingGate(files, l, POLICY).ok).toBe(true);
    }
  });

  it("an unrelated test file does not satisfy the requirement — the name must start with the stem", () => {
    const dir = "packages/agent-runtime/extensions/a2a/src/";
    const files = [file(dir + "inbound.ts", { isNew: true }), file(dir + "other.test.ts", { isNew: true })];
    const v = outgoingGate(files, passingLedger(dir + "inbound.ts"), POLICY);
    expect(v.ok).toBe(false);
  });

  it("regression: a push like ea57946ea (directory-tested detectors, label catalogs, a barrel) is not refused", () => {
    const src = "packages/brain-embedded/src/runFindings/";
    const kgv = "packages/knowledge-graph-view/src/";
    const paths = [
      src + "detectors/bracketBreak.ts",
      src + "detectors/editChurn.ts",
      src + "detectors.write.test.ts",
      src + "index.ts",
      src + "types.ts",
      src + "fixtures/traceBuilder.ts",
      src + "registry.ts",
      src + "registry.test.ts",
      kgv + "labels/surface.agentRuns.ts",
      kgv + "labels/surface.style.ts",
      kgv + "surface/FourPlusOneCamera.tsx",
      kgv + "surface/KeyFeaturesCamera.tsx",
      kgv + "surface/architectureCameras.test.tsx",
      kgv + "surface/drawers/agentRuns/RunFiles.tsx",
      kgv + "surface/drawers/agentRuns/AgentRunsPanel.test.tsx",
      "clients/vscode/src/verify/fullTier.ts",
      "clients/vscode/src/verify/shipPorts.test.ts",
      "clients/vscode/esbuild.config.mjs",
      "packages/x/src/global.d.ts",
    ];
    const files = paths.map((p) => file(p, { isNew: true }));
    const l = createEvidenceLedger();
    for (const p of paths) {
      for (const kind of ["diagnostics", "typecheck", "test"] as const) l.record(p, "h1", rec({ kind, name: kind, exitCode: null }));
    }
    expect(outgoingGate(files, l, DEFAULT_EVIDENCE_POLICY)).toEqual({ ok: true, unavailable: [] });
  });

  it("the default policy accepts a test in the push that imports the new file", () => {
    const files = [
      file("pkg/src/deep/widget.ts", { isNew: true }),
      file("pkg/test/widgetBehaviour.test.ts", { isNew: true, imports: ["pkg/src/deep/widget.js"] }),
    ];
    const l = createEvidenceLedger();
    for (const f of files) for (const kind of ["diagnostics", "typecheck", "test"] as const) l.record(f.absPath, "h1", rec({ kind, name: kind, exitCode: null }));
    expect(outgoingGate(files, l, DEFAULT_EVIDENCE_POLICY).ok).toBe(true);
    // Without the import, the same push is refused.
    expect(outgoingGate([files[0]!, file("pkg/test/widgetBehaviour.test.ts", { isNew: true })], l, DEFAULT_EVIDENCE_POLICY).ok).toBe(false);
  });

  it("a file the host could not check at HEAD is reported unavailable, never passed on working-tree evidence", () => {
    const v = outgoingGate([file("packages/a/src/x.ts", { unavailable: "modified in the working tree" })], passingLedger("packages/a/src/x.ts"), POLICY);
    expect(v).toEqual({ ok: true, unavailable: ["packages/a/src/x.ts: modified in the working tree"] });
  });

  it("extensions with no required policy pass without any records", () => {
    expect(outgoingGate([file("assets/logo.png")], createEvidenceLedger(), POLICY)).toEqual({ ok: true, unavailable: [] });
  });

  it("DEFAULT_EVIDENCE_POLICY requires diagnostics+typecheck+test for .ts/.tsx and wants new-source tests", () => {
    expect(DEFAULT_EVIDENCE_POLICY.required[".ts"]).toEqual(["diagnostics", "typecheck", "test"]);
    expect(DEFAULT_EVIDENCE_POLICY.required[".tsx"]).toEqual(["diagnostics", "typecheck", "test"]);
    expect(DEFAULT_EVIDENCE_POLICY.newSourceNeedsTest).toBe(true);
    expect(DEFAULT_EVIDENCE_POLICY.checkTimeoutMs).toBeGreaterThan(0);
  });
});

describe("reviewGate (OD-1)", () => {
  const review = (over: Partial<ReviewVerdict> = {}): ReviewVerdict => ({
    reviewerModel: "opus-reviewer",
    verdict: "approved",
    diffHash: "d1",
    findings: [],
    ...over,
  });
  const ok = { ok: true, unavailable: [] };

  it("regression: reviewer on an author model is refused", () => {
    const v = reviewGate(review({ reviewerModel: "sonnet-author" }), ["sonnet-author", "gpt-4"], "d1");
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("sonnet-author");
  });

  it("refuses when there is no review", () => {
    const v = reviewGate(undefined, ["sonnet-author"], "d1");
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("no independent review");
  });

  it("refuses when the diff changed after the review", () => {
    const v = reviewGate(review(), [], "d2");
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("diff changed");
  });

  it("returns the reviewer's findings as the reason on changes_requested", () => {
    const v = reviewGate(review({ verdict: "changes_requested", findings: ["inbound.ts:52 missing params"] }), [], "d1");
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("inbound.ts:52 missing params");
  });

  it("passes on an approved, current, different-model review", () => {
    expect(reviewGate(review(), ["sonnet-author"], "d1")).toEqual(ok);
  });

  it("advisory-only is a pass — an advisory never blocks", () => {
    const v = reviewGate(
      review({ verdict: "approved", findings: [], advisories: ["style: rename the helper", "-o=<path> may not be accepted"] }),
      [],
      "d1",
    );
    expect(v).toEqual(ok);
  });

  it("lists every blocking finding, numbered, with no 5-cap", () => {
    const findings = ["a.ts:1 one", "b.ts:2 two", "c.ts:3 three", "d.ts:4 four", "e.ts:5 five", "f.ts:6 six", "g.ts:7 seven"];
    const v = reviewGate(review({ verdict: "changes_requested", findings }), [], "d1");
    expect(v.ok).toBe(false);
    if (!v.ok) {
      for (const [i, f] of findings.entries()) expect(v.reason).toContain(`${i + 1}. ${f}`);
      expect(v.reason).toContain("g.ts:7 seven");
    }
  });

  it("a changes_requested verdict with no blocking findings passes", () => {
    expect(reviewGate(review({ verdict: "changes_requested", findings: [], advisories: ["nit"] }), [], "d1")).toEqual(ok);
  });

  it("applyReviewRoundCap: from round 3 a new finding becomes an advisory and an unresolved prior still blocks", () => {
    const prior = ["src/a.ts:12 writeFileSync runs before the signal handlers"];
    const fresh = review({
      verdict: "changes_requested",
      findings: ["src/b.ts:4 the version regex fails on CRLF", ...prior],
      advisories: ["docs gap"],
    });
    const capped = applyReviewRoundCap(fresh, prior, 3);
    expect(capped.verdict).toBe("changes_requested");
    expect(capped.findings).toEqual(prior);
    expect(capped.advisories).toEqual(["docs gap", "src/b.ts:4 the version regex fails on CRLF"]);
    // Round 2 still lets a new finding block.
    expect(applyReviewRoundCap(fresh, prior, 2).findings).toEqual(fresh.findings);
    // Nothing unresolved → approved.
    const resolved = applyReviewRoundCap(
      review({ verdict: "changes_requested", findings: ["src/c.ts:9 a brand new nit"] }),
      prior,
      3,
    );
    expect(resolved.verdict).toBe("approved");
    expect(resolved.findings).toEqual([]);
    expect(resolved.advisories).toEqual(["src/c.ts:9 a brand new nit"]);
  });

  it("a structured unresolvedPrior answer is authoritative: only named priors block, even reworded", () => {
    const prior = [
      "src/a.ts:12 writeFileSync runs before the signal handlers",
      "src/b.ts:40 the cache key ignores the tenant id",
    ];
    // The reviewer re-words finding 2 but says only #1 is still unresolved, and raises a new one.
    const fresh = review({
      verdict: "changes_requested",
      findings: ["src/a.ts:12 writeFileSync runs before the signal handlers", "src/b.ts:40 cache key still drops the tenant"],
      unresolvedPrior: [1],
    });
    const capped = applyReviewRoundCap(fresh, prior, 3);
    expect(capped.verdict).toBe("changes_requested");
    // Only the NAMED prior stays blocking — the reworded #2 is advisory, and no new finding blocks.
    expect(capped.findings).toEqual([prior[0]]);
    expect(capped.advisories).toEqual(["src/b.ts:40 cache key still drops the tenant"]);
    // An empty unresolvedPrior list (nothing still unresolved) approves, whatever else was listed.
    const none = applyReviewRoundCap(
      review({ verdict: "changes_requested", findings: ["src/d.ts:7 looks broken still"], unresolvedPrior: [] }),
      prior,
      3,
    );
    expect(none.verdict).toBe("approved");
    expect(none.findings).toEqual([]);
  });

  it("unresolvedPrior indices are 1-based: out-of-range and duplicate entries are dropped", () => {
    const prior = ["src/a.ts:12 one", "src/b.ts:40 two"];
    const fresh = review({
      verdict: "changes_requested",
      findings: ["src/a.ts:12 one", "src/b.ts:40 two"],
      unresolvedPrior: [0, 1, 1, 3, 2.5],
    });
    const capped = applyReviewRoundCap(fresh, prior, 3);
    expect(capped.findings).toEqual(["src/a.ts:12 one"]);
  });
});

describe("findingMatchesPrior", () => {
  it("matches the same normalised wording", () => {
    expect(findingMatchesPrior("src/a.ts:12  writeFileSync  runs before the handlers", ["src/a.ts:12 writeFileSync runs before the handlers"])).toBe(true);
  });

  it("matches on the shared file:line even when the wording differs", () => {
    expect(findingMatchesPrior("src/a.ts:12 the version regex fails on CRLF", ["src/a.ts:12 writeFileSync runs before the signal handlers"])).toBe(true);
  });

  it("matches containment when the shorter wording is long enough to be the same defect", () => {
    const prior = ["src/b.ts:4 the version regex fails on CRLF line endings in package.json"];
    expect(findingMatchesPrior("src/b.ts:4 the version regex fails on CRLF line endings in package.json and lockfile", prior)).toBe(true);
  });

  it("does NOT collapse different findings on one short shared word", () => {
    const prior = ["src/c.ts:9 error path returns undefined"];
    expect(findingMatchesPrior("src/d.ts:20 error message is unhelpful", prior)).toBe(false);
    expect(findingMatchesPrior("error", prior)).toBe(false);
  });

  it("normalises backslashes in the location", () => {
    expect(findingMatchesPrior("src\\a.ts:12 the version regex fails", ["src/a.ts:12 writeFileSync runs before the signal handlers"])).toBe(true);
  });

  it("an empty finding matches nothing", () => {
    expect(findingMatchesPrior("   ", ["src/a.ts:12 x"])).toBe(false);
  });
});

describe("shellPublishHint", () => {
  it("advises on a shell git commit or push (never a refusal — the outgoing gate reads the real commits)", () => {
    const hint = shellPublishHint("git -C Builderforce.ai commit -am wip && git push");
    expect(hint).toBeTruthy();
    expect(hint).toContain("git_push");
    expect(shellPublishHint("git -C Builderforce.ai status")).toBeNull();
    expect(shellPublishHint("pnpm test")).toBeNull();
  });
});
