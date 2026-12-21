import { describe, expect, it } from "vitest";
import type { Fingerprint } from "./contract.js";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comparablePath, compareFingerprints, consistencyFindings, consistencyRules, majority, missingSurfaceFindings, ownerOf, renamedTools, repeatPathFindings, toolNamingFindings, type ConsistencyRules, type SurfaceProfile } from "./consistency.js";
import shippedProfileJson from "./surfaceProfile.json";
import shippedOwners from "./stepOwners.json";

/** The shipped profile, read as its type: a JSON import widens `recording` to a string. */
const shippedProfile = shippedProfileJson as SurfaceProfile;

const profile: ConsistencyRules = {
  comparedHelpers: ["toolRanker", "deterministicFinish"],
  surfaces: {
    vscode: { ownOperations: ["surface:host_grounding"], allowedHelpers: [] },
    cloud: { ownOperations: [], allowedHelpers: [] },
    canvas: { ownOperations: [], allowedHelpers: ["toolRanker"] },
    rovr: { ownOperations: [], allowedHelpers: [] },
    workforce: { ownOperations: ["surface"], allowedHelpers: [] },
  },
  surfaceOwners: { "surface:host_grounding": "brainRunHost.ts" },
  owners: { opening: "packages/agent-run/src/runAgent.ts", "finish:close_out": "deterministicFinish.ts", toolRanker: "selectTools.ts", toolSequence: "kernelToolHooks.ts", modelTurns: "turnModel.ts", accepted: "runSettle.ts" },
};

const fp = (surface: string, overrides: Partial<Fingerprint> = {}): Fingerprint => ({
  surface, promptId: "read-only", path: ["start", "opening", "kernel:model_request", "finish:close_out"],
  helpers: { toolRanker: "relevantTools", deterministicFinish: true }, toolSequence: ["list_files"], modelTurns: { code: 2 }, accepted: true,
  ...overrides,
});

describe("comparablePath", () => {
  it("drops the surface's own steps as DATA and re-collapses repeats", () => {
    expect(comparablePath(fp("vscode", { path: ["start", "surface:host_grounding", "start"] }), profile)).toEqual(["start"]);
  });

  it("drops a surface's own stage without dropping other stages' operations", () => {
    expect(comparablePath(fp("workforce", { path: ["surface", "start", "kernel:model_request"] }), profile)).toEqual(["start", "kernel:model_request"]);
  });
});

describe("majority / ownerOf", () => {
  it("picks the most common value, ties to the earliest", () => {
    expect(majority(["a", "b", "b"])).toBe("b");
    expect(majority(["a", "b"])).toBe("a");
  });

  it("falls back from stage:operation to the stage's shared owner", () => {
    expect(ownerOf("opening:context_pack", profile)).toBe("packages/agent-run/src/runAgent.ts");
    expect(ownerOf("nope", profile)).toBe("unregistered owner");
  });

  it("names a surface-own step's owner first", () => {
    expect(ownerOf("surface:host_grounding", profile)).toBe("brainRunHost.ts");
  });
});

describe("compareFingerprints", () => {
  it("finds nothing when every surface takes the same path with the same helpers", () => {
    expect(compareFingerprints([fp("vscode", { path: ["start", "surface:host_grounding", "opening", "kernel:model_request", "finish:close_out"] }), fp("cloud"), fp("rovr")], profile)).toEqual([]);
  });

  it("names the surface that skipped a step and the step's owner", () => {
    const skipped = fp("cloud", { path: ["start", "kernel:model_request", "finish:close_out"] });
    expect(compareFingerprints([fp("vscode"), skipped, fp("rovr")], profile)).toEqual([
      { surface: "cloud", prompt: "read-only", field: "path", expected: "opening", actual: "kernel:model_request", divergesAt: "packages/agent-run/src/runAgent.ts" },
    ]);
  });

  it("names a surface running its own helper copy, unless its profile allows it", () => {
    const own = { toolRanker: "defaultScorer", deterministicFinish: true };
    const findings = compareFingerprints([fp("vscode"), fp("rovr"), fp("cloud", { helpers: own }), fp("canvas", { helpers: own })], profile);
    expect(findings).toEqual([
      { surface: "cloud", prompt: "read-only", field: "helpers.toolRanker", expected: "\"relevantTools\"", actual: "\"defaultScorer\"", divergesAt: "selectTools.ts" },
    ]);
  });

  it("flags a different tool sequence, a different turn count and a failed acceptance", () => {
    const findings = compareFingerprints([fp("vscode"), fp("rovr"), fp("cloud", { toolSequence: [], modelTurns: { code: 3 }, accepted: false })], profile);
    expect(findings.map((f) => f.field).sort()).toEqual(["accepted", "modelTurns", "toolSequence"]);
  });

  it("still reports a failed acceptance on a surface compared with no other", () => {
    expect(compareFingerprints([fp("cloud", { accepted: false })], profile)).toHaveLength(1);
  });
});

describe("consistencyFindings", () => {
  it("compares per prompt, never across prompts", () => {
    const other = fp("cloud", { promptId: "greeting", path: ["outcome:answered_prefetch"] });
    expect(consistencyFindings([fp("vscode"), fp("cloud"), other], profile)).toEqual([]);
  });
});

describe("consistencyRules over the shipped data files", () => {
  it("lists the VSIX host setup operations as the vscode surface's own and has an entry for all six surfaces", () => {
    const rules = consistencyRules(shippedProfile, shippedOwners);
    for (const surface of ["canvas", "cloud", "on-prem", "rovr", "vscode", "workforce"]) expect(rules.surfaces[surface]).toBeDefined();
    expect(rules.surfaces.vscode!.ownOperations).toContain("surface:host_tool_catalog");
    expect(rules.comparedHelpers).toContain("catalogOrderStable");
    expect(ownerOf("surface:host_tool_catalog", rules)).toMatch(/^clients\/vscode\//);
  });
});

describe("registered owners", () => {
  it("regression: every owner path in stepOwners.json and surfaceProfile.json exists in the repo", () => {
    const repo = fileURLToPath(new URL("../../..", import.meta.url));
    const owners = { ...shippedOwners.owners, ...shippedProfile.owners } as Record<string, string>;
    const missing = Object.entries(owners).filter(([, file]) => !existsSync(join(repo, file))).map(([key, file]) => `${key} → ${file}`);
    expect(missing).toEqual([]);
  });
});

describe("tool naming", () => {
  const named: ConsistencyRules = { ...profile, surfaces: { ...profile.surfaces, workforce: { ownOperations: ["surface"], allowedHelpers: [], toolNames: { list_files: "env.fs.list", read_file: "read_file" } } }, owners: { ...profile.owners, toolNaming: "runCatalog.ts" } };

  it("lists only the non-identity renamings", () => {
    expect(renamedTools("workforce", named)).toEqual([["list_files", "env.fs.list"]]);
    expect(renamedTools("cloud", named)).toEqual([]);
  });

  it("regression: a renamed tool the run used is a toolNaming finding, even for a surface compared with no other", () => {
    expect(compareFingerprints([fp("workforce", { path: ["surface", "start", "opening", "kernel:model_request", "finish:close_out"] })], named)).toEqual([
      { surface: "workforce", prompt: "read-only", field: "toolNaming", expected: "list_files", actual: "env.fs.list", divergesAt: "runCatalog.ts" },
    ]);
    expect(toolNamingFindings(fp("workforce", { toolSequence: ["read_file"] }), named)).toEqual([]);
  });

  it("regression: no shipped surface renames a catalog tool", () => {
    const rules = consistencyRules(shippedProfile, shippedOwners);
    for (const surface of Object.values(rules.surfaces)) expect(surface.toolNames).toEqual({});
    expect(ownerOf("toolNaming", rules)).toBe("packages/agent-run/src/runCatalog.ts");
  });
});

describe("repeatPathFindings / missingSurfaceFindings", () => {
  it("regression: names the first repeat that leaves repeat 0's path, once per cell", () => {
    const repeats = [fp("cloud"), fp("cloud"), fp("cloud", { path: ["start", "kernel:model_request"] }), fp("cloud", { path: ["start"] })];
    expect(repeatPathFindings(repeats, profile)).toEqual([
      { surface: "cloud", prompt: "read-only", field: "repeatPath", expected: "opening", actual: "kernel:model_request", divergesAt: "packages/agent-run/src/runAgent.ts", detail: "repeat 2" },
    ]);
    expect(repeatPathFindings([fp("cloud"), fp("cloud")], profile)).toEqual([]);
  });

  it("regression: names a selected surface missing from a prompt's cell", () => {
    expect(missingSurfaceFindings([fp("cloud")], { "read-only": ["cloud", "vscode"] }).map((f) => `${f.surface}:${f.field}`)).toEqual(["vscode:missing"]);
  });
});

