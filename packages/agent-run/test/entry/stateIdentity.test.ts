/**
 * regression: one in-process invocation keeps ONE live state object across its checkpoint ticks. The store is handed an
 * independent snapshot per yielded checkpoint (`checkpointSnapshot`), so per-run caches keyed on the state (read coverage,
 * guards session, knowledge recorder) are built once per invocation — and a JSON-resumed run still asks the model exactly
 * what the inline run asks.
 */
import { expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, type ModelCompletion, type ModelRequest, type RunOutcome, type RunPorts, type RunState } from "../../src/index.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion => ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

const FILE = "one\ntwo\nthree\nfour";
function readResult(args: Record<string, unknown>) {
  const path = String(args.path);
  return { ok: true, path, content: FILE, totalLines: 4, offset: 1, truncated: false };
}

function harness(script: ModelCompletion[], requests: unknown[] = []): RunPorts {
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
    events: { emit: () => {} },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["read_file", "write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async (name, args) => ({ data: name === "read_file" ? readResult(args as Record<string, unknown>) : { ok: true } }),
    },
  };
}

it("regression: an in-process multi-step run rebuilds its read coverage from the saved state once, not once per step", async () => {
  const opening = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: harness([call("r0", "read_file", { path: "a.ts" })]), maxSteps: 1 });
  expect(opening.kind).toBe("yielded");
  const resume = JSON.parse(JSON.stringify(opening.state)) as RunState;
  // A served entry whose `cached` read is counted: the coverage replays every served entry exactly when it is (re)built.
  let replays = 0;
  const entry = { start: 1, end: 4, note: "", get cached() { replays++; return null; } };
  resume.reads = { ...resume.reads, served: { ...resume.reads.served, [`read_file\u0000${JSON.stringify({ path: "zz.ts" })}`]: entry as never } };
  const script = [
    call("r1", "read_file", { path: "b.ts" }),
    call("r2", "read_file", { path: "c.ts" }),
    call("r3", "read_file", { path: "d.ts" }),
    { content: "Read them all." },
  ];
  const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: harness(script), resume });
  expect(outcome.kind).toBe("finished");
  expect(outcome.state.step).toBeGreaterThanOrEqual(resume.step + 3);
  expect(replays).toBe(1);
});

it("regression: every yielded checkpoint is an independent snapshot that later steps never mutate", async () => {
  const ports = harness([
    call("r1", "read_file", { path: "a.ts" }),
    call("w1", "write_file", { path: "b.ts", content: "b" }),
    call("r2", "read_file", { path: "c.ts" }),
    call("w2", "write_file", { path: "d.ts", content: "d" }),
    { content: "Wrote b.ts and d.ts." },
  ]);
  const saved: Array<{ state: RunState; json: string }> = [];
  ports.store.save = (state) => { saved.push({ state, json: JSON.stringify(state) }); };
  const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports });
  expect(outcome.kind).toBe("finished");
  expect(saved.length).toBeGreaterThanOrEqual(4);
  const checkpoints = saved.slice(0, -1);
  for (const { state, json } of checkpoints) {
    expect(state).not.toBe(outcome.state);
    expect(state.messages).not.toBe(outcome.state.messages);
    // Nothing reachable from the snapshot moved after it was saved: the transcript, the tally, the knowledge lists.
    expect(JSON.stringify(state)).toBe(json);
  }
  expect(checkpoints[0]!.state.messages.length).toBeLessThan(outcome.state.messages.length);
});

it("regression: inline and JSON-resumed runs send identical model requests (messages and tools)", async () => {
  const script = (): ModelCompletion[] => [
    call("r1", "read_file", { path: "a.ts" }),
    // Covered by the first read: answered from coverage, then asked again (a repeat the coverage must remember on resume too).
    call("r2", "read_file", { path: "a.ts", offset: 2, limit: 1 }),
    call("r3", "read_file", { path: "a.ts", offset: 2, limit: 1 }),
    call("w1", "write_file", { path: "a.ts", content: "fixed" }),
    call("r4", "read_file", { path: "b.ts" }),
    { content: "Fixed a.ts." },
  ];
  const inlineRequests: unknown[] = [];
  const inline = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: harness(script(), inlineRequests) });
  expect(inline.kind).toBe("finished");

  const durableRequests: unknown[] = [];
  const ports = harness(script(), durableRequests);
  let outcome: RunOutcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, maxSteps: 1 });
  for (let ticks = 0; outcome.kind === "yielded" && ticks < 20; ticks++) {
    outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports, resume: JSON.parse(JSON.stringify(outcome.state)), maxSteps: 1 });
  }
  expect(outcome.kind).toBe("finished");
  expect(durableRequests).toEqual(inlineRequests);
  expect(inlineRequests.length).toBe(6);
});
