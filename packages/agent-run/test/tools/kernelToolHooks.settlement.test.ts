/**
 * The kernel's tool-call hooks (`kernelToolHooks.ts`) in isolation and through `runAgent`: a `spawn_agents` fan-out holding a writer is
 * ordered before a review, every claim a `requested` call made is settled exactly once on the paths that end a step (a call answered by a
 * refusal, a run that fails, a Stop), a call HELD for a person is not settled early and is settled by the end-of-invocation settlement
 * like any other (the retried call claims afresh, there is no parked ghost claim), and a hook that throws is traced, never fatal.
 */
import { describe, expect, it, vi } from "vitest";
import type { Capability, PolicyGate } from "@builderforce/agent-tools";
import { runAgent, type HumanAnswer, type ModelCompletion, type RunEvent, type RunPorts, type ToolExtension } from "../../src/index.js";
import { orderSpawnCalls, settleCall, settleRequested, toolCallHooks, type ToolHookShared } from "../../src/kernelToolHooks.js";
import type { KernelRun } from "../../src/kernelHooks.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const parsed = (id: string, name: string, args: Record<string, unknown>) => ({ id, name, args, raw: { id, name, arguments: JSON.stringify(args) }, malformed: false });
const spawnOf = (id: string, role: string) => parsed(id, "spawn_agent", { role });
const fanOut = (id: string, ...roles: string[]) => parsed(id, "spawn_agents", { workstreams: roles.map((role, n) => ({ label: `w${n}`, task: `do w${n} thoroughly`, role })) });

describe("orderSpawnCalls: a spawn_agents fan-out", () => {
  it("regression: a fan-out holding an editing-role workstream is a writer slot, ordered BEFORE a review spawn_agent", () => {
    const calls = [spawnOf("review", "review"), fanOut("fan", "explore", "code")];
    orderSpawnCalls(calls);
    expect(calls.map((c) => c.id)).toEqual(["fan", "review"]);
  });

  it("regression: a fan-out of reviews only is a review and stays behind a writer spawn", () => {
    const calls = [fanOut("fan", "review", "verify"), spawnOf("code", "code")];
    orderSpawnCalls(calls);
    expect(calls.map((c) => c.id)).toEqual(["code", "fan"]);
  });

  it("a fan-out mixing a review with a code workstream still counts as a writer (any editing role)", () => {
    const calls = [spawnOf("review", "review"), fanOut("fan", "review", "code")];
    orderSpawnCalls(calls);
    expect(calls.map((c) => c.id)).toEqual(["fan", "review"]);
  });

  it("a malformed or empty fan-out is no review: it keeps its place ahead of a review", () => {
    const calls = [spawnOf("review", "review"), parsed("fan", "spawn_agents", {})];
    orderSpawnCalls(calls);
    expect(calls.map((c) => c.id)).toEqual(["fan", "review"]);
  });
});

/** A KernelRun with just what the tool hooks read: the surface's extension and the claim lists. */
function fakeRun(extensions: Partial<ToolExtension>, events: RunEvent[] = []) {
  const run = {
    input: { ports: { extensions, events: { emit: (e: RunEvent) => void events.push(e) } }, task: TEST_TASK },
    hooks: { finish: {} },
  } as unknown as KernelRun;
  return { run, events };
}

describe("the claim lists", () => {
  it("settleRequested settles the step's claims once and is then a no-op", async () => {
    const settled = vi.fn();
    const { run } = fakeRun({ settled });
    run.requested = [{ id: "a", name: "spawn_agent" }, { id: "b", name: "spawn_agent" }];
    await settleRequested(run, 1);
    await settleRequested(run, 1);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith([{ id: "a", name: "spawn_agent" }, { id: "b", name: "spawn_agent" }]);
  });

  it("regression: settleCall settles ONE call's claim now and takes it out of the step list, so the step never settles it twice", async () => {
    const settled = vi.fn();
    const { run } = fakeRun({ settled });
    run.requested = [{ id: "a", name: "spawn_agent" }, { id: "b", name: "spawn_agent" }];
    await settleCall(run, 1, "a");
    await settleCall(run, 1, "a");
    await settleRequested(run, 1);
    expect(settled.mock.calls.map(([calls]) => (calls as Array<{ id: string }>).map((c) => c.id))).toEqual([["a"], ["b"]]);
  });

  it("regression: a hook that throws is traced as run.extension_hook_failed with the step, the hook and the reason", async () => {
    const { run, events } = fakeRun({ settled: () => { throw new Error("settle failed"); } });
    run.requested = [{ id: "a", name: "spawn_agent" }];
    await settleRequested(run, 5);
    expect(events).toEqual([{ kind: "run.extension_hook_failed", step: 5, hook: "settled", reason: "settle failed" }]);
  });
});

interface Heard { requested: string[][]; settled: string[][]; dispatched: string[] }

const spawn = (id: string, role: string) => ({ id, name: "spawn_agent", arguments: JSON.stringify({ label: id, task: `do ${id} thoroughly`, role }) });

async function drive(options: { calls: Array<{ id: string; name: string; arguments: string }>; gates?: PolicyGate[]; approve?: (label: string) => HumanAnswer | never }) {
  const events: RunEvent[] = [];
  const heard: Heard = { requested: [], settled: [], dispatched: [] };
  const script: ModelCompletion[] = [{ content: "", toolCalls: options.calls }, { content: "fin" }];
  let n = 0;
  const extensions: ToolExtension = {
    schemas: () => [],
    handles: (name) => name === "spawn_agent" || name === "spawn_agents",
    dispatch: async (_name, args) => { heard.dispatched.push(String(args.label)); return { data: { ok: true } }; },
    requested: (calls) => { heard.requested.push(calls.map((c) => c.id)); },
    settled: (calls) => { heard.settled.push(calls.map((c) => c.id)); },
  };
  const ports: RunPorts = {
    model: { complete: async () => script[n++] ?? { content: "fin" } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => void events.push(e) },
    human: { ask: async () => ({ kind: "paused" }), approve: async (_gate, call) => options.approve!(String(call?.args.label)) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    extensions,
  };
  const outcome = await runAgent({ task: TEST_TASK, policy: { ...TEST_POLICY, approvalGates: options.gates ?? [] }, ports });
  return { events, heard, outcome };
}

const ASK: PolicyGate[] = [{ id: "ask-first", tool: "spawn_agent", effect: "require-approval", reason: "needs a person" }];

describe("settlement through runAgent", () => {
  it("regression: a run that FAILS mid-batch (the catch path) settles what the step claimed", async () => {
    const { heard, outcome } = await drive({
      calls: [spawn("wr", "code"), spawn("wr2", "code")],
      gates: ASK,
      approve: () => { throw new Error("approver unreachable"); },
    });
    expect(outcome.kind).toBe("failed");
    expect(heard.requested).toEqual([["wr", "wr2"]]);
    expect(heard.dispatched).toEqual([]);
    expect(heard.settled.flat().sort()).toEqual(["wr", "wr2"]);
  });

  it("regression: a call a governance gate refuses is settled once (not left claimed, not settled twice)", async () => {
    const { heard } = await drive({ calls: [spawn("wr", "code")], gates: ASK, approve: () => ({ kind: "answered", answer: "no", approved: false, refusal: "declined" }) });
    expect(heard.dispatched).toEqual([]);
    expect(heard.settled).toEqual([["wr"]]);
  });

  it("regression: a call parked on an approval (the invocation ends) is settled exactly once at the run end - no ghost claim left behind, none settled early", async () => {
    const { heard, outcome } = await drive({ calls: [spawn("wr", "code")], gates: ASK, approve: () => ({ kind: "paused" }) });
    expect(outcome.kind).toBe("paused");
    expect(heard.dispatched).toEqual([]);
    expect(heard.settled).toEqual([["wr"]]);
  });
});
