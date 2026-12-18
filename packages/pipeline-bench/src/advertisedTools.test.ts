/**
 * The tool-ranker fingerprint helpers (pipeline-bench D2): each turn's advertised tool names are recorded by the driver kit and
 * read, in canonical names, into the compared `catalogOrderStable` (a surface whose advertised order flips between turns is a
 * consistency finding) and the informational `advertisedTools`, `catalogOrderHash` and `toolRanker` (catalogs differ by surface).
 */
import { describe, expect, it } from "vitest";
import { advertisedToolNames, catalogOrderStableOf, toolRankerOf } from "./advertisedTools.js";
import { compareFingerprints, consistencyRules, type SurfaceProfile } from "./consistency.js";
import shippedProfileJson from "./surfaceProfile.json";
import shippedOwners from "./stepOwners.json";
import { benchRecorder } from "./driverKit.js";
import { fingerprint } from "./fingerprint.js";
import { requestHash } from "./cassette.js";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";

/** The shipped profile, read as its type: a JSON import widens `recording` to a string. */
const shippedProfile = shippedProfileJson as SurfaceProfile;

const fn = (name: string) => ({ type: "function", function: { name, description: "", parameters: { type: "object" } } });

describe("advertisedToolNames", () => {
  it("regression: reads OpenAI-style function tools in the order sent", () => {
    expect(advertisedToolNames({ tools: [fn("read_file"), fn("list_files"), fn("edit_file")] })).toEqual(["read_file", "list_files", "edit_file"]);
  });

  it("regression: reads bare { name } tool entries", () => {
    expect(advertisedToolNames({ tools: [{ name: "grep" }, { name: "glob" }] })).toEqual(["grep", "glob"]);
  });

  it("regression: a request with no tools array advertised nothing (undefined); an empty array is an empty menu", () => {
    expect(advertisedToolNames({})).toBeUndefined();
    expect(advertisedToolNames(undefined)).toBeUndefined();
    expect(advertisedToolNames({ tools: "not-an-array" })).toBeUndefined();
    expect(advertisedToolNames({ tools: [] })).toEqual([]);
  });

  it("regression: entries with no string name are skipped, order of the rest preserved", () => {
    expect(advertisedToolNames({ tools: [fn("b"), null, { name: 3 }, fn("a")] })).toEqual(["b", "a"]);
  });
});

describe("toolRankerOf", () => {
  it("regression: derives count, ordered hash and sorted set from the first turn with a non-empty tools list", () => {
    const helpers = toolRankerOf([{}, { tools: [] }, { tools: ["read_file", "list_files"] }, { tools: ["edit_file"] }]);
    expect(helpers.advertisedTools).toBe(2);
    expect(helpers.toolRanker).toBe("list_files,read_file");
    expect(helpers.catalogOrderHash).toMatch(/^[0-9a-f]{12}$/);
  });

  it("regression: the same set in another order keeps toolRanker and changes catalogOrderHash", () => {
    const a = toolRankerOf([{ tools: ["read_file", "list_files"] }]);
    const b = toolRankerOf([{ tools: ["list_files", "read_file"] }]);
    expect(a.toolRanker).toBe(b.toolRanker);
    expect(a.catalogOrderHash).not.toBe(b.catalogOrderHash);
    expect(toolRankerOf([{ tools: ["read_file", "list_files"] }]).catalogOrderHash).toBe(a.catalogOrderHash);
  });

  it("regression: a run whose turns carried no tools (or only empty menus) reports none", () => {
    expect(toolRankerOf([{}, {}])).toEqual({});
    expect(toolRankerOf([{ tools: [] }])).toEqual({});
    expect(toolRankerOf(undefined)).toEqual({});
  });
});

describe("catalogOrderStableOf", () => {
  it("regression: two turns in the same order are stable", () => {
    expect(catalogOrderStableOf([{ tools: ["a", "b", "c"] }, { tools: ["a", "b", "c"] }])).toBe(true);
  });

  it("regression: a subset in the same order is stable (a tool absent from some turns is fine)", () => {
    expect(catalogOrderStableOf([{ tools: ["a", "b", "c"] }, { tools: ["a", "c"] }, { tools: ["b", "c", "d"] }])).toBe(true);
  });

  it("regression: a swapped pair is unstable", () => {
    expect(catalogOrderStableOf([{ tools: ["a", "b", "c"] }, { tools: ["b", "a", "c"] }])).toBe(false);
  });

  it("regression: a cycle spread over three turns is unstable (no one total order)", () => {
    expect(catalogOrderStableOf([{ tools: ["a", "b"] }, { tools: ["b", "c"] }, { tools: ["c", "a"] }])).toBe(false);
  });

  it("regression: no tool-carrying turns report undefined", () => {
    expect(catalogOrderStableOf([{}, { tools: [] }])).toBeUndefined();
    expect(catalogOrderStableOf(undefined)).toBeUndefined();
  });

  it("regression: toolRankerOf reports catalogOrderStable over ALL tool-carrying turns", () => {
    expect(toolRankerOf([{ tools: ["a", "b"] }, { tools: ["b", "a"] }]).catalogOrderStable).toBe(false);
    expect(toolRankerOf([{ tools: ["a", "b"] }, { tools: ["a"] }]).catalogOrderStable).toBe(true);
  });
});

describe("which D2 helpers are compared across surfaces (shipped stepOwners.json)", () => {
  const rules = consistencyRules(shippedProfile, shippedOwners);
  const d2Findings = (a: string[][], b: string[][]) => {
    const fps = [
      fingerprint(benchPrompt(), benchRun({ surface: "vscode", turns: a.map((tools) => ({ role: "code", tools })) })),
      fingerprint(benchPrompt(), benchRun({ surface: "cloud", turns: b.map((tools) => ({ role: "code", tools })) })),
    ];
    return compareFingerprints(fps, rules).filter((f) => /toolRanker|catalogOrder|advertisedTools/.test(f.field));
  };

  it("regression: catalogOrderStable is compared; toolRanker, catalogOrderHash and advertisedTools are not", () => {
    expect(rules.comparedHelpers).toContain("catalogOrderStable");
    expect(rules.comparedHelpers).not.toContain("toolRanker");
    expect(rules.comparedHelpers).not.toContain("catalogOrderHash");
    expect(rules.comparedHelpers).not.toContain("advertisedTools");
    expect(rules.owners.catalogOrderStable).toBe("packages/agent-run/src/policy/tools/selectTools.ts");
  });

  it("regression: two surfaces with different (stable) catalogs produce no D2 finding", () => {
    expect(d2Findings([["git_status", "read_file"], ["read_file"]], [["canvas_add", "read_file", "write_file"]])).toEqual([]);
  });

  it("regression: same catalogs where one surface flips the order produce exactly one catalogOrderStable finding", () => {
    const findings = d2Findings([["list_files", "read_file"], ["list_files", "read_file"]], [["list_files", "read_file"], ["read_file", "list_files"]]);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ surface: "cloud", field: "helpers.catalogOrderStable", expected: "true", actual: "false" });
  });
});

describe("the recorded run's tool-ranker helpers", () => {
  it("regression: the driver kit records each turn's advertised tools on both model seams", async () => {
    const recorder = benchRecorder("test", benchPrompt());
    const transport = recorder.transport({ complete: async () => ({ content: "ok" }) });
    await transport.complete({ messages: [], role: "code", tools: [fn("read_file"), fn("list_files")] as never });
    await transport.complete({ messages: [], role: "code" });
    const stream = recorder.stream(async (_opts: { role?: string; tools?: unknown }) => ({ text: "ok", toolCalls: [], finishReason: "stop" }));
    await stream({ role: "chat", tools: [{ name: "grep" }] });
    const run = recorder.finish({ outcomeText: "ok" });
    expect(run.turns?.map((turn) => turn.tools)).toEqual([["read_file", "list_files"], undefined, ["grep"]]);
  });

  it("regression: fingerprint() derives advertisedTools, catalogOrderHash and toolRanker in canonical names", () => {
    const own = benchRun({ surface: "workforce", turns: [{ role: "code", tools: ["env_fs_list", "read_file"] }] });
    const canonical = benchRun({ surface: "vscode", turns: [{ role: "code", tools: ["list_files", "read_file"] }] });
    const renamed = fingerprint(benchPrompt(), own, undefined, { list_files: "env_fs_list" }).helpers;
    const reference = fingerprint(benchPrompt(), canonical).helpers;
    expect(renamed.advertisedTools).toBe(2);
    expect(renamed.toolRanker).toBe("list_files,read_file");
    expect(renamed.toolRanker).toBe(reference.toolRanker);
    expect(renamed.catalogOrderHash).toBe(reference.catalogOrderHash);
  });

  it("regression: fingerprint() reports no tool-ranker helpers when no turn carried tools", () => {
    const helpers = fingerprint(benchPrompt(), benchRun({ turns: [{ role: "code" }] })).helpers;
    expect(helpers).not.toHaveProperty("advertisedTools");
    expect(helpers).not.toHaveProperty("catalogOrderHash");
    expect(helpers).not.toHaveProperty("toolRanker");
  });

  it("regression: recording advertised tools leaves the cassette request hash unchanged", async () => {
    const request = { messages: [{ role: "user", content: "hi" }], role: "code", tools: [fn("read_file")] };
    const before = requestHash(request);
    const recorder = benchRecorder("test", benchPrompt());
    await recorder.transport({ complete: async () => ({ content: "ok" }) }).complete(request as never);
    expect(requestHash(request)).toBe(before);
  });
});
