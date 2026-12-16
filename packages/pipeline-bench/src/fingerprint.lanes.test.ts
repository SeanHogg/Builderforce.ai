/** Consistency compares the tool-call sequence per lane, never pooled across the run and its sub-agents (pipeline-bench §4). */
import { describe, expect, it } from "vitest";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { compareFingerprints, type ConsistencyRules } from "./consistency.js";
import { fingerprint, laneSequence } from "./fingerprint.js";
import type { BenchToolCall } from "./contract.js";

const RULES: ConsistencyRules = {
  comparedHelpers: [],
  surfaces: { vscode: { ownOperations: [], allowedHelpers: [] }, "on-prem": { ownOperations: [], allowedHelpers: [] } },
  surfaceOwners: {},
  owners: {},
};

const call = (ordinal: number, name: string, lane?: string): BenchToolCall => ({ ordinal, name, ...(lane ? { lane } : {}) });

describe("the tool sequence per lane", () => {
  it("regression: two runs whose child calls interleave with the owner's differently have the same per-lane sequence and no finding", () => {
    // vscode: the child's read lands before the owner's spawn returns; on-prem: the same calls, recorded in another order.
    const vscode = [call(0, "spawn_agent"), call(1, "read_file", "child:0"), call(2, "list_files")];
    const onPrem = [call(0, "read_file", "child:0"), call(1, "spawn_agent"), call(2, "list_files")];
    expect(laneSequence(vscode)).toEqual(["spawn_agent", "list_files", "child:0/read_file"]);
    expect(laneSequence(onPrem)).toEqual(laneSequence(vscode));
    const prompt = benchPrompt();
    const fingerprints = [
      fingerprint(prompt, benchRun({ surface: "vscode", toolCalls: vscode })),
      fingerprint(prompt, benchRun({ surface: "on-prem", toolCalls: onPrem })),
    ];
    expect(compareFingerprints(fingerprints, RULES).filter((finding) => finding.field === "toolSequence")).toEqual([]);
  });

  it("regression: a call that moves from a child's lane to the owner's is a difference, and children are renumbered canonically", () => {
    expect(laneSequence([call(0, "read_file", "child:0")])).not.toEqual(laneSequence([call(0, "read_file")]));
    expect(laneSequence([call(0, "a", "child:10"), call(1, "b", "child:2")])).toEqual(["child:0/a", "child:1/b"]);
  });

  it("regression: parallel children numbered the other way round on another surface are the same multiset and no finding", () => {
    // vscode starts the a.md child first; on-prem starts the b.md child first, so the numbering swaps.
    const vscode = [call(0, "spawn_agents"), call(1, "read_file", "child:0"), call(2, "list_files", "child:1"), call(3, "read_file", "child:1")];
    const onPrem = [call(0, "spawn_agents"), call(1, "list_files", "child:0"), call(2, "read_file", "child:1"), call(3, "read_file", "child:0")];
    expect(laneSequence(onPrem)).toEqual(laneSequence(vscode));
    const prompt = benchPrompt();
    const fingerprints = [
      fingerprint(prompt, benchRun({ surface: "vscode", toolCalls: vscode })),
      fingerprint(prompt, benchRun({ surface: "on-prem", toolCalls: onPrem })),
    ];
    expect(compareFingerprints(fingerprints, RULES).filter((finding) => finding.field === "toolSequence")).toEqual([]);
  });

  it("regression: the owner lane stays ordered, and a child's own order still counts", () => {
    expect(laneSequence([call(0, "list_files"), call(1, "spawn_agents")])).not.toEqual(laneSequence([call(0, "spawn_agents"), call(1, "list_files")]));
    expect(laneSequence([call(0, "read_file", "child:0"), call(1, "list_files", "child:0")]))
      .not.toEqual(laneSequence([call(0, "list_files", "child:0"), call(1, "read_file", "child:0")]));
  });
});
