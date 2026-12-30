/**
 * OWN-G010 — the ONE knowledge recall port (`policy/context/recallSource.ts`): its budgeted lines,
 * its per-run ask, its reported failures, the host-index adapter, and the context hook that fills
 * `ContextPack.recall` from it beside the memory capability.
 */
import { describe, expect, it, vi } from "vitest";
import {
  RECALL_HIT_MAX_CHARS, RecallDeadlineError, agentRecallScope, indexRecallSource, perRunRecall, recallLine, recallLines, reportingRecall,
  type RecallSource,
} from "../src/policy/context/recallSource.js";
import { contextHook } from "../src/policy/context/index.js";
import { buildContextPack, fitPackRecall, turnContextBlock } from "../src/turnContext.js";
import type { PolicyContext, PolicyHooks } from "../src/policy/index.js";
import type { RunAgentInput } from "../src/runContext.js";
import type { RunState } from "../src/runStateTypes.js";

/** A fake knowledge port answering `hits` and recording each request. */
function fakeKnowledge(hits: Array<{ text: string; source?: string; stale?: boolean }>) {
  const asked: unknown[] = [];
  const source: RecallSource = { recall: vi.fn(async (request) => { asked.push(request); return hits; }) };
  return { source, asked };
}

/** A memory capability returning `entries`. */
const memoryOf = (entries: Array<{ key: string; content: string; kind?: "fact" | "knowledge" }>) => ({
  recall: vi.fn(async () => ({ ok: true, entries })),
});

/** The least PolicyContext the context hook reads. */
function ctxOf(over: { prompt?: string; projectId?: number; memory?: unknown; knowledge?: RecallSource; events?: { emit: (event: unknown) => unknown } }): PolicyContext {
  return {
    task: { prompt: over.prompt ?? "how do refunds work", dispatch: { source: "chat" }, ...(over.projectId != null ? { projectId: over.projectId } : {}) },
    policy: {} as never,
    state: {} as never,
    ports: {
      events: over.events ?? { emit: () => undefined },
      ...(over.memory ? { capabilities: { memory: over.memory } } : {}),
      context: { pack: () => ({ focus: [], facts: [], recall: [] }), ...(over.knowledge ? { recall: over.knowledge } : {}) },
    } as never,
    step: 0,
    turn: 0,
    messages: [],
    tools: [],
  };
}

describe("recallLines — the budgeted knowledge block", () => {
  it("renders each hit with its source and marks a root whose review is behind its code", () => {
    expect(recallLine({ text: "Refunds   take 30 days.", source: "docs/refunds.md" })).toBe("[docs/refunds.md] Refunds take 30 days.");
    expect(recallLine({ text: "x", source: "a.ts", stale: true })).toBe("[a.ts, review behind code] x");
    expect(recallLine({ text: "no source" })).toBe("no source");
  });

  it("clips one long hit to the per-hit cap", () => {
    const line = recallLine({ text: "y".repeat(RECALL_HIT_MAX_CHARS * 2) });
    expect(line.length).toBe(RECALL_HIT_MAX_CHARS);
    expect(line.endsWith("…")).toBe(true);
  });

  it("keeps one line per distinct text, drops empties, and stops at the token budget", () => {
    const hits = [{ text: "alpha" }, { text: " ALPHA " }, { text: "  " }, { text: "beta" }, { text: "gamma" }];
    expect(recallLines(hits, 1_000, () => 1)).toEqual(["alpha", "beta", "gamma"]);
    expect(recallLines(hits, 2, () => 1)).toEqual(["alpha", "beta"]);
    expect(recallLines(hits, 0, () => 1)).toEqual([]);
  });

  it("names an agent's knowledge scope agent:<agentId>", () => {
    expect(agentRecallScope("a-1")).toBe("agent:a-1");
  });
});

describe("perRunRecall / reportingRecall", () => {
  it("asks the source once per run for the same request", async () => {
    const { source } = fakeKnowledge([{ text: "t" }]);
    const once = perRunRecall(source);
    await once.recall({ query: "q", limit: 8 });
    await once.recall({ query: "q", limit: 8 });
    expect(source.recall).toHaveBeenCalledTimes(1);
    await once.recall({ query: "other", limit: 8 });
    expect(source.recall).toHaveBeenCalledTimes(2);
  });

  it("reports a failing source and answers no knowledge", async () => {
    const report = vi.fn();
    const failing: RecallSource = { recall: async () => { throw new Error("index down"); } };
    await expect(reportingRecall(failing, report).recall({ query: "q", limit: 8 })).resolves.toEqual([]);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: "index down" }));
  });
});

describe("indexRecallSource — a host knowledge index as the port", () => {
  it("reads the search hits (card text, else label) and never the one-hop neighbours", async () => {
    const index = {
      recall: vi.fn(async () => ({
        hits: [
          { id: "src:r::a.md", path: "a.md", meta: { text: "card a" } },
          { id: "entity:x", meta: { label: "X" } },
          { id: "src:r::b.md", path: "b.md", expanded: true, meta: { text: "neighbour" } },
          { id: "src:r::c.md", path: "c.md", meta: {} },
        ],
      })),
    };
    const hits = await indexRecallSource(index).recall({ query: "q", limit: 5 });
    expect(hits).toEqual([{ text: "card a", source: "a.md" }, { text: "X", source: "entity:x" }]);
    expect(index.recall).toHaveBeenCalledWith("q", { k: 5 });
  });

  it("answers nothing when the host has no index yet", async () => {
    await expect(indexRecallSource(async () => undefined).recall({ query: "q", limit: 5 })).resolves.toEqual([]);
  });

  it("regression: the run's Stop gives no knowledge — not asked once stopped, dropped when it stops mid-recall", async () => {
    const hits = { hits: [{ id: "src:r::a.md", path: "a.md", meta: { text: "card a" } }] };
    const stopped = new AbortController();
    stopped.abort();
    const never = { recall: vi.fn(async () => hits) };
    await expect(indexRecallSource(never).recall({ query: "q", limit: 5, signal: stopped.signal })).resolves.toEqual([]);
    expect(never.recall).not.toHaveBeenCalled();

    const stop = new AbortController();
    const late = { recall: vi.fn(async () => { stop.abort(); return hits; }) };
    await expect(indexRecallSource(late).recall({ query: "q", limit: 5, signal: stop.signal })).resolves.toEqual([]);
  });

  it("respects the pack's deadline: a late index is no part, never waited on", async () => {
    const slow = {
      recall: vi.fn(() => new Promise<{ hits: Array<{ id: string; meta: { text: string } }> }>((resolve) => {
        setTimeout(() => resolve({ hits: [{ id: "a", meta: { text: "late card" } }] }), 500);
      })),
    };
    const started = Date.now();
    // A missed deadline is no part: the source throws the deadline for the run to trace, unwaited.
    await expect(indexRecallSource(slow, { deadlineMs: 20 }).recall({ query: "q", limit: 5 })).rejects.toBeInstanceOf(RecallDeadlineError);
    expect(Date.now() - started).toBeLessThan(400);
  });

  it("regression: a missed deadline is traced as context.recall_failed with reason deadline; the run still starts", async () => {
    const slow = { recall: vi.fn(() => new Promise<{ hits: never[] }>(() => {})) };
    const emitted: unknown[] = [];
    const events = { emit: (event: unknown) => { emitted.push(event); } };
    const knowledge = reportingRecall(indexRecallSource(slow, { deadlineMs: 10 }), vi.fn());
    expect(await contextHook.recall(ctxOf({ knowledge, events }))).toBeUndefined();
    expect(emitted).toEqual([expect.objectContaining({ kind: "context.recall_failed", source: "knowledge", reason: "deadline" })]);
  });

  it("regression: a rejection landing after the deadline is reported through the same report path", async () => {
    let fail!: (error: Error) => void;
    const slow = { recall: vi.fn(() => new Promise<{ hits: never[] }>((_resolve, reject) => { fail = reject; })) };
    const report = vi.fn();
    await expect(reportingRecall(indexRecallSource(slow, { deadlineMs: 10 }), report).recall({ query: "q", limit: 5 })).rejects.toBeInstanceOf(RecallDeadlineError);
    expect(report).not.toHaveBeenCalled();
    fail(new Error("index died late"));
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: "index died late" })));
  });

  it("regression: the run's Stop stays silent — no deadline, no report, even when the search fails after it", async () => {
    let fail!: (error: Error) => void;
    const slow = { recall: vi.fn(() => new Promise<{ hits: never[] }>((_resolve, reject) => { fail = reject; })) };
    const report = vi.fn();
    const stop = new AbortController();
    const pending = reportingRecall(indexRecallSource(slow, { deadlineMs: 5_000 }), report).recall({ query: "q", limit: 5, signal: stop.signal });
    stop.abort();
    await expect(pending).resolves.toEqual([]);
    fail(new Error("after stop"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(report).not.toHaveBeenCalled();
  });

  it("regression: the run's Stop mid-recall resolves [] promptly, not after the index answers", async () => {
    const slow = {
      recall: vi.fn(() => new Promise<{ hits: Array<{ id: string; meta: { text: string } }> }>((resolve) => {
        setTimeout(() => resolve({ hits: [{ id: "a", meta: { text: "late card" } }] }), 500);
      })),
    };
    const stop = new AbortController();
    const started = Date.now();
    const pending = indexRecallSource(slow, { deadlineMs: 5_000 }).recall({ query: "q", limit: 5, signal: stop.signal });
    setTimeout(() => stop.abort(), 10);
    await expect(pending).resolves.toEqual([]);
    expect(Date.now() - started).toBeLessThan(400);
  });

  it("regression: a fast index inside the deadline still answers its hits", async () => {
    const fast = { recall: vi.fn(async () => ({ hits: [{ id: "a", meta: { text: "card a" } }] })) };
    await expect(indexRecallSource(fast, { deadlineMs: 1_000 }).recall({ query: "q", limit: 5 })).resolves.toEqual([{ text: "card a", source: "a" }]);
  });
});

describe("contextHook.recall — memory facts plus the knowledge port", () => {
  it("fills recall from the knowledge port with the run's project scope", async () => {
    const { source, asked } = fakeKnowledge([{ text: "Refunds take 30 days.", source: "docs/refunds.md" }]);
    const lines = await contextHook.recall(ctxOf({ knowledge: source, projectId: 42 }));
    expect(lines).toEqual(["[docs/refunds.md] Refunds take 30 days."]);
    expect(asked[0]).toMatchObject({ query: "how do refunds work", projectId: 42 });
  });

  it("regression: with a knowledge port bound, the memory's own knowledge entries are not carried a second time", async () => {
    const { source } = fakeKnowledge([{ text: "card", source: "a.md" }]);
    const memory = memoryOf([
      { key: "decision.refunds", content: "30 days", kind: "fact" },
      { key: "src:r::a.md", content: "card", kind: "knowledge" },
    ]);
    expect(await contextHook.recall(ctxOf({ memory, knowledge: source }))).toEqual(["decision.refunds: 30 days", "[a.md] card"]);
  });

  it("regression: without a knowledge port the memory capability's recall is unchanged", async () => {
    const memory = memoryOf([{ key: "src:r::a.md", content: "card", kind: "knowledge" }]);
    expect(await contextHook.recall(ctxOf({ memory }))).toEqual(["src:r::a.md: card"]);
  });

  it("recalls nothing without a request, and survives a failing port", async () => {
    const { source } = fakeKnowledge([{ text: "x" }]);
    expect(await contextHook.recall(ctxOf({ knowledge: source, prompt: "  " }))).toBeUndefined();
    const failing: RecallSource = { recall: async () => { throw new Error("down"); } };
    expect(await contextHook.recall(ctxOf({ knowledge: failing }))).toBeUndefined();
  });

  it("regression: a throwing knowledge port or memory capability is reported as context.recall_failed, not swallowed", async () => {
    const emitted: unknown[] = [];
    const events = { emit: (event: unknown) => { emitted.push(event); } };
    const failing: RecallSource = { recall: async () => { throw new Error("index down"); } };
    const memory = { recall: vi.fn(async () => { throw new Error("memory down"); }) };
    expect(await contextHook.recall(ctxOf({ knowledge: failing, memory, events }))).toBeUndefined();
    expect(emitted).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "context.recall_failed", source: "knowledge", reason: "index down" }),
      expect.objectContaining({ kind: "context.recall_failed", source: "memory", reason: "memory down" }),
    ]));
  });
});

describe("regression: buildContextPack hands the knowledge port to the recall hook", () => {
  it("the pack the run starts from carries the port's knowledge", async () => {
    const { source } = fakeKnowledge([{ text: "Refunds take 30 days.", source: "docs/refunds.md" }]);
    const input = {
      task: { prompt: "how do refunds work", dispatch: { source: "chat" } },
      policy: {},
      ports: { context: { pack: () => ({ focus: [], facts: [], recall: [] }), recall: source } },
    } as unknown as RunAgentInput;
    const hooks = { context: contextHook } as unknown as PolicyHooks;
    const pack = await buildContextPack(input, hooks, {} as RunState, []);
    expect(pack.recall).toEqual(["[docs/refunds.md] Refunds take 30 days."]);
  });
});

describe("regression: the run budgets host recall, memory and knowledge together", () => {
  it("counts the heading and newlines, keeping complete ranked rows and citations", () => {
    const pack = {
      focus: [], facts: [],
      recall: ["memory: " + "x".repeat(6_000), "decision: native r4", "[docs/index.md] Rebuild first."],
    };
    const expected = ["## recall", ...pack.recall.slice(1)].join("\n");
    const cost = Math.ceil(expected.length / 4);
    expect(turnContextBlock(fitPackRecall(pack, cost), null)).toBe(expected);
    expect(fitPackRecall(pack, cost - 1).recall).toEqual([pack.recall[1]]);
    expect(fitPackRecall(pack, 0).recall).toEqual([]);
    expect(fitPackRecall(pack, 9_999).recall).toEqual(pack.recall.slice(1));
    expect(pack.recall).toHaveLength(3);
  });
});
