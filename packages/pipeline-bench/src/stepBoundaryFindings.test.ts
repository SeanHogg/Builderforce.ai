/**
 * regression: a durable run settles and reopens the kernel at every step, and a run whose store keeps nothing crosses its steps in one
 * kernel loop. The two are one pipeline path, and each surface is held to the crossing its declaration (`surfaceProfile.json`
 * `durable`) calls for: the wrong one is a finding in BOTH directions, so leaving the crossing out of the path hides nothing. The spans
 * come from real `openRun` runs, so a change of how the kernel crosses a step reaches these tests.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_TOOL_FAILURE_STREAK } from "@builderforce/agent-loop";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type ModelCompletion, type RunPolicy, type RunPorts, type RunState, type WorkflowMetric } from "@builderforce/agent-run";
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
  /** The step the host is evicted at once, after its tool selection began and before its model request. */
  evictedAt?: number;
}

/** The spans of a real run on a store of the given kind: by default {@link STEPS} model turns, the last one its answer. */
async function realRun(durable: boolean, { reply = writesThenAnswers, policy, toolFails = false, turns = STEPS, evictedAt }: Script = {}): Promise<WorkflowMetric[]> {
  const metrics: WorkflowMetric[] = [];
  let turn = 0;
  let evictAt = evictedAt;
  const evicted = new Error("the host was reset");
  const ports: RunPorts = {
    model: {
      complete: async (): Promise<ModelCompletion> => reply(turn += 1),
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined, ...(durable ? {} : { durable: false as const }), ...(evictedAt === undefined ? {} : { isResumable: (err: unknown) => err === evicted }) },
    events: { emit: () => undefined, workflow: (metric) => { metrics.push(metric); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      schemas: () => [{ type: "function", function: { name: "write_file", description: "Write a file", parameters: { type: "object", properties: {} } } }],
      selection: { query: "", limit: 5, required: new Set<string>() },
      execute: async () => (toolFails ? { data: { ok: false, error: "EACCES: permission denied" }, isError: true } : { data: { ok: true } }),
      ...(evictedAt === undefined ? {} : {
        turn: ({ step }: { step: number }): void => {
          if (step !== evictAt) return;
          evictAt = undefined;
          throw evicted;
        },
      }),
    },
  };
  const open = (resume?: RunState) => openRun({
    task: { prompt: "Write the files", dispatch: { source: "chat" } },
    policy: {
      entryPoint: "vscode", toolScope: "chat-work", role: "general", levers: [], budgets: {}, inference: "hybrid", verify: "none",
      approvalGates: [], delegation: { requested: false, readsBeforeNudge: 6 }, ...policy,
    },
    ports,
    ...(resume ? { resume } : {}),
  });
  let outcome = await open();
  // Parked on an approval gate, or evicted: the host resumes it once, in a new invocation, from the saved JSON.
  if (outcome.kind === "paused" || (outcome.kind === "failed" && outcome.cause === evicted)) outcome = await open(JSON.parse(JSON.stringify(outcome.state)) as RunState);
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

  it("regression: a fast run whose spans all opened in one millisecond reports each lost step save, and never the terminal one", () => {
    const tied = checkpointed.map((m) => ({ ...m, startedAt: checkpointed[0]!.startedAt }));
    const saves = tied.filter((m) => m.operation === "store_save" && m.status === "completed");
    expect(saves).toHaveLength(STEPS);
    expect(missingDurableSaves(tied)).toBe(0);
    expect(saves.map((save) => missingDurableSaves(tied.filter((m) => m.id !== save.id)))).toEqual([1, 1, 1, 0]);
    expect(stagePath(tied)).toEqual(stagePath(checkpointed));
    expect(boundaries(tied)).toEqual(boundaries(checkpointed));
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
      field: "stepBoundary", actual: "the run settled and reopened the kernel with no model request in between", detail: "1 boundary(ies)",
    })]);
  });

  /** The durable run with an extra settle and kernel opening right before the given span of step 2. */
  const placedBefore = (span: WorkflowMetric): { extra: WorkflowMetric[]; inside: WorkflowMetric[] } => {
    const sequence = Number(span.id.split(":").pop());
    const extra = (["settle", "kernel"] as const).map((stage, i): WorkflowMetric => ({
      ...checkpointed.find((m) => m.stage === stage && !m.operation && m.status !== "running" && m.step === 2)!,
      // The instant the span opened, and a sequence just before it: after everything opened earlier in the step.
      id: `${span.startedAt}:${sequence - 0.5 + i / 4}`, startedAt: span.startedAt,
    }));
    return { extra, inside: [...checkpointed, ...extra] };
  };

  it("regression: one placed inside a step, between the model request and its tool call, is reported and stays on the path", () => {
    const { extra, inside } = placedBefore(orderedSpans(checkpointed).find((m) => m.stage === "dispatch" && !m.operation && m.step === 2)!);
    const at = orderedSpans(inside).findIndex((m) => m.id === extra[0]!.id);
    const around = orderedSpans(inside).slice(at, at + 3);
    expect(around.map((m) => m.stage)).toEqual(["settle", "kernel", "dispatch"]);
    const request = orderedSpans(inside).findIndex((m) => m.operation === "model_request" && m.step === 2);
    expect(request).toBeGreaterThan(-1);
    expect(request).toBeLessThan(at);

    expect(boundaries(inside)).toEqual([{ child: false, durable: true, unsettled: 0, reopened: STEPS, idle: 1 }]);
    expect(stagePath(inside)).not.toEqual(stagePath(checkpointed));
    expect(stagePath(inside).filter((step) => step === "settle")).toHaveLength(2);
    expect(stepBoundaryFindings([runOf("cloud", inside)], rules)).toEqual([expect.objectContaining({ field: "stepBoundary", detail: "1 boundary(ies)" })]);
  });

  it.each([
    ["tool_selection", "turn_compaction"], ["turn_compaction", "turn_decision"], ["turn_decision", "model_request"],
  ])("regression: one placed between a step's %s and its %s, before the model is asked, is reported and stays on the path", (before, after) => {
    const { extra, inside } = placedBefore(orderedSpans(checkpointed).find((m) => m.operation === after && m.step === 2)!);
    const ordered = orderedSpans(inside).filter((m) => m.stage === "kernel" || m.stage === "settle");
    const at = ordered.findIndex((m) => m.id === extra[0]!.id);
    expect(ordered.slice(at - 1, at + 3).map((m) => m.operation ?? m.stage)).toEqual([before, "settle", "kernel", after]);

    expect(boundaries(inside)).toEqual([{ child: false, durable: true, unsettled: 0, reopened: STEPS, idle: 1 }]);
    expect(stagePath(inside)).not.toEqual(stagePath(checkpointed));
    expect(stagePath(inside).filter((step) => step === "settle")).toHaveLength(2);
    expect(stepBoundaryFindings([runOf("cloud", inside)], rules)).toEqual([expect.objectContaining({ field: "stepBoundary", detail: "1 boundary(ies)" })]);
  });

  it("regression: a run evicted before its model request and re-armed has no finding; the same crossing without the eviction does", async () => {
    const rearmed = await realRun(true, { evictedAt: 2 });
    const opened = orderedSpans(rearmed);
    expect(opened.filter((m) => m.stage === "start" && !m.operation)).toHaveLength(2);
    expect(opened.filter((m) => m.operation === "tool_selection" && m.step === 2)).toHaveLength(2);
    expect(opened.filter((m) => m.operation === "model_request" && m.step === 2)).toHaveLength(1);
    expect(boundaries(rearmed)).toEqual([{ child: false, durable: true, unsettled: 0, reopened: STEPS - 1, idle: 0 }]);
    expect(missingDurableSaves(rearmed)).toBe(0);
    expect(stepBoundaryFindings([runOf("cloud", rearmed)], rules)).toEqual([]);

    // An invocation that yields having asked nothing settles normally: no interruption explains it.
    const yielded = rearmed.map((m) => (m.stage === "settle" && m.status === "failed" ? { ...m, status: "completed" as const } : m));
    expect(boundaries(yielded)[0]).toMatchObject({ idle: 1 });
  });

  it("regression: a run parked on an approval and resumed asks the model again before the approved call, so it has no finding", async () => {
    const resumed = await realRun(true, {
      // The parked write is asked for again after the resume, then the script goes on.
      reply: (turn) => writesThenAnswers(Math.max(1, turn - 1)), turns: STEPS + 1,
      policy: { approvalGates: [{ id: "ask-first", effect: "require-approval", tool: "write_file", paths: ["f1.ts"], reason: "writes need a person" }] },
    });
    const opened = orderedSpans(resumed);
    expect(opened.filter((m) => m.operation === "approval_wait")).toHaveLength(1);
    expect(opened.filter((m) => m.stage === "start" && !m.operation)).toHaveLength(2);
    expect(boundaries(resumed)).toEqual([{ child: false, durable: true, unsettled: 0, reopened: STEPS - 1, idle: 0 }]);
    expect(missingDurableSaves(resumed)).toBe(0);
    expect(stepBoundaryFindings([runOf("cloud", resumed)], rules)).toEqual([]);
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
