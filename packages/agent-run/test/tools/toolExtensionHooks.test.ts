/**
 * What the surface's tool extension hears of a turn's calls (`ToolExtension.requested` / `dispatching` / `settled`) and the order the
 * kernel dispatches a batch's spawns in: a review is asked AFTER the writer it reviews, and every claim a `requested` call made is
 * settled exactly once on EVERY path that ends the step (ran, refused, terminal turn, Stop mid-batch, a hook that throws).
 */
import { describe, expect, it } from "vitest";
import type { Capability, PolicyGate } from "@builderforce/agent-tools";
import { runAgent, type HumanAnswer, type ModelCompletion, type ModelRequest, type RunEvent, type RunPorts, type ToolExtension } from "../../src/index.js";
import { orderSpawnCalls } from "../../src/kernelToolHooks.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const spawn = (id: string, role: string, extra: Record<string, unknown> = {}) => ({ id, name: "spawn_agent", arguments: JSON.stringify({ label: id, task: `do ${id} thoroughly`, role, ...extra }) });
const parsed = (id: string, role: string | undefined) => ({ id, name: "spawn_agent", args: role ? { role } : {}, raw: { id, name: "spawn_agent", arguments: "{}" }, malformed: false });

describe("orderSpawnCalls", () => {
  it("regression: a review spawn listed before its writer is dispatched after it, stably, in the slots the spawns held", () => {
    const read = { ...parsed("r", undefined), name: "read_file" };
    const calls = [parsed("review", "review"), read, parsed("code", "code"), parsed("verify", "verify"), parsed("code2", "code")];
    orderSpawnCalls(calls);
    expect(calls.map((c) => c.id)).toEqual(["code", "r", "code2", "review", "verify"]);
  });

  it("leaves a batch with a single spawn, or none, as the model wrote it", () => {
    const calls = [parsed("a", "review"), { ...parsed("b", undefined), name: "read_file" }];
    orderSpawnCalls(calls);
    expect(calls.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

interface Heard { requested: string[][]; dispatching: string[]; settled: string[][]; dispatched: string[]; order: string[] }

async function run(options: {
  calls: Array<{ id: string; name: string; arguments: string }>;
  gates?: PolicyGate[];
  answer?: HumanAnswer;
  /** An approver that answers per spawn label (overrides {@link answer}). */
  answerFor?: (label: string) => HumanAnswer;
  terminal?: string;
  throwOn?: "requested" | "settled";
  stopOnDispatch?: boolean;
}) {
  const events: RunEvent[] = [];
  const heard: Heard = { requested: [], dispatching: [], settled: [], dispatched: [], order: [] };
  const abort = new AbortController();
  const script: ModelCompletion[] = [{ content: "", toolCalls: options.calls }, { content: "fin" }];
  let n = 0;
  const requests: ModelRequest[] = [];
  const extensions: ToolExtension = {
    schemas: () => [],
    handles: (name) => name === "spawn_agent",
    dispatch: async (name, args) => {
      heard.dispatched.push(String(args.label));
      heard.order.push(`dispatch:${String(args.label)}`);
      if (options.stopOnDispatch) { abort.abort(); return new Promise(() => undefined); }
      return { data: { ok: true } };
    },
    ...(options.terminal ? { terminalTurn: () => options.terminal } : {}),
    requested: (calls) => { heard.requested.push(calls.map((c) => c.id)); if (options.throwOn === "requested") throw new Error("claim failed"); },
    dispatching: (call) => { heard.dispatching.push(call.id); },
    settled: (calls) => { heard.settled.push(calls.map((c) => c.id)); heard.order.push(`settled:${calls.map((c) => c.id).join("+")}`); if (options.throwOn === "settled") throw new Error("settle failed"); },
  };
  const ports: RunPorts = {
    model: { complete: async (request) => { requests.push(JSON.parse(JSON.stringify(request)) as ModelRequest); return script[n++] ?? { content: "fin" }; } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => void events.push(e) },
    human: { ask: async () => ({ kind: "paused" }), approve: async (_gate, call) => (options.answerFor ? options.answerFor(String(call?.args.label)) : options.answer) as HumanAnswer },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    extensions,
  };
  await runAgent({ task: TEST_TASK, policy: { ...TEST_POLICY, approvalGates: options.gates ?? [] }, ports, signal: abort.signal });
  return { events, heard, requests };
}

describe("a batch of spawns", () => {
  it("regression: the surface hears the batch writer-first, dispatches it writer-first, and the results stay paired by tool_call id", async () => {
    const { heard, requests } = await run({ calls: [spawn("rev", "review"), spawn("wr", "code")] });
    expect(heard.requested).toEqual([["wr", "rev"]]);
    expect(heard.dispatched).toEqual(["wr", "rev"]);
    expect(heard.dispatching).toEqual(["wr", "rev"]);
    // The assistant row keeps the model's order; every call is answered by its own id.
    const next = requests[1]!.messages;
    const assistant = next.find((m) => m.role === "assistant") as { toolCalls?: Array<{ id: string }> };
    expect(assistant.toolCalls?.map((c) => c.id)).toEqual(["rev", "wr"]);
    expect(next.filter((m) => m.role === "tool").map((m) => (m as { toolCallId?: string }).toolCallId).sort()).toEqual(["rev", "wr"]);
  });

  it("settles the step's calls once after they ran", async () => {
    const { heard } = await run({ calls: [spawn("wr", "code"), spawn("rev", "review")] });
    expect(heard.settled).toEqual([["wr", "rev"]]);
  });

  it("regression: a call a gate refuses is never dispatched, and its claim is settled with the step", async () => {
    const gates: PolicyGate[] = [{ id: "ask-first", tool: "spawn_agent", effect: "require-approval", reason: "needs a person" }];
    const { heard } = await run({ calls: [spawn("wr", "code")], gates, answer: { kind: "answered", answer: "no", approved: false, refusal: "declined" } });
    expect(heard.dispatched).toEqual([]);
    expect(heard.dispatching).toEqual([]);
    expect(heard.settled).toEqual([["wr"]]);
  });

  it("regression: a writer the gate refuses is settled AT ONCE, so the reviewer behind it does not wait for the rest of the batch (and it is not settled twice)", async () => {
    const gates: PolicyGate[] = [{ id: "ask-first", tool: "spawn_agent", effect: "require-approval", reason: "needs a person" }];
    const answerFor = (label: string): HumanAnswer => label === "wr"
      ? { kind: "answered", answer: "no", approved: false, refusal: "declined" }
      : { kind: "answered", answer: "yes", approved: true };
    const { heard } = await run({ calls: [spawn("rev", "review"), spawn("wr", "code")], gates, answerFor });
    expect(heard.order).toEqual(["settled:wr", "dispatch:rev", "settled:rev"]);
    expect(heard.settled.flat().sort()).toEqual(["rev", "wr"]);
  });

  it("regression: a call parked on a person is NOT settled early and is never parked on a ghost list: the end-of-invocation settlement settles it once, with the step", async () => {
    const gates: PolicyGate[] = [{ id: "ask-first", tool: "spawn_agent", effect: "require-approval", reason: "needs a person" }];
    const answerFor = (label: string): HumanAnswer => label === "wr"
      ? { kind: "paused" }
      : { kind: "answered", answer: "yes", approved: true };
    const { heard } = await run({ calls: [spawn("ok", "code"), spawn("wr", "code")], gates, answerFor });
    expect(heard.dispatched).toEqual(["ok"]);
    // Nothing settles the held call at the park: both claims settle together when the invocation ends, each exactly once.
    expect(heard.order).toEqual(["dispatch:ok", "settled:ok+wr"]);
    expect(heard.settled.flat().sort()).toEqual(["ok", "wr"]);
  });

  it("a call answered outright (declined, no dispatch) still settles immediately, ahead of the step's end", async () => {
    const gates: PolicyGate[] = [{ id: "ask-first", tool: "spawn_agent", effect: "require-approval", reason: "needs a person" }];
    const answerFor = (label: string): HumanAnswer => label === "wr"
      ? { kind: "answered", answer: "no", approved: false, refusal: "declined" }
      : { kind: "answered", answer: "yes", approved: true };
    const { heard } = await run({ calls: [spawn("wr", "code"), spawn("ok", "code")], gates, answerFor });
    expect(heard.order).toEqual(["settled:wr", "dispatch:ok", "settled:ok"]);
  });

  it("regression: a terminal turn that ends the run before dispatch settles what the request claimed", async () => {
    const { heard } = await run({ calls: [spawn("wr", "code")], terminal: "done" });
    expect(heard.requested).toEqual([["wr"]]);
    expect(heard.dispatched).toEqual([]);
    expect(heard.settled).toEqual([["wr"]]);
  });

  it("regression: a Stop mid-batch settles the claims of the calls that never ran", async () => {
    const { heard } = await run({ calls: [spawn("wr", "code"), spawn("wr2", "code")], stopOnDispatch: true });
    expect(heard.dispatched).toEqual(["wr"]);
    expect(heard.settled).toEqual([["wr", "wr2"]]);
  });

  it("regression: a hook that throws is traced and never breaks the turn", async () => {
    const { events, heard } = await run({ calls: [spawn("wr", "code")], throwOn: "requested" });
    expect(heard.dispatched).toEqual(["wr"]);
    expect(events.find((e) => e.kind === "run.extension_hook_failed")).toMatchObject({ hook: "requested", reason: "claim failed" });
    const settledFailed = await run({ calls: [spawn("wr", "code")], throwOn: "settled" });
    expect(settledFailed.events.find((e) => e.kind === "run.extension_hook_failed")).toMatchObject({ hook: "settled", reason: "settle failed" });
  });
});
