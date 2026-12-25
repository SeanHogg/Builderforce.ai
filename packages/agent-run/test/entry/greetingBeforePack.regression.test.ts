/**
 * regression: a standalone greeting is answered from the task alone, before the context pack.
 *
 * - The answer and the outcome are the ones the pack-first path gave (`openingAnswer` over the pack), still `answered_prefetch`.
 * - Its run makes zero context-pack calls, zero PreFetch-gate calls and zero recall calls; no `context_pack` span is recorded.
 * - A non-greeting still builds the pack (and recalls); the memory answer, which needs recall, is still answered after it.
 * - The opt-out (`prefetch: false`) and a Stop are unchanged: the greeting is never answered past them.
 */
import { describe, expect, it, vi } from "vitest";
import { openRun, type ContextSource, type RunPorts, type WorkflowMetric } from "../../src/index.js";
import { greetingAnswer, openingAnswer } from "../../src/policy/context/openingAnswer.js";
import { EMPTY_PACK } from "../../src/turnContext.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const RECORD = "Decision on record: the staging cluster is named east.";
const MEMORY_QUESTION = "What did we decide about the staging cluster name?";

function host(context: Partial<ContextSource> = {}) {
  const complete = vi.fn(async () => ({ content: "Model reply" }));
  const pack = vi.fn(() => ({ focus: [], facts: [], recall: [RECORD] }));
  const prefetch = vi.fn(async () => null);
  const recall = vi.fn(async () => []);
  const spans: WorkflowMetric[] = [];
  const ports: RunPorts = {
    model: { complete }, store: { load: () => undefined, save: () => undefined },
    capabilities: { capabilities: new Set() },
    human: { ask: async () => ({ kind: "paused" }) },
    events: { emit() {}, workflow(m) { if (m.status !== "running") spans.push(m); } },
    context: { pack, prefetch, recall: { recall }, ...context },
  };
  const operations = () => spans.map((m) => m.operation).filter((op): op is NonNullable<typeof op> => op !== undefined);
  return { ports, complete, pack, prefetch, recall, operations };
}

describe("regression: the greeting answer runs before the context pack", () => {
  it.each(["hi", "Hello!", "hola", "Bonjour.", "你好"])("%s: the same answer, with no pack, no PreFetch gate and no recall", async (prompt) => {
    const run = host();
    const task = { ...TEST_TASK, prompt };
    const outcome = await openRun({ task, policy: TEST_POLICY, ports: run.ports });
    // Byte-identical to the answer the pack-first path gave for the same task.
    const expected = openingAnswer(task, EMPTY_PACK)!;
    expect(expected.source).toBe("prefetch");
    expect(outcome).toMatchObject({ kind: "finished", output: expected.text });
    expect(greetingAnswer(task)).toEqual(expected);
    expect(run.complete).not.toHaveBeenCalled();
    expect(run.pack).not.toHaveBeenCalled();
    expect(run.prefetch).not.toHaveBeenCalled();
    expect(run.recall).not.toHaveBeenCalled();
    expect(run.operations()).not.toContain("context_pack");
    expect(run.operations().filter((op) => op.startsWith("answered_"))).toEqual(["answered_prefetch"]);
  });

  it("regression (the one precedence change): a greeting wins over a host pack answer and a PreFetch adoption, neither of which is asked", async () => {
    const pack = vi.fn(() => ({ focus: [], facts: [], recall: [], answer: "The pack's answer." }));
    const prefetch = vi.fn(async (_request: string, hooks: { adopt(candidate: { result: { text: string } }): Promise<boolean> }) => {
      await hooks.adopt({ result: { text: "The gate's answer." } });
      return { tail: [] };
    });
    const run = host({ pack, prefetch });
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "hi" }, policy: TEST_POLICY, ports: run.ports });
    expect(outcome).toMatchObject({ kind: "finished", output: "Hi!" });
    expect(pack).not.toHaveBeenCalled();
    expect(prefetch).not.toHaveBeenCalled();
    expect(run.recall).not.toHaveBeenCalled();
    expect(run.complete).not.toHaveBeenCalled();
    expect(run.operations().filter((op) => op.startsWith("answered_"))).toEqual(["answered_prefetch"]);
    // The same host still answers a non-greeting from its pack, exactly as before.
    const other = host({ pack: vi.fn(() => ({ focus: [], facts: [], recall: [], answer: "The pack's answer." })) });
    expect(await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: other.ports })).toMatchObject({ kind: "finished", output: "The pack's answer." });
  });

  it("a non-greeting still builds the pack and recalls before the model is asked", async () => {
    const run = host();
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(outcome).toMatchObject({ kind: "finished", output: "Model reply" });
    expect(run.pack).toHaveBeenCalled();
    expect(run.prefetch).toHaveBeenCalledOnce();
    expect(run.recall).toHaveBeenCalledOnce();
    expect(run.operations()).toContain("context_pack");
  });

  it("the memory answer still waits on the pack's recall", async () => {
    const run = host();
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: MEMORY_QUESTION }, policy: TEST_POLICY, ports: run.ports });
    expect(outcome).toMatchObject({ kind: "finished", output: "the staging cluster is named east." });
    expect(run.pack).toHaveBeenCalled();
    expect(run.recall).toHaveBeenCalledOnce();
    expect(run.complete).not.toHaveBeenCalled();
    expect(run.operations().filter((op) => op.startsWith("answered_"))).toEqual(["answered_memory"]);
  });

  it("a greeting that is not a fresh conversation's whole request is no greeting answer: the pack is built", async () => {
    const run = host();
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "hi, fix this" }, policy: TEST_POLICY, ports: run.ports });
    expect(outcome).toMatchObject({ kind: "finished", output: "Model reply" });
    expect(run.pack).toHaveBeenCalled();
    expect(greetingAnswer({ ...TEST_TASK, prompt: "hi", transcript: [{ role: "assistant", content: "go on" }] })).toBeUndefined();
    expect(greetingAnswer({ ...TEST_TASK, prompt: "hi", dispatch: { source: "subagent" } })).toBeUndefined();
    expect(greetingAnswer({ ...TEST_TASK, prompt: MEMORY_QUESTION })).toBeUndefined();
  });

  it("the opt-out keeps a greeting on the model, with its pack built as before", async () => {
    const run = host({ prefetch: false });
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "hi" }, policy: TEST_POLICY, ports: run.ports });
    expect(outcome).toMatchObject({ kind: "finished", output: "Model reply" });
    expect(run.complete).toHaveBeenCalledOnce();
    expect(run.pack).toHaveBeenCalled();
  });

  it("a greeting Stopped before it starts settles cancelled, never answered", async () => {
    const run = host();
    const stop = new AbortController();
    stop.abort();
    const outcome = await openRun({ task: { ...TEST_TASK, prompt: "hi" }, policy: TEST_POLICY, ports: run.ports, signal: stop.signal });
    expect(outcome).toMatchObject({ kind: "failed", reason: "cancelled" });
    expect(run.complete).not.toHaveBeenCalled();
    expect(run.operations().filter((op) => op.startsWith("answered_"))).toEqual([]);
  });
});
