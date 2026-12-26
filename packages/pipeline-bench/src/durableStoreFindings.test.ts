/**
 * A surface's declared store durability (`surfaceProfile.json` `durable`) is held to what its own settle spans say (counter
 * `durable`), and only a COMPLETED save counts as a checkpoint. The compared path leaves tick saves out, so a
 * host that lost its checkpoints may differ there only by its restore steps, or, in a one-tick run, not at all.
 */
import { describe, expect, it } from "vitest";
import type { WorkflowMetric } from "@builderforce/agent-run";
import { analyze, cellFingerprints } from "./analyze.js";
import type { Baseline } from "./baseline.js";
import { benchPrompt, benchRun, span } from "./benchRun.test-util.js";
import benchTargets from "./benchTargets.json";
import { consistencyRules, durableStoreFindings, type StepOwners, type SurfaceProfile } from "./consistency.js";
import { missingDurableSaves } from "./fingerprint.js";
import shippedOwnersJson from "./stepOwners.json";
import shippedProfileJson from "./surfaceProfile.json";

const shippedProfile = shippedProfileJson as SurfaceProfile;
const rules = consistencyRules(shippedProfile, shippedOwnersJson as unknown as StepOwners);
const baseline: Baseline = { schemaVersion: 1, headroom: 0.25, defaults: {}, prompts: {} };

type Save = WorkflowMetric["status"] | "absent";

/**
 * A run of one tick per entry of `saves`: kernel, settle (carrying `durable`, or no counter when undefined), then that tick's
 * `store_save` in the given status.
 */
function ticks(durable: 0 | 1 | undefined, saves: readonly Save[], lineage: Partial<WorkflowMetric> = { runId: "owner" }): WorkflowMetric[] {
  return saves.flatMap((save, tick) => {
    const at = 1_000 + tick * 10;
    const settle = { ...span("settle", undefined, 1, at + 2), step: tick + 1, ...(durable === undefined ? {} : { counters: { durable } }) };
    return [
      { ...span("kernel", undefined, 1, at), step: tick },
      settle,
      ...(save === "absent" ? [] : [{ ...span("settle", "store_save", 1, at + 4), step: tick + 1, status: save }]),
    ].map((m) => ({ ...m, ...lineage }));
  });
}

const runOf = (surface: string, workflow: WorkflowMetric[]) => benchRun({ surface, workflow });
const wrongFlag = (surface: string) => expect.objectContaining({
  surface, prompt: "read-only", field: "durableStore", divergesAt: `src/surfaceProfile.json ${surface}.durable, or the ${surface} host's RunStore`,
});

describe("durableStoreFindings: a declared-durable surface whose store says it keeps nothing", () => {
  it("regression: a multi-tick run whose settles say `durable: 0` is a finding, once per cell", () => {
    const run = runOf("cloud", ticks(0, ["absent", "absent", "completed"]));
    expect(missingDurableSaves(run.workflow)).toBe(0);
    expect(durableStoreFindings([run, run], rules)).toEqual([wrongFlag("cloud")]);
  });

  it("regression: a single-tick run is a finding too, read off its terminal settle", () => {
    expect(durableStoreFindings([runOf("workforce", ticks(0, ["completed"]))], rules)).toEqual([wrongFlag("workforce")]);
  });

  it("regression: a wrong flag that shows only on a later repeat is still named", () => {
    const runs = [runOf("cloud", ticks(1, ["completed"])), runOf("cloud", ticks(0, ["completed"]))];
    expect(durableStoreFindings(runs, rules)).toEqual([wrongFlag("cloud")]);
  });

  it("regression: a durable store as declared, and an older recording with no counter, are not findings", () => {
    expect(durableStoreFindings([runOf("cloud", ticks(1, ["completed", "completed"]))], rules)).toEqual([]);
    const older = ticks(undefined, ["absent", "completed"]);
    expect(durableStoreFindings([runOf("cloud", older)], rules)).toEqual([]);
    expect(missingDurableSaves(older)).toBe(0);
  });

  it("regression: a non-durable surface, and a non-durable sub-agent on a durable surface, are not findings", () => {
    const discarding = ticks(0, ["absent", "completed"]);
    expect(durableStoreFindings([runOf("vscode", discarding), runOf("on-prem", discarding)], rules)).toEqual([]);
    const child = ticks(0, ["absent", "completed"], { runId: "child", parentRunId: "owner", depth: 1 });
    const owned = runOf("cloud", [...ticks(1, ["completed", "completed"]), ...child]);
    expect(durableStoreFindings([owned], rules)).toEqual([]);
    expect(missingDurableSaves(owned.workflow)).toBe(0);
  });

  it("regression: analyze reports it for a parity surface and not for a non-parity one", () => {
    const input = {
      mode: "replay" as const, records: [{ run: runOf("cloud", ticks(0, ["completed"])), drift: [] }],
      prompts: [benchPrompt()], rules, baseline, surfaces: ["cloud"],
    };
    const fields = (findings: readonly { field: string }[]) => findings.filter((f) => f.field === "durableStore").length;
    expect(fields(analyze(input).findings)).toBe(1);
    expect(fields(analyze({ ...input, nonParity: new Set(["cloud"]) }).findings)).toBe(0);
  });
});

describe("missingDurableSaves: only a completed save is a checkpoint", () => {
  it("regression: a failed save and a still-running one are both missing", () => {
    expect(missingDurableSaves(ticks(1, ["failed", "completed"]))).toBe(1);
    expect(missingDurableSaves(ticks(1, ["running", "completed"]))).toBe(1);
    expect(missingDurableSaves(ticks(1, ["failed", "running", "completed"]))).toBe(2);
  });

  it("regression: a save's opening copy beside its completed one counts as saved", () => {
    const saved = ticks(1, ["completed", "completed"]);
    const openings = saved.filter((m) => m.operation === "store_save").map((m) => ({ ...m, status: "running" as const }));
    expect(missingDurableSaves([...openings, ...saved])).toBe(0);
  });
});

describe("missingDurableSaves across a cell's repeats", () => {
  const saveFindings = (...repeats: WorkflowMetric[][]) => analyze({
    mode: "replay", records: repeats.map((workflow) => ({ run: runOf("cloud", workflow), drift: [] })),
    prompts: [benchPrompt()], rules, baseline, surfaces: ["cloud"],
  }).findings.filter((f) => f.field === "durableSave");
  const complete = () => ticks(1, ["completed", "completed", "completed"]);

  it("regression: a save lost only on a later repeat is one finding, with the worst repeat's count", () => {
    expect(saveFindings(complete(), ticks(1, ["absent", "completed", "completed"]))).toEqual([
      expect.objectContaining({ surface: "cloud", prompt: "read-only", actual: "1 non-terminal settle(s) without one" }),
    ]);
    expect(saveFindings(ticks(1, ["absent", "completed", "completed"]), ticks(1, ["absent", "failed", "completed"]), complete())).toEqual([
      expect.objectContaining({ actual: "2 non-terminal settle(s) without one" }),
    ]);
  });

  it("regression: a cell whose every repeat saved has no finding, and its fingerprint carries no count", () => {
    expect(saveFindings(complete(), complete())).toEqual([]);
    const records = [complete(), complete()].map((workflow) => ({ run: runOf("cloud", workflow), drift: [] }));
    expect(cellFingerprints(records, [benchPrompt()])[0]).not.toHaveProperty("missingDurableSaves");
  });
});

describe("the shipped profile's durability declarations", () => {
  it("regression: every surface in the profile and every bench target declares its durability explicitly", () => {
    const surfaces = new Set([...Object.keys(shippedProfile.surfaces), ...Object.keys(benchTargets.surfaces)]);
    expect([...surfaces].filter((surface) => typeof shippedProfile.surfaces[surface]?.durable !== "boolean")).toEqual([]);
  });

  it("regression: the hosts whose saved state is resumed from are durable, the Brain surfaces and on-prem are not", () => {
    const declared = Object.fromEntries(Object.entries(shippedProfile.surfaces).map(([surface, row]) => [surface, row.durable]));
    expect(declared).toEqual({
      vscode: false, rovr: false, canvas: false, "browser-worker": false, "on-prem": false, cloud: true, workforce: true,
    });
  });
});
