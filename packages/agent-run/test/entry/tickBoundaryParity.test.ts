/**
 * regression: an in-process host's next tick sees exactly what a durable resume of the same checkpoint sees. The host prepares
 * ONCE and continues the live state; `beginTick`, at the start of every tick, drops every per-state cache the checkpoint does NOT
 * carry (the finish gate's last refused verdict, the guards session's memory-only fields), so a finish refusal that crosses a tick
 * boundary takes the same path and ends the same way in-process and after a JSON resume.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type ModelCompletion, type ModelRequest, type RunEvent, type RunOutcome, type RunPorts } from "../../src/index.js";
import { beginTick, prepareAgent, type RunAgentInput } from "../../src/runAgent.js";
import { createFinishHook, lastFinishReason } from "../../src/policy/finish/index.js";
import { sessions } from "../../src/policy/guards/session.js";
import { policyCtx, schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

function harness(script: ModelCompletion[], requests: unknown[], events: RunEvent[]): RunPorts {
  let n = 0;
  return {
    model: {
      complete: async (request: ModelRequest) => {
        requests.push(structuredClone({ messages: request.messages, tools: (request.tools ?? []).map((t) => t.function.name) }));
        return script[n++] ?? { content: "Done." };
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (e) => { events.push(e); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
}

describe("beginTick on the live state an invocation prepared once", () => {
  it("drops the finish gate's last refused verdict and the guards session (neither is in the checkpoint), and nothing else", async () => {
    const input: RunAgentInput = { task: TEST_TASK, policy: TEST_POLICY, ports: harness([], [], []) };
    const prepared = prepareAgent(input);
    const live = prepared.state;
    const ctx = { ...policyCtx(), state: live };
    ctx.state.writtenPaths = ["docs/x.md"];
    ctx.content = "done";
    expect(await createFinishHook().gate(ctx)).toBeTruthy();
    expect(lastFinishReason(live)).toBe("no_deliverable");
    sessions.set(live, {} as never);

    beginTick(prepared);
    // The SAME live state continues (no restore): what the checkpoint carries stays, the memory-only caches are gone.
    expect(prepared.state).toBe(live);
    expect(live.writtenPaths).toEqual(["docs/x.md"]);
    expect(lastFinishReason(live)).toBeUndefined();
    expect(sessions.has(live)).toBe(false);
  });
});

describe("regression: a finish refusal crossing a tick boundary", () => {
  /** A docs-only change refused at finish, then a source change and a finish that passes, one step per tick. */
  const script = (): ModelCompletion[] => [
    call("w1", "write_file", { path: "docs/x.md", content: "notes" }),
    call("f1", "finish", { summary: "done" }),
    call("w2", "write_file", { path: "src/a.ts", content: "export const a = 1;" }),
    call("f2", "finish", { summary: "Implemented src/a.ts." }),
    { content: "Implemented src/a.ts." },
  ];
  const blocks = (events: RunEvent[]) => events.filter((e) => e.kind === "finish.blocked").map((e) => JSON.stringify(e));
  const ending = (outcome: RunOutcome) => ({ kind: outcome.kind, step: outcome.state.step, output: outcome.kind === "finished" ? outcome.output : undefined, finish: outcome.state.finish });

  it("takes the same path and ends the same way in-process and after a JSON resume every tick", async () => {
    const inlineRequests: unknown[] = [];
    const inlineEvents: RunEvent[] = [];
    const inline = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: harness(script(), inlineRequests, inlineEvents) });

    const durableRequests: unknown[] = [];
    const durableEvents: RunEvent[] = [];
    const ports = harness(script(), durableRequests, durableEvents);
    let durable: RunOutcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, maxSteps: 1 });
    for (let ticks = 0; durable.kind === "yielded" && ticks < 20; ticks += 1) {
      durable = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, resume: JSON.parse(JSON.stringify(durable.state)), maxSteps: 1 });
    }

    expect(ending(durable)).toEqual(ending(inline));
    expect(durableRequests).toEqual(inlineRequests);
    expect(blocks(durableEvents)).toEqual(blocks(inlineEvents));
  });
});
