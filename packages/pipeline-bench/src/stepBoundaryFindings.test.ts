/**
 * regression: a durable run settles and reopens the kernel at every step, and a run whose store keeps nothing crosses its steps in one
 * kernel loop. The two are one pipeline path, and each surface is held to the crossing its declaration (`surfaceProfile.json`
 * `durable`) calls for: the wrong one is a finding in BOTH directions, so leaving the crossing out of the path hides nothing. The spans
 * come from real `openRun` runs, so a change of how the kernel crosses a step reaches these tests.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_TOOL_FAILURE_STREAK } from "@builderforce/agent-loop";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type ModelCompletion, type RunPolicy, type RunPorts, type WorkflowMetric } from "@builderforce/agent-run";
import { analyze } from "./analyze.js";
import type { Baseline } from "./baseline.js";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { consistencyRules, stepBoundaryFindings, type StepOwners, type SurfaceProfile } from "./consistency.js";
import { missingDurableSaves, orderedSpans, stagePath } from "./fingerprint.js";
import { stepBoundaries } from "./stepBoundaries.js";
import shippedOwnersJson from "./stepOwners.json";
import shippedProfileJson from "./surfaceProfile.json";

const rules = consistencyRules(shippedProfileJson as SurfaceProfile, shippedOwnersJson as unknown as StepOwners);
const baseline: Baseline = { schemaVersion: 1, headroom: 0.25, defaults: {}, prompts: {} };
const STEPS = 4;

const write = (turn: number): ModelCompletion => ({ content: "", toolCalls: [{ id: `w${turn}`, name: "write_file", arguments: JSON.stringify({ path: `f${turn}.ts`, content: "export {};" }) }] });
const writesThenAnswers = (turn: number): ModelCompletion => (turn < STEPS ? write(turn) : { content: "Wrote the files." });

interface Script {
  reply?: (turn: number) => ModelCompletion;
  policy?: Partial<RunPolicy>;
  toolFails?: boolean;
  /** The model requests the run makes, its closing one included. */
  turns?: number;
}

/** The spans of a real run on a store of the given kind: by default {@link STEPS} model turns, the last one its answer. */
async function realRun(durable: boolean, { reply = writesThenAnswers, policy, toolFails = false, turns = STEPS }: Script = {}): Promise<WorkflowMetric[]> {
  const metrics: WorkflowMetric[] = [];
  let turn = 0;
  const ports: RunPorts = {
    model: {
      complete: async (): Promise<ModelCompletion> => reply(turn += 1),
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined, ...(durable ? {} : { durable: false as const }) },
    events: { emit: () => undefined, workflow: (metric) => { metrics.push(metric); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      schemas: () => [{ type: "function", function: { name: "write_file", description: "Write a file", parameters: { type: "object", properties: {} } } }],
      selection: { query: "", limit: 5, required: new Set<string>() },
      execute: async () => (toolFails ? { data: { ok: false, error: "EACCES: permission denied" }, isError: true } : { data: { ok: true } }),
    },
  };
  const outcome = await openRun({
    task: { prompt: "Write the files", dispatch: { source: "chat" } },
    policy: {
      entryPoint: "vscode", toolScope: "chat-work", role: "general", levers: [], budgets: {}, inference: "hybrid", verify: "none",
      approvalGates: [], delegation: { requested: false, readsBeforeNudge: 6 }, ...policy,
    },
    ports,
  });
  expect(outcome.kind).toBe("finished");
  expect(turn).toBe(turns);
  return metrics;
}

let checkpointed: WorkflowMetric[];
let oneLoop: WorkflowMetric[];
beforeAll(async () => { [checkpointed, oneLoop] = [await realRun(true), await realRun(false)]; });

const boundaries = (metrics: WorkflowMetric[]) => stepBoundaries(orderedSpans(metrics), metrics);
const runOf = (surface: string, workflow: WorkflowMetric[]) => benchRun({ surface, workflow });
/** The same spans with each settle's stated durability replaced: a store whose flag and whose crossing disagree. */
const stating = (metrics: WorkflowMetric[], durable: 0 | 1 | undefined): WorkflowMetric[] =>
  metrics.map((m) => {
    if (m.stage !== "settle" || m.operation || !m.counters) return m;
    const { durable: _was, ...counters } = m.counters;
    return { ...m, counters: durable === undefined ? counters : { ...counters, durable } };
  });
const childOf = (metrics: WorkflowMetric[]) => metrics.map((m) => ({ ...m, runId: "child", parentRunId: "owner", depth: 1 }));

const lostCheckpoint = (surface: string) => expect.objectContaining({ surface, field: "stepBoundary", actual: "the run entered a step with no settle before it", divergesAt: "packages/agent-run/src/openRun.ts" });
const settledMidRun = (surface: string) => expect.objectContaining({ surface, field: "stepBoundary", actual: "the run settled and reopened the kernel between steps", divergesAt: "packages/agent-run/src/openRun.ts" });

describe("stepBoundaries: how a real run crosses its steps", () => {
  it("a durable store: every boundary settles and reopens; a store that keeps nothing: none does", () => {
    expect(boundaries(checkpointed)).toEqual([{ child: false, durable: true, unsettled: 0, reopened: STEPS - 1, idle: 0 }]);
    expect(boundaries(oneLoop)).toEqual([{ child: false, durable: false, unsettled: STEPS - 1, reopened: 0, idle: 0 }]);
  });
});

describe("stagePath: the two crossings are one pipeline path", () => {
  it("regression: a durable run and a one-loop run of the same script take the same path", () => {
    expect(stagePath(checkpointed)).toEqual(stagePath(oneLoop));
    expect(stagePath(oneLoop).filter((step) => step === "kernel" || step === "settle")).toEqual(["kernel", "settle"]);
  });

  it("a run whose store states no durability keeps its crossings on the path, since nothing else judges them", () => {
    expect(stagePath(stating(checkpointed, undefined))).not.toEqual(stagePath(oneLoop));
  });

  it("regression: a real durable run that lost one step's save is still reported, read off the raw spans the path leaves out", () => {
    const saves = checkpointed.filter((m) => m.operation === "store_save" && m.status === "completed");
    expect(saves).toHaveLength(STEPS);
    const lost = checkpointed.filter((m) => m.id !== saves[1]!.id);
    expect(missingDurableSaves(checkpointed)).toBe(0);
    expect(missingDurableSaves(oneLoop)).toBe(0);
    expect(missingDurableSaves(lost)).toBe(1);
    expect(stagePath(lost)).toEqual(stagePath(checkpointed));
    const findings = analyze({
      mode: "replay", records: [{ run: runOf("cloud", lost), drift: [] }], prompts: [benchPrompt()], rules, baseline, surfaces: ["cloud"],
    }).findings;
    expect(findings).toContainEqual(expect.objectContaining({ surface: "cloud", field: "durableSave", actual: "1 non-terminal settle(s) without one" }));
  });

  it("any other step that differs is still a difference", () => {
    const at = checkpointed.findIndex((m) => m.operation === "tool_selection" && m.step === 2);
    expect(at).toBeGreaterThan(-1);
    expect(stagePath(checkpointed.filter((m) => !(m.operation === "tool_selection" && m.step === 2)))).not.toEqual(stagePath(oneLoop));
  });

  it("a store that keeps nothing, resumed in a new invocation, keeps the resume on the path", () => {
    const restarted = oneLoop.flatMap((m) => (m.stage === "kernel" && !m.operation
      ? [m, { ...m, id: "x:9001", stage: "settle" as const, startedAt: m.startedAt, counters: { durable: 0 } }, { ...m, id: "x:9002", stage: "start" as const }, { ...m, id: "x:9003" }]
      : [m]));
    expect(stagePath(restarted).filter((step) => step === "settle")).toHaveLength(2);
    expect(stepBoundaryFindings([runOf("vscode", restarted)], rules)).toEqual([]);
  });
});

describe("regression: the closing synthesis turn enters no step", () => {
  // It runs after the loop, stamped with the step count the loop left, and belongs to the run (`per: 'run'`).
  const closing = (turn: number, last: number): ModelCompletion => (turn < last ? write(turn) : { content: "I could not finish." });
  /** The closing request of a run whose every reply after its first write is empty: the stall ladder's own re-asks come before it. */
  const SILENT = 6;
  const endings: [string, Script][] = [
    ["tool calls failed until the breaker tripped", { reply: (turn) => closing(turn, DEFAULT_TOOL_FAILURE_STREAK + 1), toolFails: true, turns: DEFAULT_TOOL_FAILURE_STREAK + 1 }],
    ["the step cap", { reply: (turn) => closing(turn, 4), policy: { budgets: { steps: 3 } }, turns: 4 }],
    ["a finish with nothing to say", { reply: (turn) => (turn > 1 && turn < SILENT ? { content: "" } : closing(turn, SILENT)), policy: { stallExhausted: "settle" }, turns: SILENT }],
  ];

  it.each(endings)("%s: a durable run and a one-loop run cross their steps right, on one path", async (_name, script) => {
    const [durable, inline] = [await realRun(true, script), await realRun(false, script)];
    for (const metrics of [durable, inline]) expect(metrics.some((m) => m.operation === "model_synthesis")).toBe(true);
    expect(boundaries(durable)[0]).toMatchObject({ durable: true, unsettled: 0, idle: 0 });
    expect(missingDurableSaves(durable)).toBe(0);
    expect(stepBoundaryFindings([runOf("cloud", durable), runOf("vscode", inline)], rules)).toEqual([]);
    expect(stagePath(durable)).toEqual(stagePath(inline));
    expect(stagePath(durable)).toContain("kernel:model_synthesis");
  });
});

describe("regression: a checkpoint with nothing done since the one before", () => {
  /** The durable run with its second mid-run settle, and the kernel after it, recorded twice. */
  const doubled = (metrics: WorkflowMetric[]): WorkflowMetric[] => {
    const own = orderedSpans(metrics).filter((m) => !m.operation && (m.stage === "settle" || m.stage === "kernel"));
    const kernel = own[4]!;
    const settle = own[3]!;
    expect([settle.stage, kernel.stage]).toEqual(["settle", "kernel"]);
    const closed = (id: string) => metrics.find((m) => m.id === id && m.status !== "running")!;
    // Right after the kernel's own opening: the same instant, and a sequence before anything that kernel did.
    const at = metrics.findIndex((m) => m.id === kernel.id);
    const again = [settle, kernel].map((m, i) => ({ ...closed(m.id), id: `${kernel.id}.${i + 1}`, startedAt: kernel.startedAt }));
    return [...metrics.slice(0, at + 1), ...again, ...metrics.slice(at + 1)];
  };

  it("stays on the path and is a finding on a durable surface", () => {
    const extra = doubled(checkpointed);
    expect(boundaries(extra)[0]).toMatchObject({ unsettled: 0, idle: 1 });
    expect(stagePath(extra)).not.toEqual(stagePath(checkpointed));
    expect(stagePath(extra).filter((step) => step === "settle")).toHaveLength(2);
    expect(stepBoundaryFindings([runOf("cloud", extra)], rules)).toEqual([expect.objectContaining({
      field: "stepBoundary", actual: "the run settled and reopened the kernel with nothing done in between", detail: "1 boundary(ies)",
    })]);
  });
});

describe("stepBoundaryFindings: each surface is held to its declaration", () => {
  it("regression: every shipped surface making its own store's crossing has no finding", () => {
    const runs = Object.entries(rules.surfaces).map(([surface, row]) => runOf(surface, row.durable ? checkpointed : oneLoop));
    expect(stepBoundaryFindings(runs, rules)).toEqual([]);
  });

  it("regression: a durable surface that stays in one loop loses its checkpoints: a finding, whatever its store says", () => {
    for (const says of [0, 1, undefined] as const) {
      expect(stepBoundaryFindings([runOf("cloud", stating(oneLoop, says))], rules)).toEqual([lostCheckpoint("cloud")]);
    }
  });

  it("regression: a surface that keeps nothing but settles between steps: a finding, whatever its store says", () => {
    for (const says of [0, 1, undefined] as const) {
      expect(stepBoundaryFindings([runOf("vscode", stating(checkpointed, says))], rules)).toEqual([settledMidRun("vscode")]);
    }
  });

  it("regression: one lost checkpoint among kept ones is a finding", () => {
    const second = orderedSpans(checkpointed).filter((m) => !m.operation && (m.stage === "settle" || m.stage === "kernel"))[1]!;
    const lost = checkpointed.filter((m) => m.id !== second.id);
    expect(stepBoundaryFindings([runOf("workforce", lost)], rules)).toEqual([expect.objectContaining({ field: "stepBoundary", detail: "1 boundary(ies)" })]);
  });

  it("a sub-agent is held to its own store, not to its surface's declaration", () => {
    const owned = (surface: string, child: WorkflowMetric[]) => runOf(surface, [...(rules.surfaces[surface]!.durable ? checkpointed : oneLoop), ...childOf(child)]);
    expect(stepBoundaryFindings([owned("cloud", oneLoop), owned("vscode", checkpointed)], rules)).toEqual([]);
    expect(stepBoundaryFindings([owned("vscode", stating(oneLoop, 1))], rules)).toEqual([expect.objectContaining({ actual: "a sub-agent entered a step with no settle before it" })]);
    expect(stepBoundaryFindings([owned("cloud", stating(checkpointed, 0))], rules)).toEqual([expect.objectContaining({ actual: "a sub-agent settled and reopened the kernel between steps" })]);
  });

  it("regression: analyze passes both kinds side by side and fails either one making the other's crossing", () => {
    const findings = (cloud: WorkflowMetric[], vscode: WorkflowMetric[]) => analyze({
      mode: "replay", records: [runOf("cloud", cloud), runOf("vscode", vscode)].map((run) => ({ run, drift: [] })),
      prompts: [benchPrompt()], rules, baseline, surfaces: ["cloud", "vscode"],
    }).findings.filter((f) => f.field === "path" || f.field === "stepBoundary");
    expect(findings(checkpointed, oneLoop)).toEqual([]);
    expect(findings(oneLoop, oneLoop)).toEqual([lostCheckpoint("cloud")]);
    expect(findings(checkpointed, checkpointed)).toEqual([settledMidRun("vscode")]);
  });
});
