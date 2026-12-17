import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Baseline } from "./baseline.js";
import { benchPrompt, benchRun, spans } from "./benchRun.test-util.js";
import { writeRecord } from "./benchSuiteRunner.js";
import { analyze, cellFingerprints, readRecords } from "./analyze.js";
import type { ConsistencyRules } from "./consistency.js";
import { findingId } from "./knownFindings.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const rules: ConsistencyRules = { surfaces: {}, surfaceOwners: {}, comparedHelpers: [], owners: { opening: "runAgent.ts" } };
const baseline: Baseline = { schemaVersion: 1, headroom: 0.25, defaults: { route: { p50Ms: 5 } }, prompts: {} };
const path = (opening: boolean) => spans(opening
  ? [["start", undefined, 1], ["opening", undefined, 1], ["kernel", "model_request", 1]]
  : [["start", undefined, 1], ["kernel", "model_request", 1]]);

describe("readRecords", () => {
  it("reads every record back in surface, prompt and run order", () => {
    const out = mkdtempSync(join(tmpdir(), "bench-analyze-"));
    dirs.push(out);
    for (const n of [10, 2]) writeRecord(out, "vscode", "read-only", n, { run: benchRun({ surface: "vscode", endToEndMs: n }), drift: [] });
    writeRecord(out, "cloud", "read-only", 0, { run: benchRun(), drift: [] });
    expect(readRecords(out).map((r) => `${r.run.surface}:${r.run.endToEndMs}`)).toEqual(["cloud:40", "vscode:2", "vscode:10"]);
  });

  it("reads nothing from a dir no surface wrote", () => {
    expect(readRecords(join(tmpdir(), "bench-analyze-missing"))).toEqual([]);
  });
});

describe("cellFingerprints", () => {
  it("regression: one failed repeat makes the whole cell unaccepted", () => {
    const records = [{ run: benchRun(), drift: [] }, { run: benchRun({ error: "boom" }), drift: [] }];
    expect(cellFingerprints(records, [benchPrompt()])[0]?.accepted).toBe(false);
  });
});

describe("analyze", () => {
  it("passes when every surface takes the same path inside budget", () => {
    const records = ["vscode", "cloud"].map((surface) => ({ run: benchRun({ surface, workflow: path(true) }), drift: [] }));
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt({ accept: {} , expect: {} })], rules, baseline });
    expect(verdict.findings).toEqual([]);
    expect(verdict.failed).toBe(false);
    expect(verdict.markdown).toContain("No findings");
  });

  it("fails on a surface that skipped a step, naming it", () => {
    const records = [
      { run: benchRun({ surface: "vscode", workflow: path(true) }), drift: [] },
      { run: benchRun({ surface: "rovr", workflow: path(true) }), drift: [] },
      { run: benchRun({ surface: "cloud", workflow: path(false) }), drift: [] },
    ];
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt({ accept: {}, expect: {} })], rules, baseline });
    expect(verdict.findings.map((f) => `${f.surface}:${f.divergesAt}`)).toEqual(["cloud:runAgent.ts"]);
    expect(verdict.failed).toBe(true);
  });

  it("does not hold a non-parity surface to the consistency check", () => {
    const records = [
      { run: benchRun({ surface: "vscode", workflow: path(true) }), drift: [] },
      { run: benchRun({ surface: "browser-worker", workflow: path(false) }), drift: [] },
    ];
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt({ accept: {}, expect: {} })], rules, baseline, nonParity: new Set(["browser-worker"]) });
    expect(verdict.findings).toEqual([]);
  });

  it("never fails live mode", () => {
    const records = [{ run: benchRun({ error: "x" }), drift: [] }];
    expect(analyze({ mode: "live", records, prompts: [benchPrompt()], rules, baseline }).failed).toBe(false);
  });

  it("regression: a repeat that takes another path than repeat 0 is a finding (D5), even on one surface", () => {
    const records = [true, true, false].map((opening) => ({ run: benchRun({ surface: "cloud", workflow: path(opening) }), drift: [] }));
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt({ accept: {}, expect: {} })], rules, baseline });
    expect(verdict.findings).toEqual([{ surface: "cloud", prompt: "read-only", field: "repeatPath", expected: "opening", actual: "kernel:model_request", divergesAt: "runAgent.ts", detail: "repeat 2" }]);
    expect(verdict.failed).toBe(true);
  });

  it("regression: a selected surface with no record for a prompt it runs is a missing-cell finding", () => {
    const records = [{ run: benchRun({ surface: "vscode", workflow: path(true) }), drift: [] }];
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt({ accept: {}, expect: {} })], rules, baseline, surfaces: ["vscode", "cloud"] });
    expect(verdict.findings.map((f) => `${f.surface}:${f.field}`)).toEqual(["cloud:missing"]);
  });

  it("regression: surface tool names map to canonical ones before acceptance, and the renaming is a toolNaming finding", () => {
    const named: ConsistencyRules = { ...rules, surfaces: { workforce: { ownOperations: [], allowedHelpers: [], toolNames: { list_files: "env.fs.list" } } }, owners: { ...rules.owners, toolNaming: "runCatalog.ts" } };
    const records = [
      { run: benchRun({ surface: "cloud", workflow: path(true) }), drift: [] },
      { run: benchRun({ surface: "workforce", workflow: path(true), toolCalls: [{ ordinal: 0, name: "env.fs.list" }] }), drift: [] },
    ];
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt()], rules: named, baseline });
    expect(verdict.fingerprints.every((fp) => fp.accepted)).toBe(true);
    expect(verdict.fingerprints.map((fp) => fp.toolSequence)).toEqual([["list_files"], ["list_files"]]);
    expect(verdict.findings).toEqual([{ surface: "workforce", prompt: "read-only", field: "toolNaming", expected: "list_files", actual: "env.fs.list", divergesAt: "runCatalog.ts" }]);
  });

  it("regression: a finding the baseline already knows is reported but does not fail; a closed one is listed", () => {
    const records = [
      { run: benchRun({ surface: "vscode", workflow: path(true) }), drift: [] },
      { run: benchRun({ surface: "rovr", workflow: path(true) }), drift: [] },
      { run: benchRun({ surface: "cloud", workflow: path(false) }), drift: [] },
    ];
    const prompts = [benchPrompt({ accept: {}, expect: {} })];
    const first = analyze({ mode: "replay", records, prompts, rules, baseline });
    const knownFindings = [
      { id: findingId(first.findings[0]!), divergence: "D1" as const, note: "known" },
      { id: "read-only | rovr | path | x | y", divergence: "D2" as const, note: "fixed" },
    ];
    const verdict = analyze({ mode: "replay", records, prompts, rules, baseline: { ...baseline, knownFindings } });
    expect(verdict.failed).toBe(false);
    expect(verdict.ratchet.known).toHaveLength(1);
    expect(verdict.ratchet.closed.map((k) => k.note)).toEqual(["fixed"]);
    expect(verdict.markdown).toContain("Closed since the baseline");
    expect(verdict.markdown).toMatch(/\| known \| cloud/);
  });
});
