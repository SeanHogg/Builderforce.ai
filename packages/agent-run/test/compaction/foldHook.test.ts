/**
 * The ONE fold: `foldRows` (a transcript folded to a budget, and what the fold stands for) and the compaction hook of a run whose
 * session folds THROUGH the agent (`modelHandoff` + `CompactionHookOptions.fold`, the on-prem channel).
 */

import { describe, expect, it, vi } from "vitest";
import type { RunMessage, RunPorts } from "../../src/index.js";
import { createCompactionHook, foldRows, CLOUD_COMPACT_DEFAULTS } from "../../src/policy/compaction/index.js";
import type { PackMessage } from "../../src/policy/compaction/pack.js";
import { policyCtx } from "../support/policyContext.js";

const row = (i: number, chars = 4_000): RunMessage => ({ role: i % 2 === 0 ? "assistant" : "user", content: `row ${i} ${"x".repeat(chars)}` });
const transcript = (n: number): RunMessage[] => [
  { role: "system", content: "sys" },
  { role: "user", content: "TASK the request", task: true },
  ...Array.from({ length: n }, (_, i) => row(i)),
  { role: "user", content: "LATEST" },
];

function channelCtx(messages: RunMessage[], window = 16_000) {
  const ports: Partial<RunPorts> = { model: { complete: async () => ({ content: "" }), window: () => window } };
  return policyCtx({ policy: { modelHandoff: true, pinnedModel: "p/m", levers: [] }, messages, ports });
}

describe("foldRows", () => {
  it("folds an over-budget transcript and says what the fold stands for", async () => {
    const rows: PackMessage[] = transcript(30).map((m) => ({ role: m.role, content: m.content }));
    const summarize = vi.fn(async () => "THE SUMMARY");

    const { result, fold } = await foldRows(rows, { ...CLOUD_COMPACT_DEFAULTS, maxTokens: 6_000 }, summarize);

    expect(result.compacted).toBe(true);
    expect(summarize).toHaveBeenCalledTimes(1);
    expect(fold?.note).toContain("THE SUMMARY");
    expect(fold!.covered).toBeGreaterThan(0);
    expect(fold!.covered).toBeLessThanOrEqual(rows.length);
  });

  it("says nothing about a transcript that already fits", async () => {
    const rows: PackMessage[] = transcript(1).map((m) => ({ role: m.role, content: m.content }));

    const { result, fold } = await foldRows(rows, { ...CLOUD_COMPACT_DEFAULTS, maxTokens: 100_000 });

    expect(result.compacted).toBe(false);
    expect(fold).toBeUndefined();
  });
});

describe("the compaction hook of a run whose session folds through the agent", () => {
  it("regression: a hand-off run over its window is folded when the surface asks for the fold, with the surface's summarizer", async () => {
    const summarize = vi.fn(async () => "ON-PREM SUMMARY");
    const hook = createCompactionHook({ fold: true, maxTokens: Number.MAX_SAFE_INTEGER, summarize });
    const ctx = channelCtx(transcript(30));

    const result = await hook.compact(ctx);

    expect(result).toBeDefined();
    expect(summarize).toHaveBeenCalled();
    expect(result!.dropped).toBeGreaterThan(0);
    expect(result!.note).toContain("ON-PREM SUMMARY");
    expect(result!.messages.some((m) => m.content === "TASK the request")).toBe(true);
    expect(result!.messages.at(-1)!.content).toBe("LATEST");
  });

  it("a hand-off run whose surface did not ask for the fold is left alone (its session folds), as before", async () => {
    const hook = createCompactionHook({ maxTokens: Number.MAX_SAFE_INTEGER });

    expect(await hook.compact(channelCtx(transcript(30)))).toBeUndefined();
  });

  it("a hand-off run that fits its window is not folded, even when the surface asked for the fold", async () => {
    const hook = createCompactionHook({ fold: true, maxTokens: Number.MAX_SAFE_INTEGER, summarize: async () => "unused" });

    expect(await hook.compact(channelCtx(transcript(2), 200_000))).toBeUndefined();
  });

  it("the surface's token ceiling is read on every pass (a provider overflow tightens it for the turns that follow)", async () => {
    let ceiling = Number.MAX_SAFE_INTEGER;
    const options = { fold: true as const, get maxTokens() { return ceiling; }, summarize: async () => "S" };
    const hook = createCompactionHook(options);
    const messages = transcript(6);

    expect(await hook.compact(channelCtx(messages, 200_000))).toBeUndefined();
    ceiling = 3_000;
    const tightened = await hook.compact(channelCtx(messages, 200_000));

    expect(tightened?.dropped).toBeGreaterThan(0);
  });
});
