/**
 * PRD 51: a TEXT-ONLY reply the output limit cut short is recovered by the shared kernel on every surface that has no truncation rung of
 * its own: the partial reply is kept as a block, the model is sent one directive per recovery (up to `MAX_INTERRUPTED_RETRIES`), and each
 * retry is named by ONE `run.retry` step. Once `MAX_INTERRUPTED_RETRIES` are spent the turn settles exactly as it did before the recovery
 * existed.
 */

import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";

import {
  MAX_INTERRUPTED_RETRIES,
  runAgent,
  TRUNCATED_CONTINUE_DIRECTIVE,
  type ModelCompletion,
  type ModelRequest,
  type PlatformTools,
  type RunEvent,
  type RunPolicy,
  type RunPorts,
  type RunTask,
} from "../../src/index.js";
import { schemas } from "../support/policyContext.js";

const POLICY: RunPolicy = {
  entryPoint: "canvas",
  toolScope: "canvas",
  role: "canvas",
  levers: [],
  budgets: {},
  inference: "hybrid",
  verify: "none",
  approvalGates: [],
  delegation: { requested: false, readsBeforeNudge: 6 },
  modelOptions: { lockAfterFirstSuccess: true, preferProvenFailover: true, strictFailover: true },
};

const TASK: RunTask = {
  prompt: "Explain it",
  dispatch: { source: "chat" },
  transcript: [
    { role: "system", content: "You answer." },
    { role: "user", content: "Explain it" },
  ],
};

const cut = (content: string): ModelCompletion => ({ content, model: "m1", interrupted: "truncated", finishReason: "length" });
const done = (content: string): ModelCompletion => ({ content, model: "m1", finishReason: "stop" });

/** The surface ports: a scripted model and a ledger with NO rung (the surface has no truncation rung of its own). */
function portsFor(script: ModelCompletion[], requests: ModelRequest[], events: RunEvent[], extra: Partial<RunPorts> = {}): RunPorts {
  let index = 0;
  return {
    ...extra,
    model: {
      complete: async (request) => {
        requests.push(JSON.parse(JSON.stringify(request)) as ModelRequest);
        const turn = script[index];
        index += 1;
        if (!turn) throw new Error(`script exhausted after ${index - 1} call(s)`);
        return turn;
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: extra.store ?? { load: () => undefined, save: () => undefined, appended: () => undefined },
    delivery: { rungs: () => [], owns: { narration: true, settle: true, synthesis: true }, accept: (content) => content.trim() },
    events: { emit: (event) => { events.push(event); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  };
}

const retriesOf = (events: RunEvent[]) => events.filter((event) => event.kind === "run.retry");

describe("a text-only reply cut off by the output limit", () => {
  it("is not the answer: the kernel asks the model again, carrying the partial reply, and names ONE run.retry", async () => {
    const requests: ModelRequest[] = [];
    const events: RunEvent[] = [];

    const outcome = await runAgent({ task: TASK, policy: POLICY, ports: portsFor([cut("Half of an ans"), done("Half of an answer.")], requests, events) });

    expect(outcome).toMatchObject({ kind: "finished", output: "Half of an answer." });
    expect(requests).toHaveLength(2);
    const rows = requests[1]?.messages ?? [];
    expect(rows.at(-2)).toMatchObject({ role: "assistant", content: "Half of an ans" });
    expect(rows.at(-1)).toMatchObject({ role: "user", content: TRUNCATED_CONTINUE_DIRECTIVE });
    expect(retriesOf(events)).toEqual([
      { kind: "run.retry", step: 0, reason: "truncated", attempt: 1, max: MAX_INTERRUPTED_RETRIES, finishReason: "length", model: "m1" },
    ]);
  });

  it("regression: a truncated text-only turn no longer settles as the final answer (the next model call happens)", async () => {
    const requests: ModelRequest[] = [];

    const outcome = await runAgent({ task: TASK, policy: POLICY, ports: portsFor([cut("partial"), done("whole")], requests, []) });

    expect(requests).toHaveLength(2);
    expect(outcome).toMatchObject({ kind: "finished", output: "whole" });
  });

  it("regression: once MAX_INTERRUPTED_RETRIES are spent the turn settles as it did before, with no extra directive row", async () => {
    const requests: ModelRequest[] = [];
    const events: RunEvent[] = [];
    const script = [cut("a"), cut("b"), cut("c")];
    expect(script).toHaveLength(MAX_INTERRUPTED_RETRIES + 1);

    const outcome = await runAgent({ task: TASK, policy: POLICY, ports: portsFor(script, requests, events) });

    expect(requests).toHaveLength(MAX_INTERRUPTED_RETRIES + 1);
    expect(outcome).toMatchObject({ kind: "finished", output: "c" });
    const directives = (requests.at(-1)?.messages ?? []).filter((m) => m.content === TRUNCATED_CONTINUE_DIRECTIVE);
    expect(directives).toHaveLength(MAX_INTERRUPTED_RETRIES);
    // The trace still names every interruption (attempt past max included), so nothing is hidden.
    expect(retriesOf(events).map((e) => (e as { attempt: number }).attempt)).toEqual([1, 2, 3]);
  });

  it("regression: a turn that finishes after a retry resets the count, so a later cut-off is a fresh first attempt", async () => {
    const requests: ModelRequest[] = [];
    const events: RunEvent[] = [];
    const toolTurn: ModelCompletion = { content: "", toolCalls: [{ id: "c1", name: "read", arguments: "{}" }], model: "m1", finishReason: "tool_calls" };
    const platform: PlatformTools = {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["read"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: "ok" }),
    };
    // cut -> a turn that finishes (a tool call, which resets the count) -> cut -> done: the second cut is attempt 1 again, not 2.
    await runAgent({ task: TASK, policy: POLICY, ports: portsFor([cut("x"), toolTurn, cut("y"), done("z")], requests, events, { platform }) });

    expect(retriesOf(events).map((e) => (e as { attempt: number }).attempt)).toEqual([1, 1]);
  });

  it("regression: a pending steer is taken instead of a truncation continuation", async () => {
    const requests: ModelRequest[] = [];
    // The person's words arrive WHILE the turn is written: the kernel's pre-turn drain (the first call) finds nothing, so the steer is
    // still pending when the cut-off reply reaches the no-tool-calls hook, and its post-turn drain takes it.
    let drains = 0;
    let delivered = false;
    const steering = {
      drain: () => {
        drains += 1;
        if (drains < 2 || delivered) return [];
        delivered = true;
        return ["use the other file"];
      },
      hasInterrupt: () => drains >= 1 && !delivered,
    };

    await runAgent({ task: TASK, policy: POLICY, ports: portsFor([cut("partial"), done("whole")], requests, [], { steering }) });

    const second = requests[1]?.messages ?? [];
    expect(second.some((m) => m.content === TRUNCATED_CONTINUE_DIRECTIVE)).toBe(false);
    expect(second.some((m) => m.role === "user" && m.content === "use the other file")).toBe(true);
  });

  it("regression: a truncated turn on the last allowed step settles with its partial text", async () => {
    const requests: ModelRequest[] = [];

    const outcome = await runAgent({ task: TASK, policy: { ...POLICY, budgets: { steps: 1 } }, ports: portsFor([cut("partial"), done("never asked")], requests, []) });

    expect(requests).toHaveLength(1);
    expect(outcome).toMatchObject({ output: "partial" });
  });
});
